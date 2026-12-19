// Scans what a recorded run left on chain for the plain amounts its test wallets used.
//
//   tsx scripts/check-no-amount-leak.ts <run-dir>
//
// <run-dir> holds addresses.json (launcher, token, vault, ...), transactions.json (every hash the run sent) and
// amounts.private.json ({ "contributions": { "<label>": "<base units>" }, "shares": { ... } }). The amounts file is
// git-ignored (`*.private.json`) and is never committed or printed: only the labels of a leak are shown.
// It scans every transaction input, every receipt log, every log the launcher and vault emitted, and the first 128
// storage slots of the launcher and the vault. Exit 0: no amount found. Exit 1: a leak, or a check that proves nothing.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, http, type Address, type Hex } from "viem";
import { ambiguousAmounts, scanForAmounts, type AmountMap, type Blob } from "./amount-leak.ts";

const rpc = process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";
const client = createPublicClient({
  chain: { id: 97, name: "BSC Testnet", nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } },
  transport: http(rpc),
});

const STORAGE_SLOTS = 128;
const LOG_PAGE = 9_000n; // the public node has answered with limits of 50,000 and then 10,000 blocks
const HASH = /^0x[0-9a-fA-F]{64}$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

function collectStrings(node: unknown, test: RegExp, out: string[] = []): string[] {
  if (typeof node === "string") {
    if (test.test(node)) out.push(node);
  } else if (Array.isArray(node)) {
    for (const v of node) collectStrings(v, test, out);
  } else if (node && typeof node === "object") {
    for (const v of Object.values(node)) collectStrings(v, test, out);
  }
  return out;
}

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));

function flattenAmounts(file: { contributions?: AmountMap; shares?: AmountMap }): AmountMap {
  const out: AmountMap = {};
  for (const [label, v] of Object.entries(file.contributions ?? {})) out[`contribution:${label}`] = v;
  for (const [label, v] of Object.entries(file.shares ?? {})) out[`share:${label}`] = v;
  return out;
}

async function main(runDir: string) {
  const dir = resolve(runDir);
  const addresses = readJson(`${dir}/addresses.json`);
  const hashes = [...new Set(collectStrings(readJson(`${dir}/transactions.json`), HASH))] as Hex[];
  const amounts = flattenAmounts(readJson(`${dir}/amounts.private.json`));
  if (hashes.length === 0) throw new Error("transactions.json holds no transaction hash: nothing to scan");
  if (Object.keys(amounts).length === 0) throw new Error("amounts.private.json holds no amount: the scan would prove nothing");

  const watched = [...new Set(collectStrings(addresses, ADDRESS))] as Address[];
  const blobs: Blob[] = [];
  let firstBlock = (1n << 63n) - 1n;

  for (const hash of hashes) {
    const [tx, receipt] = await Promise.all([client.getTransaction({ hash }), client.getTransactionReceipt({ hash })]);
    if (receipt.blockNumber < firstBlock) firstBlock = receipt.blockNumber;
    blobs.push({ where: `tx ${hash} input`, hex: tx.input });
    receipt.logs.forEach((log, i) =>
      blobs.push({ where: `tx ${hash} log ${i}`, hex: `${log.topics.join("").replace(/0x/g, "")}${log.data.slice(2)}` }),
    );
  }

  const head = await client.getBlockNumber();
  for (const address of watched) {
    // The public node limits the block range of a log query, so walk it in pages.
    for (let from = firstBlock; from <= head; from += LOG_PAGE) {
      const to = from + LOG_PAGE - 1n < head ? from + LOG_PAGE - 1n : head;
      const logs = await client.getLogs({ address, fromBlock: from, toBlock: to });
      logs.forEach((log) =>
        blobs.push({ where: `log ${log.transactionHash} from ${address}`, hex: `${log.topics.join("").replace(/0x/g, "")}${log.data.slice(2)}` }),
      );
    }
  }

  for (const address of [addresses.launcher, addresses.vault].filter(Boolean) as Address[]) {
    for (let slot = 0; slot < STORAGE_SLOTS; slot++) {
      const value = await client.getStorageAt({ address, slot: `0x${slot.toString(16)}` });
      if (value) blobs.push({ where: `storage ${address} slot ${slot}`, hex: value });
    }
  }

  // The revealed total and every wrap are public by design. If a private amount equals one, the scan cannot tell a leak
  // from the public figure, so it refuses to report a pass.
  const publicValues: bigint[] = [];
  if (addresses.launcher) {
    const total = await client
      .readContract({ address: addresses.launcher, abi: [{ type: "function", name: "revealedTotal", stateMutability: "view", inputs: [], outputs: [{ type: "uint64" }] }], functionName: "revealedTotal" })
      .catch(() => undefined);
    if (total !== undefined) publicValues.push(BigInt(total as bigint));
  }
  for (const v of (addresses.publicValues ?? []) as string[]) publicValues.push(BigInt(v));
  const ambiguous = ambiguousAmounts(amounts, publicValues);

  const findings = scanForAmounts(blobs, amounts);
  const lines = [
    `scanned ${hashes.length} transactions, ${blobs.length} pieces of data, ${Object.keys(amounts).length} amounts`,
    ...(ambiguous.length ? [`INVALID: amounts equal to a public value, the check proves nothing for: ${ambiguous.join(", ")}`] : []),
    ...(findings.length ? findings.map((f) => `LEAK: ${f.label} found in ${f.where}`) : ["no private amount found in the clear"]),
  ];
  console.log(lines.join("\n"));
  writeFileSync(`${dir}/leak-check.txt`, `${lines.join("\n")}\n`);
  process.exit(findings.length || ambiguous.length ? 1 : 0);
}

const runDir = process.argv[2];
if (!runDir) {
  console.error("usage: tsx scripts/check-no-amount-leak.ts <run-dir>");
  process.exit(2);
}
main(runDir).catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
