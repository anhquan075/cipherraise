import { padHex, parseAbi, parseEventLogs, zeroHash, type Address, type Hex, type PublicClient, type TransactionReceipt } from "viem";
import deployment from "../data/bsc-testnet.json" with { type: "json" };
import template from "../data/openfour-template.json" with { type: "json" };
import eight from "../data/openfour-run-8.json" with { type: "json" };
import thirteen from "../data/openfour-run-13.json" with { type: "json" };
import twentyTwo from "../data/openfour-run-22.json" with { type: "json" };
import current from "../data/current-runs.json" with { type: "json" };
import { flapRuns, holdersOf, type FlapRun } from "./flap-demo.ts";

const { evidence } = deployment.cipherraise;
const { confidentialQuoteToken, confidentialWbnbToken } = deployment.previousDeployments.v3_0_0;
const { ev4 } = evidence.runs;
const seven = deployment.openfour.run;
const { openfour_v1_3_0, openfour_v1_4_0 } = deployment.openfour.previousFactories;
/** Each fork recording with the factory and quote token it used. */
const forkRuns = {
  7: { record: seven, deployed: openfour_v1_3_0, quoteToken: confidentialWbnbToken },
  8: { record: eight, deployed: openfour_v1_3_0, quoteToken: confidentialWbnbToken },
  13: { record: thirteen, deployed: openfour_v1_4_0, quoteToken: openfour_v1_4_0.confidentialWbnbToken },
  22: { record: twentyTwo, deployed: deployment.openfour, quoteToken: deployment.openfour.confidentialWbnbToken },
};
export type ForkRun = keyof typeof forkRuns;
export const isForkRun = (run: RecordedRun): run is ForkRun => run in forkRuns;
/** The five-wallet Flap runs that went on to trades and dividends. */
export const isFlapRun = (run: RecordedRun): run is FlapRun => run in flapRuns;
export const runFourPool = "0x208c9e67b54824fe11ce30f06fb02338346c644e";
export const quoteRate = 10n ** 12n;
const budgetOf = (run: { total: string; leftoverWei: string }) => ({ total: BigInt(run.total), leftoverWei: BigInt(run.leftoverWei) });
export const runSevenBudget = { total: 1875n, leftoverWei: 20_625_000_000_002n };
export const budgets: Record<ForkRun, typeof runSevenBudget> = {
  7: runSevenBudget, 8: budgetOf(eight), 13: budgetOf(thirteen), 22: budgetOf(twentyTwo),
};
const portalTopic = "0x1cd955dcdd7a83382ee57896bcbc339565a84f9c8a35d2f70cf6c797bcce3aad";
const accessAbi = parseAbi([
  "function aclAddress() view returns (address)",
  "function claimedTax(address) view returns (bytes32)",
  "function confidentialBalanceOf(address) view returns (bytes32)",
  "function persistAllowed(bytes32, address) view returns (bool)",
  "function isAllowedForDecryption(bytes32) view returns (bool)",
]);
const flapEvents = parseAbi([
  "event ConfidentialLauncherCreated(address indexed factory,address indexed launcher,address indexed creator,bytes32 launchSalt)",
  "event RaiseClosed(bytes32 indexed totalHandle)",
  "event RaiseFinalized(uint64 plainTotal,uint8 indexed nextState)",
  "event Transfer(address indexed from,address indexed to,uint256 value)",
  "event TokenLaunched(address indexed token, address indexed pool, address indexed shareToken, address taxVault, uint256 poolQuoteWei)",
  "event RevenueSynced(uint64 addedUnits, uint256 accRevenuePerUnit)",
  "event Swap(address indexed sender, uint256 amount0In, uint256 amount1In, uint256 amount0Out, uint256 amount1Out, address indexed to)",
]);
const forkAbi = parseAbi([
  "event CrowdConfirmed(uint64 plainCount, bool passed)",
  "event OpenFourLauncherCreated(address indexed launcher, address indexed creator, address indexed quoteAdapter)",
  "function paramsHash() view returns (bytes32)",
  "function openFourCore() view returns (address)",
  "function version() view returns (string)",
  "event TokenLaunched(address indexed token, address indexed shareToken, uint256 quoteSpent, uint256 tokensBought)",
  "function saleAmount() view returns (uint256)",
  "function leftoverUnits() view returns (uint64)",
  "function leftoverWei() view returns (uint256)",
  "function revealedTotal() view returns (uint64)",
]);
const payouts = parseAbi([
  "event Contributed(address indexed contributor)",
  "event Claimed(address indexed contributor, address indexed recipient)",
  "event TaxClaimed(address indexed contributor, address indexed recipient)",
  "event LeftoverClaimed(address indexed contributor, address indexed recipient)",
  "event Refunded(address indexed contributor)",
  "event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount)",
]);

