// Builds the site's record of the live scenarios from the evidence folders and the chain. Read-only: no transactions.
//
//   pnpm exec tsx apps/web/scripts/record-current-runs.ts
//
// Writes src/data/current-runs.json (Runs 16 to 21) and src/data/openfour-run-22.json. Only hashes, addresses and values
// the contracts already publish go in. The amounts files in the evidence folders are never read.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, http, parseAbi, type Address } from "viem";
import { bscTestnet } from "viem/chains";

const RUNS = {
  run16: "testnet-run-16-oversubscribed",
  run17: "testnet-run-17-sealed-refund",
  run18: "testnet-run-18-sealed-crowd-miss",
  run19: "testnet-run-19-crowd",
  run20: "testnet-run-20-openfour-oversubscribed",
  run21: "testnet-run-21-openfour-refund",
  run22: "testnet-run-22-openfour-modules",
} as const;
const KEPT = /^(create|close|finalize|finalizeUnwrap|launch|openCurve\.createToken|outsider\.buy|wallet\d+\.(contribute|claimTo|claimLeftoverTo|refund))$/;
const abi = parseAbi([
  "function version() view returns (string)", "function name() view returns (string)", "function symbol() view returns (string)",
  "function state() view returns (uint8)", "function minRaise() view returns (uint64)", "function hardCap() view returns (uint64)",
  "function minContributors() view returns (uint32)", "function revealedTotal() view returns (uint64)",
  "function leftoverWei() view returns (uint256)", "function paramsHash() view returns (bytes32)",
]);
const client = createPublicClient({ chain: bscTestnet, transport: http(process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com") });
assert.equal(await client.getChainId(), bscTestnet.id);
const data = (name: string) => new URL(`../src/data/${name}`, import.meta.url);
const write = (name: string, value: unknown) => writeFileSync(data(name), `${JSON.stringify(value, null, 2)}\n`);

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
    .filter(({ step, status }) => KEPT.test(step) && status === (step === "outsider.buy" ? "refused" : "ok"))
    .map(({ step, hash }) => [step, hash]));
  assert.ok(state === 4 || state === 2, `${id} is not finished: state ${state}`);
  assert.equal(state === 2 ? revealedTotal : 0n, 0n, `${id} failed and still published a total`);
  const openfour = version.startsWith("openfour");
  const common = {
    number: Number(id.slice(3)), kind: openfour ? "openfour" : "flap", version, factory: addresses.factory, launcher: address, name, symbol,
    wallets: addresses.wallets, minContributors: Number(minContributors), minRaise: String(minRaise), hardCap: String(hardCap),
    outcome: state === 4 ? "Launched" : "Refunded", state, revealedTotal: String(revealedTotal),
  };
  if (id === "run22") {
    write("openfour-run-22.json", {
      chainId: 97, ...common, core: addresses.core, token: addresses.token, shareToken: addresses.shareToken, openCurveToken: addresses.openCurveToken,
      paramsHash: await read("paramsHash"), total: String(revealedTotal), leftoverWei: String(await read("leftoverWei")), txHashes,
    });
  } else {
    records[id] = { ...common, txHashes };
  }
  console.log(`${id}: ${name} (${symbol}), ${version}, ${common.outcome}, ${Object.keys(txHashes).length} transactions`);
}
write("current-runs.json", records);
