// Do gas, input size or logs tell wallets with different amounts apart? Reads the public chain only, no amounts.
//
//   tsx scripts/check-step-uniformity.ts <run-dir>
//
// Compares every wallet's transaction for each encrypted step in <run-dir>/transactions.json and writes the result to
// <run-dir>/gas-and-logs.txt. Exit 0: the wallets look the same. Exit 1: a difference its public position does not explain.
import { readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { createPublicClient, http, type Hex } from "viem";
import { compareSteps, walletStep, type StepTx } from "./step-uniformity.ts";

const client = createPublicClient({
  chain: { id: 97, name: "BSC Testnet", nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 }, rpcUrls: { default: { http: [] } } },
  transport: http(process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com", { retryCount: 5 }),
});
/** Zama's FHE executor on BSC testnet: every encrypted operation logs here. */
const EXECUTOR = "0x24f6bbcd97e2fe90e43cb9c32b89a9828d8ece08";
const AT_ONCE = 8;

async function inPages<T, R>(items: T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let at = 0; at < items.length; at += AT_ONCE) out.push(...(await Promise.all(items.slice(at, at + AT_ONCE).map(run))));
  return out;
}

async function main(runDir: string) {
  const dir = resolve(runDir);
  const listed = JSON.parse(readFileSync(`${dir}/transactions.json`, "utf8")) as Array<{ step: string; hash: Hex }>;
  const wanted = listed.flatMap(({ step, hash }) => (walletStep(step) ? [{ step: walletStep(step)!, hash }] : []));
  const read = await inPages(wanted, async ({ step, hash }) => {
    const [tx, receipt] = await Promise.all([client.getTransaction({ hash }), client.getTransactionReceipt({ hash })]);
    if (receipt.status !== "success") throw new Error(`${step} ${hash} failed: it cannot be compared`);
    return { step, tx, receipt };
  });
  // Plain steps (funding, mint, approve) hold no encrypted amount.
  const encrypted = read.filter(({ receipt }) => receipt.logs.some((l) => l.address.toLowerCase() === EXECUTOR));
  if (encrypted.length === 0) throw new Error("no encrypted step in this run: nothing to compare");

  const blocks = [...new Set(encrypted.map(({ receipt }) => receipt.blockNumber))];
  const opener = new Map(await inPages(blocks, async (block) => {
    const logs = await client.getLogs({ address: EXECUTOR, fromBlock: block, toBlock: block });
    return [block, Math.min(...logs.map((l) => l.transactionIndex))] as const;
  }));
  const order = (r: (typeof encrypted)[number]) => r.receipt.blockNumber * 100_000n + BigInt(r.receipt.transactionIndex);
  const first = encrypted.filter((r) => r.step === "contribute").sort((a, b) => (order(a) < order(b) ? -1 : 1))[0];

  const rows = compareSteps(encrypted.map((r): StepTx => ({
    step: r.step, gasUsed: r.receipt.gasUsed, input: r.tx.input,
    shape: r.receipt.logs.map((l) => `${l.address}:${l.topics[0]}:${l.topics.length}:${l.data.length}`).join(),
    opensBlock: opener.get(r.receipt.blockNumber) === r.receipt.transactionIndex,
    opensRaise: r === first,
  })));

  const n = (v: bigint) => v.toLocaleString("en-US");
  const lines = [`${basename(dir)}: gas, input size and logs of each encrypted step, wallet against wallet`, ""];
  for (const row of rows) {
    lines.push(`${row.step} (${row.selector}): ${row.wallets} wallets, ${row.compared} compared, ${!row.uniform ? "DIFFERENT" : row.compared ? "no unexplained difference" : "nothing to compare with"}`);
    lines.push(`  gas used ${n(row.minGas)} to ${n(row.maxGas)}, input ${row.inputBytes.join(" or ")} bytes`);
    for (const g of row.groups) lines.push(`  ${g.position}: ${g.wallets} at ${n(g.gas)} gas without the cost of the input bytes`);
  }
  lines.push("", "The input bytes are ciphertext, so their cost varies at random. Position in the block or the raise is public.");
  writeFileSync(`${dir}/gas-and-logs.txt`, `${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
  if (rows.some((r) => !r.uniform)) process.exitCode = 1;
}

if (!process.argv[2]) throw new Error("usage: tsx scripts/check-step-uniformity.ts <run-dir>");
await main(process.argv[2]);
