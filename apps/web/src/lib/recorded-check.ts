import { padHex, parseAbi, parseEventLogs, zeroHash, type Address, type Hex, type PublicClient, type TransactionReceipt } from "viem";
import deployment from "../data/bsc-testnet.json" with { type: "json" };

const { evidence, confidentialQuoteToken, confidentialWbnbToken } = deployment.cipherraise;
const { ev2, ev4 } = evidence.runs;
const seven = deployment.openfour.run;
export const runFourPool = "0x208c9e67b54824fe11ce30f06fb02338346c644e";
export const quoteRate = 10n ** 12n;
export const runSevenBudget = { total: 1875n, leftoverWei: 20_625_000_000_002n };
const portalTopic = "0x1cd955dcdd7a83382ee57896bcbc339565a84f9c8a35d2f70cf6c797bcce3aad";
const accessAbi = parseAbi([
  "function aclAddress() view returns (address)",
  "function claimedTax(address) view returns (bytes32)",
  "function confidentialBalanceOf(address) view returns (bytes32)",
  "function persistAllowed(bytes32, address) view returns (bool)",
  "function isAllowedForDecryption(bytes32) view returns (bool)",
]);
const flapEvents = parseAbi([
  "event TokenLaunched(address indexed token, address indexed pool, address indexed shareToken, address taxVault, uint256 poolQuoteWei)",
  "event RevenueSynced(uint64 addedUnits, uint256 accRevenuePerUnit)",
  "event Swap(address indexed sender, uint256 amount0In, uint256 amount1In, uint256 amount0Out, uint256 amount1Out, address indexed to)",
]);
const forkAbi = parseAbi([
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

export type RecordedRun = 2 | 4 | 7;
const same = (a: string | null, b: string) => a?.toLowerCase() === b.toLowerCase();

export function matchesBudget(total: bigint, spent: bigint, leftoverWei: bigint, units: bigint) {
  return total === runSevenBudget.total && leftoverWei === runSevenBudget.leftoverWei
    && spent + leftoverWei === total * quoteRate && units === leftoverWei / quoteRate;
}

export function matchesTrade(tx: TransactionReceipt, direction: "buy" | "sell") {
  const trader = ev4.wallets[2];
  const router = deployment.flap.v2Router;
  if (tx.status !== "success" || !same(tx.to, router) || !same(tx.from, trader)) return false;
  // For this recorded pair, token0 is test USD and token1 is the launched token.
  return parseEventLogs({ abi: flapEvents, logs: tx.logs, eventName: "Swap" }).some(({ address, args }) =>
    same(address, runFourPool) && same(args.sender, router) && same(args.to, trader)
      && (direction === "buy"
        ? args.amount0In > 0n && args.amount1Out > 0n && args.amount1In === 0n && args.amount0Out === 0n
        : args.amount1In > 0n && args.amount0Out > 0n && args.amount0In === 0n && args.amount1Out === 0n));
}

// Sample one encrypted record. These flags do not enumerate every authorized account.
export async function checkPermissions(client: PublicClient, run: 4 | 7) {
  if (await client.getChainId() !== 97) throw new Error("Wrong network");
  const blockNumber = await client.getBlockNumber();
  const wallets = (run === 4 ? ev4 : seven).wallets as Address[];
  if (new Set(wallets.map(w => w.toLowerCase())).size !== 3) throw new Error("Expected three wallets");
  const owner = run === 4 ? 1 : 0;
  const config = { abi: accessAbi, blockNumber };
  const [address, handle] = await Promise.all([
    client.readContract({ ...config, address: deployment.cipherraise.launcherFactory as Address, functionName: "aclAddress" }),
    client.readContract({
      ...config, address: (run === 4 ? ev4.taxVault : seven.shareToken) as Address,
      functionName: run === 4 ? "claimedTax" : "confidentialBalanceOf", args: [wallets[owner]],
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
    if (!tx || !same(tx.from, wallet)) return false;
    const logs = parseEventLogs({ abi: payouts, logs: tx.logs, eventName: "Contributed" });
    return logs.some(log => same(log.address, launcher) && same(log.args.contributor, wallet));
  }
  const hashes = evidence.txHashes;
  if (run === 2) {
    const refunds = await Promise.all([hashes.ev2_wallet1_refund, hashes.ev2_wallet2_refund, hashes.ev2_wallet3_refund]
      .map(hash => receipt(hash, ev2.launcher)));
    return refunds.every((tx, i) => tx && matchesPayout(tx, "Refunded", ev2.launcher, confidentialQuoteToken, ev2.wallets[i]))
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
    const launched = parseEventLogs({ abi: flapEvents, logs: launch.logs, eventName: "TokenLaunched" });
    const synced = parseEventLogs({ abi: flapEvents, logs: sync.logs, eventName: "RevenueSynced" });
    const tokenWord = padHex(ev4.token as Address).toLowerCase();
    return launch.logs.some(log => same(log.address, deployment.flap.portal) && log.topics[0] === portalTopic
        && log.data.toLowerCase().startsWith(tokenWord))
      && launched.some(({ address, args }) => same(address, launcher) && same(args.token, ev4.token)
        && same(args.pool, runFourPool) && same(args.shareToken, shareToken) && same(args.taxVault, taxVault))
      && launch.blockNumber < buy.blockNumber && buy.blockNumber < sell.blockNumber && sell.blockNumber < sync.blockNumber
      && sync.blockNumber < direct.blockNumber && sync.blockNumber < relayed.blockNumber
      && matchesTrade(buy, "buy") && matchesTrade(sell, "sell")
      && synced.some(({ address, args }) => same(address, taxVault) && args.addedUnits > 0n)
      && matchesPayout(share, "Claimed", launcher, shareToken, a, c)
      && matchesPayout(relay, "Claimed", launcher, shareToken, b, b, a)
      && matchesPayout(direct, "TaxClaimed", taxVault, confidentialQuoteToken, a)
      && matchesPayout(relayed, "TaxClaimed", taxVault, confidentialQuoteToken, b, b, a)
      ? "matched" : "mismatch";
  }
  try {
    return await checkRunSeven();
  } finally {
    active = false;
  }
  async function checkRunSeven() {
    const address = seven.launcher as Address;
    const wallets = (["wallet1", "wallet2", "wallet3"] as const).map((wallet, index) => {
      const owner = seven.wallets[index];
      return [owner, Promise.all([
        contributed(seven.txHashes[`${wallet}.contribute`], confidentialWbnbToken, address, owner),
        receipt(seven.txHashes[`${wallet}.claimTo`], address),
        receipt(seven.txHashes[`${wallet}.claimLeftoverTo`], address),
      ])] as const;
    });
    const launchReceipt = receipt(seven.txHashes.launch, address);
    const fields = Promise.all((["saleAmount", "revealedTotal", "leftoverUnits", "leftoverWei"] as const)
      .map(async functionName => client.readContract({ abi: forkAbi, address, functionName })));
    // Reads run concurrently but are checked in order, so an early mismatch leaves later results unobserved.
    for (const pending of [launchReceipt, fields, ...wallets.map(([, reads]) => reads)]) pending.catch(() => {});
    const tx = await launchReceipt;
    if (!tx) return "mismatch";
    const launch = parseEventLogs({ abi: forkAbi, logs: tx.logs, eventName: "TokenLaunched" });
    const [sale, total, unused, leftover] = await fields;
    if (sale <= 0n || !launch.some(log => same(log.address, address)
      && same(log.args.token, seven.token) && same(log.args.shareToken, seven.shareToken)
      && log.args.tokensBought === sale && matchesBudget(total, log.args.quoteSpent, leftover, unused))) return "mismatch";
    for (const [owner, reads] of wallets) {
      const [deposit, share, returned] = await reads;
      if (!deposit || !share || !returned || !matchesPayout(share, "Claimed", address, seven.shareToken, owner)
        || !matchesPayout(returned, "LeftoverClaimed", address, confidentialWbnbToken, owner)) return "mismatch";
    }
    return new Set(seven.wallets.map(w => w.toLowerCase())).size === 3 ? "matched" : "mismatch";
  }
}
