import { TransactionNotFoundError, type Address, type Hex } from "viem";
import {
  callIdentity, RevertedTransactionError, waitForSuccess, type CallIdentity, type ReceiptClient, type SentCall,
} from "./wait-for-success.ts";

export const actionLabels = {
  create: "Create raise", mint: "Mint test USD", deposit: "Deposit BNB", approve: "Approve wrapper",
  wrap: "Wrap quote", join: "Join the private list", "max-price": "Set highest price", contribute: "Contribution", close: "Close raise", "confirm-crowd": "Confirm crowd", finalize: "Finalize total",
  "finalize-unwrap": "Complete unwrap", launch: "Launch token", share: "Claim share",
  relayShare: "Relay share", sync: "Sync revenue", dividend: "Claim dividends", relayDividend: "Relay dividends",
  leftover: "Claim returned quote", trade: "Test trade", abortLaunch: "Abort launch", abortStalledClose: "Abort close", refund: "Claim refund",
};
export type RaiseAction = keyof typeof actionLabels;
export type RaiseReceipt = {
  action: RaiseAction;
  hash: Hex;
  status: "pending" | "confirmed" | "reverted" | "unverified";
  identity?: CallIdentity;
};

const histories = new Map<string, RaiseReceipt[]>();
const subscribers = new Set<() => void>();

export function subscribeReceipts(notify: () => void) {
  subscribers.add(notify);
  return () => { subscribers.delete(notify); };
}

export function receiptKey(launcher: string, account: string) {
  return `cipherraise:97:${launcher}:${account}`.toLowerCase();
}

export function getReceipts(key: string): RaiseReceipt[] {
  const cached = histories.get(key);
  if (cached) return cached;
  let entries: RaiseReceipt[] = [];
  try {
    const data = JSON.parse(sessionStorage.getItem(key) ?? "[]");
    if (Array.isArray(data)) entries = data.filter((item: RaiseReceipt) =>
      item && typeof item.action === "string" && Object.hasOwn(actionLabels, item.action)
      && typeof item.hash === "string" && /^0x[\da-f]{64}$/i.test(item.hash)
      && ["pending", "confirmed", "reverted", "unverified"].includes(item.status));
  } catch { /* Storage can be disabled. Keep this page's receipts in memory. */ }
  histories.set(key, entries);
  return entries;
}

export function saveReceipt(key: string, entry: RaiseReceipt, original = entry.hash) {
  const entries = getReceipts(key).filter(item => item.hash !== original && item.hash !== entry.hash);
  entries.push(entry);
  histories.set(key, entries);
  try { sessionStorage.setItem(key, JSON.stringify(entries)); } catch { /* Memory only. */ }
  subscribers.forEach(notify => notify());
}

type RaiseClient = ReceiptClient<{ status: "success" | "reverted"; transactionHash: Hex }> & {
  getTransaction?: (args: { hash: Hex }) => Promise<SentCall>;
};

async function readIdentity(client: RaiseClient, hash: Hex, account: Address) {
  if (!client.getTransaction) return;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const tx = await client.getTransaction({ hash });
      if (tx.hash !== hash || tx.from.toLowerCase() !== account.toLowerCase()) return;
      return callIdentity(tx);
    } catch (error) {
      if (!(error instanceof TransactionNotFoundError) || attempt === 2) return;
      await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
}

export async function waitForRaiseTx(
  client: RaiseClient, launcher: Address, account: Address,
  action: RaiseAction, hash: Hex,
) {
  const key = receiptKey(launcher, account);
  let identity = getReceipts(key).find(item => item.hash === hash && item.action === action)?.identity;
  if (identity && (!Number.isSafeInteger(identity.nonce) || identity.nonce < 0 || !/^0x[\da-f]{64}$/i.test(identity.fingerprint))) {
    identity = undefined;
  }
  saveReceipt(key, { action, hash, status: "pending", identity });
  if (!identity) {
    identity = await readIdentity(client, hash, account);
    if (identity) saveReceipt(key, { action, hash, status: "pending", identity });
  }
  try {
    const receipt = await waitForSuccess(client, hash, identity && { ...identity, from: account });
    saveReceipt(key, { action, hash: receipt.transactionHash, status: "confirmed" }, hash);
    return receipt.transactionHash;
  } catch (error) {
    saveReceipt(key, error instanceof RevertedTransactionError
      ? { action, hash: error.hash, status: "reverted" }
      : { action, hash, status: "unverified", ...(identity && { identity }) }, hash);
    throw error;
  }
}
