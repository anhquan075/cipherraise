import { zeroHash, type Address, type Hex, type PublicClient, type WalletClient } from "viem";
import { bscTestnet } from "viem/chains";
import { CQUOTE_ABI, ERC20_ABI, LAUNCHER_ABI, PRICE_LAUNCHER_ABI, WBNB_ABI } from "./contracts.ts";
import { waitForRaiseTx, type RaiseAction } from "./raise-receipts.ts";
import type * as Zama from "./zama";

/** What a visitor watches while one press of the button runs: the public part, then the two encrypted ones. */
export type FlowPart = "funds" | "limit" | "amount";
/** An encrypted value and the proof that this wallet made it. */
export type Sealed = { encryptedValue: Hex; inputProof: Hex };

export interface FlowContext {
  client: PublicClient;
  wallet: WalletClient;
  account: Address;
  /** Loaded with the Zama SDK in the browser. Tests pass their own. */
  zama: Pick<typeof Zama, "encryptUint64Value" | "encryptPriceLevel" | "decryptUserHandle">;
  onStatus: (text: string) => void;
}

export interface FlowRaise {
  address: Address;
  cQuote: Address;
  underlyingToken: Address;
  walletCap: bigint;
  saleDeadline: bigint;
  priced: boolean;
  quoteSymbol: string;
}

/** Quote tokens have 18 decimals, the encrypted ones 6. */
const RATE = 1_000_000_000_000n;
/** What one press of the old mint button gave: two thousand test USD. */
const MINT = 2_000n * 10n ** 18n;

/** Sends one transaction and records it, so that a reload knows about it. */
async function send({ client, wallet, account }: FlowContext, raise: Address, action: RaiseAction, request: object) {
  const hash = await wallet.writeContract({ ...request, account: wallet.account ?? account, chain: bscTestnet } as never);
  return waitForRaiseTx(client, raise, account, action, hash);
}

/** Stops before a wallet opens for a raise that no longer takes money. */
export async function checkOpen({ client }: Pick<FlowContext, "client">, raise: Pick<FlowRaise, "address" | "saleDeadline">) {
  const [state, block] = await Promise.all([
    client.readContract({ address: raise.address, abi: LAUNCHER_ABI, functionName: "state" }),
    client.getBlock({ blockTag: "latest" }),
  ]);
  if (Number(state) !== 0 || block.timestamp >= raise.saleDeadline) throw new Error("Contributions have closed.");
}

/** What the chain already holds for this wallet on a raise with hidden limits. */
export async function readBid(client: PublicClient, raise: Address, account: Address) {
  const read = { address: raise, abi: PRICE_LAUNCHER_ABI, args: [account] } as const;
  const [sent, handle] = await Promise.all([
    client.readContract({ ...read, functionName: "hasContributed" }),
    client.readContract({ ...read, functionName: "maxLevel" }),
  ]);
  return { sent, limited: handle !== zeroHash };
}

/** Encrypts a highest price for one raise. It works before the raise exists, because the proof names only its address. */
export const sealLimit = ({ client, wallet, account, zama, onStatus }: FlowContext, raise: Address, level: number): Promise<Sealed> =>
  zama.encryptPriceLevel({ publicClient: client, walletClient: wallet, userAddress: account, contractAddress: raise, level, onProgress: onStatus });

export const sealAmount = ({ client, wallet, account, zama, onStatus }: FlowContext, cQuote: Address, units: bigint): Promise<Sealed> =>
  zama.encryptUint64Value({ publicClient: client, walletClient: wallet, userAddress: account, contractAddress: cQuote, valueUnits6: units, onProgress: onStatus });

export const sendLimit = (ctx: FlowContext, raise: Address, limit: Sealed) => send(ctx, raise, "max-price", {
  address: raise, abi: PRICE_LAUNCHER_ABI, functionName: "setMaxPrice", args: [limit.encryptedValue, limit.inputProof], gas: 700_000n,
});

export const sendAmount = (ctx: FlowContext, raise: Pick<FlowRaise, "address" | "cQuote" | "priced">, amount: Sealed) => send(ctx, raise.address, "contribute", {
  address: raise.cQuote, abi: CQUOTE_ABI, functionName: "confidentialTransferAndCall",
  args: [raise.address, amount.encryptedValue, amount.inputProof, "0x"],
  // Adding a wallet to eight price levels took 2.5 million gas in the tests.
  gas: raise.priced ? 4_000_000n : 3_500_000n,
});

