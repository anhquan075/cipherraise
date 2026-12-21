import { decodeFunctionData, isAddressEqual, parseAbiItem, type Address, type Hex, type PublicClient, type TransactionReceipt, type WalletClient } from "viem";
import type { RaiseSnapshot } from "../components/RaiseStatus";
import { CQUOTE_ABI, LAUNCHER_ABI, VAULT_ABI, ZERO_HANDLE } from "./contracts";
import { dividendRecord, payoutMatches, type PayoutKind } from "./payout-check";
import { OPENFOUR_LAUNCHER_ABI } from "./openfour";

const transfer = parseAbiItem("event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount)");
const synced = parseAbiItem("event RevenueSynced(uint64 addedUnits, uint256 accRevenuePerUnit)");
const claims = {
  leftover: parseAbiItem("event LeftoverClaimed(address indexed contributor, address indexed recipient)"),
  share: parseAbiItem("event Claimed(address indexed contributor, address indexed recipient)"),
  dividend: parseAbiItem("event TaxClaimed(address indexed contributor, address indexed recipient)"),
  refund: parseAbiItem("event Refunded(address indexed contributor)"),
};

export async function readPayoutEvidence(
  publicClient: PublicClient, owner: Address,
  raise: Pick<RaiseSnapshot, "address" | "taxVault" | "shareToken" | "cQuote">, kind: PayoutKind, receipt: TransactionReceipt,
) {
  const blockNumber = receipt.blockNumber;
  const previous = blockNumber - 1n;
  const payer = kind === "dividend" ? raise.taxVault : raise.address;
  const token = kind === "share" ? raise.shareToken : raise.cQuote;
  if (receipt.status !== "success" || !receipt.to || !isAddressEqual(receipt.to, payer)) return "wrong-claim";

  // Block snapshots cannot isolate two balance changes in the same block.
  const [events, transfers, syncs] = await Promise.all([
    publicClient.getLogs({ address: payer, blockHash: receipt.blockHash, event: claims[kind], strict: true }),
    publicClient.getLogs({ address: token, blockHash: receipt.blockHash, event: transfer, strict: true }),
    kind === "dividend" ? publicClient.getLogs({ address: payer, blockHash: receipt.blockHash, event: synced, strict: true }) : [],
  ]);
  const mine = events.filter(({ args }) => isAddressEqual(args.contributor, owner));
  const moves = transfers.filter(({ args }) => isAddressEqual(args.from, owner) || isAddressEqual(args.to, owner));
  if (mine.length > 1 || moves.length > 1 || syncs.some((s) => s.transactionIndex > receipt.transactionIndex)) return "ambiguous";
  if (mine[0]?.transactionHash !== receipt.transactionHash) return "wrong-claim";
  if ("recipient" in mine[0].args && !isAddressEqual(mine[0].args.recipient, owner)) {
    return "third-party-recipient";
  }
  if (moves[0]?.transactionHash !== receipt.transactionHash ||
      !isAddressEqual(moves[0].args.from, payer) || !isAddressEqual(moves[0].args.to, owner)) return "wrong-claim";

  const credit = (blockNumber: bigint) => publicClient.readContract({
    address: raise.address, abi: LAUNCHER_ABI, functionName: "contributions", args: [owner], blockNumber,
  });
  const balance = (blockNumber: bigint) => publicClient.readContract({
    address: token, abi: CQUOTE_ABI, functionName: "confidentialBalanceOf", args: [owner], blockNumber,
  });
  const paid = (blockNumber: bigint) => publicClient.readContract({
    address: payer, abi: VAULT_ABI, functionName: "claimedTax", args: [owner], blockNumber,
  });
  const [creditBefore, creditAfter, before, after, dividend, unused] = await Promise.all([
    credit(previous), credit(blockNumber), balance(previous), balance(blockNumber),
    kind === "dividend" ? Promise.all([
      paid(previous), paid(blockNumber),
      publicClient.readContract({ address: payer, abi: VAULT_ABI, functionName: "accRevenuePerUnit", blockNumber }),
    ]) : null,
    kind === "leftover" ? publicClient.readContract({
      address: raise.address, abi: OPENFOUR_LAUNCHER_ABI, functionName: "leftoverUnits", blockNumber,
    }) : null,
  ]);
  if ((await publicClient.getBlock({ blockNumber })).hash !== receipt.blockHash) return "ambiguous";
  if (creditBefore === ZERO_HANDLE || after === ZERO_HANDLE || creditAfter === ZERO_HANDLE) return "wrong-claim";
  return { blockNumber, payer, token, creditBefore, creditAfter, before, after, dividend, unused };
}

export async function verifyPayout(
  publicClient: PublicClient, walletClient: WalletClient, owner: Address,
  raise: RaiseSnapshot, kind: PayoutKind, hash: Hex,
) {
  if (!walletClient.account || !isAddressEqual(owner, walletClient.account.address)) throw new Error("Wallet changed");
  const receipt = await publicClient.getTransactionReceipt({ hash });
  if (receipt.transactionHash.toLowerCase() !== hash.toLowerCase() || await publicClient.getChainId() !== 97) {
    throw new Error("Receipt or chain mismatch");
  }
  const evidence = await readPayoutEvidence(publicClient, owner, raise, kind, receipt);
  if (typeof evidence === "string") return evidence;
  const { payer, token, creditBefore, creditAfter, before, after, dividend } = evidence;
  const { decryptUserHandles } = await import("./zama");
  const read = async (contractAddress: Address, a: Hex, b: Hex) => {
    const values = await decryptUserHandles({ publicClient, walletClient, contractAddress, handles: [a, b] });
    return [values.get(a)!, values.get(b)!];
  };
  const [contribution, remaining] = await read(raise.address, creditBefore, creditAfter);
  const [start, end] = await read(token, before, after);
  if (evidence.unused !== null) {
    return payoutMatches(contribution, start, end, { kind: "leftover", unused: evidence.unused, total: raise.revealedTotal });
  }
  if (dividend) {
    const tx = await publicClient.getTransaction({ hash });
    if (tx.blockHash !== receipt.blockHash || tx.hash !== receipt.transactionHash) return "ambiguous";
    const { functionName } = decodeFunctionData({ abi: VAULT_ABI, data: tx.input });
    if (functionName !== "claim" && functionName !== "claimTo" && functionName !== "claimToWithSig") return "wrong-claim";
    const [oldPaid, newPaid, accumulator] = dividend;
    const [paidBefore, paidAfter] = await read(payer, oldPaid, newPaid);
    const matched = payoutMatches(contribution, start, end, { kind: "dividend", accumulator, paidBefore, paidAfter });
    return dividendRecord(hash, functionName !== "claimToWithSig", matched);
  }
  return payoutMatches(contribution, start, end, kind === "refund"
    ? { kind, remaining }
    : { kind: "share", reserved: raise.reservedUnits, total: raise.revealedTotal });
}