export type RecordedRun = 4 | 7 | 8 | 10 | 13 | 17 | 22 | 23;
const same = (a: string | null, b: string) => a?.toLowerCase() === b.toLowerCase();

export function matchesBudget(total: bigint, spent: bigint, leftoverWei: bigint, units: bigint, expected = runSevenBudget) {
  return total === expected.total && leftoverWei === expected.leftoverWei
    && spent + leftoverWei === total * quoteRate && units === leftoverWei / quoteRate;
}

// Compare with the recording, not with the current deployment: new raises use a later version.
export function matchesForkSettings(record: typeof eight | typeof thirteen | typeof twentyTwo, core: string, commitment: string, version: string) {
  const paramsHash = "paramsHash" in record ? record.paramsHash : template.paramsHash;
  return same(core, record.core) && commitment === paramsHash && version === record.version;
}

/** A failed raise on the current version publishes a zero in place of its total. */
export function matchesSealedFailure(tx: TransactionReceipt, launcher: string) {
  return parseEventLogs({ abi: flapEvents, logs: tx.logs, eventName: "RaiseFinalized" })
    .some(log => same(log.address, launcher) && log.args.plainTotal === 0n && log.args.nextState === 2);
}

/** The launcher's own event says the wallet count was decrypted and reached the minimum. */
export function matchesCrowd(tx: TransactionReceipt, launcher: string) {
  return parseEventLogs({ abi: forkAbi, logs: tx.logs, eventName: "CrowdConfirmed" })
    .some(log => same(log.address, launcher) && log.args.passed);
}

export function matchesTrade(tx: TransactionReceipt, direction: "buy" | "sell", pool = runFourPool, trader = ev4.wallets[2]) {
  const router = deployment.flap.v2Router;
  if (tx.status !== "success" || !same(tx.to, router) || !same(tx.from, trader)) return false;
  // For this recorded pair, token0 is test USD and token1 is the launched token.
  return parseEventLogs({ abi: flapEvents, logs: tx.logs, eventName: "Swap" }).some(({ address, args }) =>
    same(address, pool) && same(args.sender, router) && same(args.to, trader)
      && (direction === "buy"
        ? args.amount0In > 0n && args.amount1Out > 0n && args.amount1In === 0n && args.amount0Out === 0n
        : args.amount1In > 0n && args.amount0Out > 0n && args.amount0In === 0n && args.amount1Out === 0n));
}

// Sample one encrypted record. These flags do not enumerate every authorized account.
export async function checkPermissions(client: PublicClient, run: Exclude<RecordedRun, 17>) {
  if (await client.getChainId() !== 97) throw new Error("Wrong network");
  const blockNumber = await client.getBlockNumber();
  const flap = isFlapRun(run) ? flapRuns[run] : run === 4 ? ev4 : null;
  const record = isForkRun(run) ? forkRuns[run].record : flap!;
  const wallets = record.wallets as Address[];
  if (new Set(wallets.map(w => w.toLowerCase())).size !== (isFlapRun(run) ? 5 : 3)) throw new Error("Unexpected wallet count");
  const owner = flap ? 1 : 0;
  const config = { abi: accessAbi, blockNumber };
  const [address, handle] = await Promise.all([
    client.readContract({ ...config, address: deployment.cipherraise.launcherFactory as Address, functionName: "aclAddress" }),
    client.readContract({
      ...config, address: (flap?.taxVault ?? record.shareToken) as Address,
      functionName: flap ? "claimedTax" : "confidentialBalanceOf", args: [wallets[owner]],
    }),
  ]);
  if (handle === zeroHash) throw new Error("No encrypted record");
  const flags = await Promise.all([
    ...wallets.map(account => client.readContract({
      ...config, address, functionName: "persistAllowed", args: [handle, account],
    })),
    client.readContract({ ...config, address, functionName: "isAllowedForDecryption", args: [handle] }),
  ]);
  return { blockNumber, flags, expected: flags.every((allowed, i) => allowed === (i === owner)) };
}