/** What this wallet holds wrapped. Reading it takes a free signature, unless it never held any. */
async function wrappedBalance({ client, wallet, account, zama, onStatus }: FlowContext, cQuote: Address) {
  const handle = await client.readContract({ address: cQuote, abi: CQUOTE_ABI, functionName: "confidentialBalanceOf", args: [account] });
  if (handle === zeroHash) return 0n;
  onStatus("Reading your encrypted balance. It costs no gas.");
  return zama.decryptUserHandle({ publicClient: client, walletClient: wallet, handle, contractAddress: cQuote });
}

/** Gets the public tokens a wrap needs, and wraps them. Skips whatever the wallet already has. */
async function wrapQuote(ctx: FlowContext, raise: FlowRaise, funding: "mint" | "deposit", units: bigint) {
  const { client, account, onStatus } = ctx;
  const wanted = units * RATE;
  const token = { address: raise.underlyingToken, abi: ERC20_ABI } as const;
  const [balance, allowance] = await Promise.all([
    client.readContract({ ...token, functionName: "balanceOf", args: [account] }),
    client.readContract({ ...token, functionName: "allowance", args: [account, raise.cQuote] }),
  ]);
  const short = wanted - balance;
  if (short > 0n) {
    if (funding === "mint") {
      onStatus("Getting test USD...");
      await send(ctx, raise.address, "mint", { ...token, functionName: "mint", args: [account, short > MINT ? short : MINT], gas: 200_000n });
    } else {
      onStatus("Depositing BNB...");
      await send(ctx, raise.address, "deposit", { address: raise.underlyingToken, abi: WBNB_ABI, functionName: "deposit", value: short, gas: 120_000n });
    }
  }
  if (allowance < wanted) {
    onStatus("Letting the wrapper take them...");
    await send(ctx, raise.address, "approve", { ...token, functionName: "approve", args: [raise.cQuote, wanted], gas: 120_000n });
  }
  onStatus("Wrapping. This amount is public...");
  await send(ctx, raise.address, "wrap", { address: raise.cQuote, abi: CQUOTE_ABI, functionName: "wrap", args: [account, wanted], gas: 1_500_000n });
}

/**
 * Everything between pressing the button and an encrypted contribution: public tokens, the wrap, the highest price and the
 * amount. Each part is skipped when the chain shows it is done, so pressing the button again picks up where it stopped.
 * Before the amount goes out it checks what would waste the wallet's only try on a raise with hidden limits.
 */
export async function contribute(ctx: FlowContext, raise: FlowRaise, { amount, wrap, level, funding, onPart }: {
  amount: bigint;
  /** What to wrap when the wallet holds less than `amount`. Everyone can see it. */
  wrap: bigint;
  /** The highest price to save, or null to keep the saved one. */
  level: number | null;
  funding: "mint" | "deposit";
  onPart: (part: FlowPart, done: boolean) => void;
}): Promise<Hex> {
  const { client, account, onStatus } = ctx;
  const show = (units: bigint) => `${(Number(units) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 6 })} ${raise.quoteSymbol}`;
  onStatus("Checking the raise...");
  const [bid] = await Promise.all([raise.priced ? readBid(client, raise.address, account) : null, checkOpen(ctx, raise)]);
  if (raise.priced && amount > raise.walletCap) throw new Error(`Over the wallet limit of ${show(raise.walletCap)}. Lower the amount.`);
  if (bid?.sent) throw new Error("This wallet already contributed.");
  if (bid && !bid.limited && level === null) throw new Error("Pick the highest price you would pay.");

  onPart("funds", false);
  const held = await wrappedBalance(ctx, raise.cQuote);
  if (held + wrap < amount) throw new Error(`Wrap at least ${show(amount - held)}, or lower the amount. Nothing was sent.`);
  if (held < amount) await wrapQuote(ctx, raise, funding, wrap);
  onPart("funds", true);

  if (raise.priced && level !== null) {
    onPart("limit", false);
    const limit = await sealLimit(ctx, raise.address, level);
    await checkOpen(ctx, raise);
    onStatus("Saving your encrypted highest price...");
    await sendLimit(ctx, raise.address, limit);
  }
  onPart("limit", true);

  onPart("amount", false);
  const sealed = await sealAmount(ctx, raise.cQuote, amount);
  await checkOpen(ctx, raise);
  onStatus("Sending your encrypted amount...");
  const hash = await sendAmount(ctx, raise, sealed);
  onPart("amount", true);
  return hash;
}
