// Builds the site's record of the live scenarios from the evidence folders and the chain. Read-only: no transactions.
//
//   pnpm exec tsx apps/web/scripts/record-current-runs.ts
//
// Writes src/data/current-runs.json (Runs 16 to 21), src/data/openfour-run-22.json, src/data/openfour-run-25.json,
// src/data/openfour-run-28.json, src/data/flap-run-23.json, src/data/flap-run-27.json,
// src/data/flap-run-29.json and src/data/flap-run-30.json. Only hashes, addresses and values the contracts already publish go in. The amounts files in the evidence folders are never read.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, http, parseAbi, parseEventLogs, type Address, type Hex } from "viem";
import { bscTestnet } from "viem/chains";
import { forkPoolOf } from "../src/lib/fork-pool.ts";
import { dividendRecord } from "../src/lib/payout-check.ts";

const RUNS = {
  run16: "testnet-run-16-oversubscribed",
  run17: "testnet-run-17-sealed-refund",
  run18: "testnet-run-18-sealed-crowd-miss",
  run19: "testnet-run-19-crowd",
  run20: "testnet-run-20-openfour-oversubscribed",
  run21: "testnet-run-21-openfour-refund",
  run22: "testnet-run-22-openfour-modules",
  run23: "testnet-run-23-dividends",
  run25: "testnet-run-25-mainnet-supply",
  run27: "testnet-run-27-hidden-limits",
  run28: "testnet-run-28-preset-validator",
  run29: "testnet-run-29-private-list",
  run30: "testnet-run-30-private-list-keeper",
} as const;
const KEPT = /^(create|close|finalize|finalizeUnwrap|launch|openCurve\.createToken|mismatched\.createToken|outsider\.buy|swap\.(buy|sell)|vault\.syncRevenue|wallet\d+\.(setMaxPrice|join|contribute|claimTo|claimLeftoverTo|refund|dividend))$/;
/** Sent so that Core would refuse them. */
const REFUSED = ["outsider.buy", "mismatched.createToken"];
const abi = parseAbi([
  "function version() view returns (string)", "function name() view returns (string)", "function symbol() view returns (string)",
  "function state() view returns (uint8)", "function minRaise() view returns (uint64)", "function hardCap() view returns (uint64)",
  "function minContributors() view returns (uint32)", "function revealedTotal() view returns (uint64)",
  "function leftoverWei() view returns (uint256)", "function paramsHash() view returns (bytes32)",
  "function clearingLevel() view returns (uint8)",
]);
const launchAbi = parseAbi(["event TokenLaunched(address indexed token, address indexed pool, address indexed shareToken, address taxVault, uint256 poolQuoteWei)"]);
const vaultAbi = parseAbi(["function cQuote() view returns (address)"]);
const client = createPublicClient({ chain: bscTestnet, transport: http(process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com") });
assert.equal(await client.getChainId(), bscTestnet.id);
const data = (name: string) => new URL(`../src/data/${name}`, import.meta.url);
const write = (name: string, value: unknown) => writeFileSync(data(name), `${JSON.stringify(value, null, 2)}\n`);

const supplyAbi = parseAbi(["function saleAmount() view returns (uint256)", "function totalSupply() view returns (uint256)"]);
/** What the raise sold, what the token has in all, and the PancakeSwap pool that holds the rest. */
async function supply(launcher: Address, token: Address) {
  const [saleAmount, totalSupply, pool] = await Promise.all([
    client.readContract({ address: launcher, abi: supplyAbi, functionName: "saleAmount" }),
    client.readContract({ address: token, abi: supplyAbi, functionName: "totalSupply" }),
    forkPoolOf(client, token),
  ]);
  return { saleAmount: String(saleAmount), totalSupply: String(totalSupply), pool };
}

const records: Record<string, object> = {};
for (const [id, dir] of Object.entries(RUNS)) {
  const file = (name: string) => JSON.parse(readFileSync(new URL(`../../../evidence/${dir}/${name}`, import.meta.url), "utf8"));
  const addresses = file("addresses.json");
  const transactions: { step: string; status: string; hash: string }[] = file("transactions.json");
  const address: Address = addresses.launcher;
  const read = <F extends (typeof abi)[number]["name"]>(functionName: F) => client.readContract({ address, abi, functionName });
  const [version, name, symbol, state, minRaise, hardCap, minContributors, revealedTotal] = await Promise.all([
    read("version"), read("name"), read("symbol"), read("state"), read("minRaise"), read("hardCap"), read("minContributors"), read("revealedTotal"),
  ]);
  const txHashes = Object.fromEntries(transactions
    .filter(({ step, status }) => KEPT.test(step) && status === (REFUSED.includes(step) ? "refused" : "ok"))
    .map(({ step, hash }) => [step, hash]));
  assert.ok(state === 4 || state === 2, `${id} is not finished: state ${state}`);
  assert.equal(state === 2 ? revealedTotal : 0n, 0n, `${id} failed and still published a total`);
  const openfour = version.startsWith("openfour");
  const common = {
    number: Number(id.slice(3)), kind: openfour ? "openfour" : "flap", version, factory: addresses.factory, launcher: address, name, symbol,
    wallets: addresses.wallets, minContributors: Number(minContributors), minRaise: String(minRaise), hardCap: String(hardCap),
    outcome: state === 4 ? "Launched" : "Refunded", state, revealedTotal: String(revealedTotal),
  };
  if (id === "run22" || id === "run25" || id === "run28") {
    write(`openfour-run-${common.number}.json`, {
      chainId: 97, ...common, core: addresses.core, token: addresses.token, shareToken: addresses.shareToken, openCurveToken: addresses.openCurveToken,
      paramsHash: await read("paramsHash"), total: String(revealedTotal), leftoverWei: String(await read("leftoverWei")),
      ...(id !== "run22" ? await supply(address, addresses.token) : {}), txHashes,
    });
  } else if (id === "run23") {
    // The wallets' own checks: one line for each dividend, then one for who may open the dividend records.
    const lines = readFileSync(new URL(`../../../evidence/${dir}/dividends-checked.txt`, import.meta.url), "utf8").trim().split("\n");
    assert.equal(lines.length, 6);
    assert.ok(lines.every((line) => line.endsWith(": yes")));
    const receipts = await Promise.all(["create", "launch"].map((step) => client.getTransactionReceipt({ hash: txHashes[step] as Hex })));
    const [launched] = parseEventLogs({ abi: launchAbi, logs: receipts[1].logs });
    const results = lines.slice(0, 5).map((line, i) => dividendRecord(txHashes[`wallet${i + 1}.dividend`], line.includes("(direct)"), true));
    write("flap-run-23.json", {
      chainId: 97, ...common, creator: receipts[0].from, quoteToken: await client.readContract({ address: launched.args.taxVault, abi: vaultAbi, functionName: "cQuote" }),
      token: launched.args.token, shareToken: launched.args.shareToken, pool: launched.args.pool, taxVault: launched.args.taxVault, txHashes,
      results: results.map(({ claim, localCheck, receipt }) => ({ claim, localCheck, receipt })), rule: results[0].rule,
      permissionBlock: Number(/^block (\d+)/.exec(lines[5])![1]),
    });
  } else if (id === "run27") {
    write("flap-run-27.json", { chainId: 97, ...common, clearingLevel: await read("clearingLevel"), token: addresses.token, shareToken: addresses.shareToken, taxVault: addresses.taxVault, txHashes });
  } else if (id === "run29" || id === "run30") {
    write(`flap-run-${common.number}.json`, { chainId: 97, ...common, token: addresses.token, shareToken: addresses.shareToken, taxVault: addresses.taxVault, txHashes });
  } else {
    records[id] = { ...common, txHashes };
  }
  console.log(`${id}: ${name} (${symbol}), ${version}, ${common.outcome}, ${Object.keys(txHashes).length} transactions`);
}
write("current-runs.json", records);