export function matchesPayout(
  receipt: TransactionReceipt, event: "Claimed" | "TaxClaimed" | "LeftoverClaimed" | "Refunded",
  payer: string, token: string, owner: string, recipient = owner, sender = owner,
) {
  if (receipt.status !== "success" || !same(receipt.to, payer) || !same(receipt.from, sender)) return false;
  const logs = parseEventLogs({ abi: payouts, logs: receipt.logs, strict: true });
  const claims = logs.filter(log => same(log.address, payer) && log.eventName === event);
  const transfers = logs.filter(log => same(log.address, token) && log.eventName === "ConfidentialTransfer");
  if (claims.length !== 1 || transfers.length !== 1) return false;
  const claim = claims[0].args;
  const move = transfers[0].args;
  return "contributor" in claim && same(claim.contributor, owner)
    && same("recipient" in claim ? claim.recipient : claim.contributor, recipient)
    && "amount" in move && move.amount !== zeroHash && same(move.from, payer) && same(move.to, recipient);
}

function matchesMarket(
  record: typeof ev4 | (typeof flapRuns)[FlapRun], pool: string, trader: string,
  launch: TransactionReceipt, buy: TransactionReceipt, sell: TransactionReceipt, sync: TransactionReceipt,
) {
  const launched = parseEventLogs({ abi: flapEvents, logs: launch.logs, eventName: "TokenLaunched" });
  const synced = parseEventLogs({ abi: flapEvents, logs: sync.logs, eventName: "RevenueSynced" });
  const tokenWord = padHex(record.token as Address).toLowerCase();
  return launch.logs.some(log => same(log.address, deployment.flap.portal) && log.topics[0] === portalTopic
      && log.data.toLowerCase().startsWith(tokenWord))
    && launched.some(({ address, args }) => same(address, record.launcher) && same(args.token, record.token)
      && same(args.pool, pool) && same(args.shareToken, record.shareToken) && same(args.taxVault, record.taxVault))
    && launch.blockNumber < buy.blockNumber && buy.blockNumber < sell.blockNumber && sell.blockNumber < sync.blockNumber
    && matchesTrade(buy, "buy", pool, trader) && matchesTrade(sell, "sell", pool, trader)
    && synced.some(({ address, args }) => same(address, record.taxVault) && args.addedUnits > 0n);
}

export async function checkRecordedRun(client: PublicClient, run: RecordedRun, onRead?: (count: number) => void) {
  if (await client.getChainId() !== 97) return "network";
  let count = 0;
  let active = true;
  async function receipt(hash: string, target: string) {
    const tx = await client.getTransactionReceipt({ hash: hash as Hex });
    if (active) onRead?.(++count);
    if (tx.status !== "success" || !same(tx.transactionHash, hash) || !same(tx.to, target)) return null;
    return tx;
  }
  async function contributed(hash: string, token: string, launcher: string, wallet: string) {
    const tx = await receipt(hash, token);
    if (!tx || !same(tx.from, wallet)) return null;
    const logs = parseEventLogs({ abi: payouts, logs: tx.logs, eventName: "Contributed" });
    return logs.some(log => same(log.address, launcher) && same(log.args.contributor, wallet)) ? tx : null;
  }
  const hashes = evidence.txHashes;
  if (run === 17) {
    const { launcher, wallets, txHashes: h } = current.run17;
    const [finalize, ...refunds] = await Promise.all([h.finalize, h["wallet1.refund"], h["wallet2.refund"], h["wallet3.refund"]]
      .map(hash => receipt(hash, launcher)));
    return finalize && matchesSealedFailure(finalize, launcher)
      && refunds.every((tx, i) => tx && matchesPayout(tx, "Refunded", launcher, deployment.cipherraise.confidentialQuoteToken, wallets[i]))
      ? "matched" : "mismatch";
  }
  if (run === 4) {
    const { launcher, shareToken, taxVault, wallets: [a, b, c] } = ev4;
    const [launch, share, relay, sync, direct, relayed, first, second, buy, sell] = await Promise.all([
      receipt(hashes.ev4_launch, launcher), receipt(hashes.ev4_claimTo, launcher), receipt(hashes.ev4_claimToWithSig, launcher),
      receipt(hashes.ev4_vaultSync, taxVault), receipt(hashes.ev4_vaultClaim, taxVault), receipt(hashes.ev4_vaultClaimToWithSig, taxVault),
      contributed(hashes.ev4_contributeA, confidentialQuoteToken, launcher, a),
      contributed(hashes.ev4_contributeB, confidentialQuoteToken, launcher, b),
      receipt(hashes.ev4_buy, deployment.flap.v2Router), receipt(hashes.ev4_sell, deployment.flap.v2Router),
    ]);
    if (!launch || !share || !relay || !sync || !direct || !relayed || !first || !second || !buy || !sell) return "mismatch";
    return matchesMarket(ev4, runFourPool, c, launch, buy, sell, sync)
      && sync.blockNumber < direct.blockNumber && sync.blockNumber < relayed.blockNumber
      && matchesPayout(share, "Claimed", launcher, shareToken, a, c)
      && matchesPayout(relay, "Claimed", launcher, shareToken, b, b, a)
      && matchesPayout(direct, "TaxClaimed", taxVault, confidentialQuoteToken, a)
      && matchesPayout(relayed, "TaxClaimed", taxVault, confidentialQuoteToken, b, b, a)
      ? "matched" : "mismatch";
  }
  try {
    if (isFlapRun(run)) return await checkFiveWallets(run);
    return await checkFork(run);
  } finally {
    active = false;
  }
  async function checkFiveWallets(run: FlapRun) {
    const record = flapRuns[run];
    const { launcher, shareToken, taxVault, pool, wallets, creator, factory, quoteToken, txHashes: h } = record;
    const { portal, v2Router, quoteUsd } = deployment.flap;
    const [create, close, finalize, unwrap, launch, buy, sell, sync, holders] = await Promise.all([
      receipt(h.create, portal), receipt(h.close, launcher), receipt(h.finalize, launcher),
      receipt(h.finalizeUnwrap, quoteToken), receipt(h.launch, launcher),
      receipt(h["swap.buy"], v2Router), receipt(h["swap.sell"], v2Router), receipt(h["vault.syncRevenue"], taxVault),
      Promise.all(holdersOf(run).map(({ address, contribution, share, dividend }) => Promise.all([
        contributed(h[contribution], quoteToken, launcher, address),
        receipt(h[share], launcher), receipt(h[dividend], taxVault),
      ]))),
    ]);
    if (!create || !close || !finalize || !unwrap || !launch || !buy || !sell || !sync) return "mismatch";
    const created = parseEventLogs({ abi: flapEvents, logs: create.logs, eventName: "ConfidentialLauncherCreated" });
    const closed = parseEventLogs({ abi: flapEvents, logs: close.logs, eventName: "RaiseClosed" });
    const finalized = parseEventLogs({ abi: flapEvents, logs: finalize.logs, eventName: "RaiseFinalized" });
    const unwrapped = parseEventLogs({ abi: flapEvents, logs: unwrap.logs, eventName: "Transfer" });
    const total = finalized.find(log => same(log.address, launcher) && log.args.nextState === 3)?.args.plainTotal;
    if (!total) return "mismatch";
    return new Set(wallets.map(w => w.toLowerCase())).size === 5
      && close.blockNumber < finalize.blockNumber && finalize.blockNumber < unwrap.blockNumber
      && unwrap.blockNumber < launch.blockNumber && same(create.from, creator)
      && created.some(({ address, args }) => same(address, factory)
        && same(args.factory, address) && same(args.launcher, launcher) && same(args.creator, creator))
      && closed.some(log => same(log.address, launcher))
      && unwrapped.some(({ address, args }) => same(address, quoteUsd) && same(args.from, quoteToken)
        && same(args.to, launcher) && args.value === total * quoteRate)
      && matchesMarket(record, pool, wallets[3], launch, buy, sell, sync)
      && holders.every(([deposit, share, dividend], i) => deposit && share && dividend
        && create.blockNumber < deposit.blockNumber && deposit.blockNumber < close.blockNumber
        && launch.blockNumber < share.blockNumber && share.blockNumber < buy.blockNumber
        && sync.blockNumber < dividend.blockNumber
        && matchesPayout(share, "Claimed", launcher, shareToken, wallets[i])
        && matchesPayout(dividend, "TaxClaimed", taxVault, quoteToken,
          wallets[i], wallets[i], i === 1 ? wallets[0] : wallets[i]))
      ? "matched" : "mismatch";
  }
  async function checkFork(run: ForkRun) {
    const { record, deployed, quoteToken } = forkRuns[run];
    const address = record.launcher as Address;
    const budget = budgets[run];
    if ("core" in record) {
      const creation = await receipt(record.txHashes.create, record.factory);
      if (!creation || !same(record.factory, deployed.launcherFactory)) return "mismatch";
      const created = parseEventLogs({ abi: forkAbi, logs: creation.logs, eventName: "OpenFourLauncherCreated" });
      if (!created.some(log => same(log.address, record.factory) && same(log.args.launcher, address)
        && same(log.args.creator, creation.from) && same(log.args.quoteAdapter, deployed.wbnbQuoteAdapter))) return "mismatch";
      const config = { abi: forkAbi, address };
      const [core, commitment, version] = await Promise.all([
        client.readContract({ ...config, functionName: "openFourCore" }),
        client.readContract({ ...config, functionName: "paramsHash" }),
        client.readContract({ ...config, functionName: "version" }),
      ]);
      if (!matchesForkSettings(record, core, commitment, version)) return "mismatch";
    }
    if ("confirmCrowd" in record.txHashes) {
      const crowd = await receipt(record.txHashes.confirmCrowd, address);
      if (!crowd || !matchesCrowd(crowd, address)) return "mismatch";
    }
    const wallets = (["wallet1", "wallet2", "wallet3"] as const).map((wallet, index) => {
      const owner = record.wallets[index];
      return [owner, Promise.all([
        contributed(record.txHashes[`${wallet}.contribute`], quoteToken, address, owner),
        receipt(record.txHashes[`${wallet}.claimTo`], address),
        receipt(record.txHashes[`${wallet}.claimLeftoverTo`], address),
      ])] as const;
    });
    const launchReceipt = receipt(record.txHashes.launch, address);
    const fields = Promise.all((["saleAmount", "revealedTotal", "leftoverUnits", "leftoverWei"] as const)
      .map(async functionName => client.readContract({ abi: forkAbi, address, functionName })));
    // Reads run concurrently but are checked in order, so an early mismatch leaves later results unobserved.
    for (const pending of [launchReceipt, fields, ...wallets.map(([, reads]) => reads)]) pending.catch(() => {});
    const tx = await launchReceipt;
    if (!tx) return "mismatch";
    const launch = parseEventLogs({ abi: forkAbi, logs: tx.logs, eventName: "TokenLaunched" });
    const [sale, total, unused, leftover] = await fields;
    if (sale <= 0n || !launch.some(log => same(log.address, address)
      && same(log.args.token, record.token) && same(log.args.shareToken, record.shareToken)
      && log.args.tokensBought === sale && matchesBudget(total, log.args.quoteSpent, leftover, unused, budget))) return "mismatch";
    for (const [owner, reads] of wallets) {
      const [deposit, share, returned] = await reads;
      if (!deposit || !share || !returned || !matchesPayout(share, "Claimed", address, record.shareToken, owner)
        || !matchesPayout(returned, "LeftoverClaimed", address, quoteToken, owner)) return "mismatch";
    }
    return new Set(record.wallets.map(w => w.toLowerCase())).size === 3 ? "matched" : "mismatch";
  }
}
