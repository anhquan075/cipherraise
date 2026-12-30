import { zeroHash, type Address, type Hex, type PublicClient, type WalletClient } from "viem";
import { bscTestnet } from "viem/chains";
import { LAUNCHER_ABI, PRICE_LAUNCHER_ABI, VAULT_ABI } from "./contracts.ts";
import { OPENFOUR_LAUNCHER_ABI } from "./openfour.ts";
import { GUEST_RAISE_ABI } from "./guest-raise.ts";
import { waitForRaiseTx, type RaiseAction } from "./raise-receipts.ts";

/** What is left for a wallet after the sale: its refund, or its claim, the returned quote, a test trade and a dividend. */
export type FinishStep = "refund" | "claim" | "leftover" | "trade" | "dividend";

export interface FinishState {
  state: number;
  contributed: boolean;
  refunded: boolean;
  claimed: boolean;
  /** OpenFour returned some of the money and this wallet has not taken its part. */
  leftover: boolean;
  /** A guest raise whose helper contract can still make its one trade. */
  canTrade: boolean;
  /** The tax vault holds revenue and this wallet never claimed any. */
  dividend: boolean;
}

/**
 * The next thing to do for this wallet, or null when there is nothing. A wallet below the final price goes through the same
 * steps as a buyer: skipping one would show the chain who lost.
 */
export function nextFinishStep(s: FinishState): FinishStep | null {
  if (!s.contributed) return null;
  if (s.state === 2) return s.refunded ? null : "refund";
  if (s.state !== 4) return null;
  if (!s.claimed) return "claim";
  if (s.leftover) return "leftover";
  if (s.canTrade) return "trade";
  return s.dividend ? "dividend" : null;
}

export interface FinishRaise {
  address: Address;
  state: number;
  taxVault: Address;
  priced: boolean;
  launcherKind: "flap" | "openfour";
  /** The contract that made this guest raise, when it can trade the token once. */
  trader?: Address;
}

const noVault = (vault: Address) => /^0x0+$/.test(vault);

export async function readFinish(client: PublicClient, raise: FinishRaise, account: Address): Promise<FinishState> {
  const launcher = { address: raise.address, abi: LAUNCHER_ABI, args: [account] } as const;
  const launched = raise.state === 4;
  const vault = launched && raise.launcherKind === "flap" && !noVault(raise.taxVault);
  const [contributed, claimed, refunded, leftover, canTrade, dividend] = await Promise.all([
    raise.priced
      ? client.readContract({ address: raise.address, abi: PRICE_LAUNCHER_ABI, functionName: "hasContributed", args: [account] })
      : client.readContract({ ...launcher, functionName: "contributions" }).then((handle) => handle !== zeroHash),
    launched ? client.readContract({ ...launcher, functionName: "claimed" }) : false,
    raise.state === 2 ? client.readContract({ ...launcher, functionName: "refunded" }) : false,
    launched && raise.launcherKind === "openfour" ? Promise.all([
      client.readContract({ address: raise.address, abi: OPENFOUR_LAUNCHER_ABI, functionName: "leftoverUnits" }),
      client.readContract({ address: raise.address, abi: OPENFOUR_LAUNCHER_ABI, functionName: "leftoverClaimed", args: [account] }),
    ]).then(([units, taken]) => units > 0n && !taken, () => false) : false,
    launched && raise.trader
      ? client.readContract({ address: raise.trader, abi: GUEST_RAISE_ABI, functionName: "traded", args: [raise.address] }).then((done) => !done)
      : false,
    vault ? Promise.all([
      client.readContract({ address: raise.taxVault, abi: VAULT_ABI, functionName: "accRevenuePerUnit" }),
      client.readContract({ address: raise.taxVault, abi: VAULT_ABI, functionName: "claimedTax", args: [account] }),
      raise.trader ? client.readContract({ address: raise.trader, abi: GUEST_RAISE_ABI, functionName: "traded", args: [raise.address] }) : false,
    // Its own claim brings in the tax of a trade that nobody has moved into the vault yet.
    ]).then(([revenue, taken, traded]) => (revenue > 0n || traded) && taken === zeroHash) : false,
  ]);
  return { state: raise.state, contributed, claimed, refunded, leftover, canTrade, dividend };
}

/** What each step sends. The gas limits are the ones the buttons on the page use. */
export function finishRequest(step: FinishStep, raise: FinishRaise, account: Address) {
  switch (step) {
    case "refund": return { action: "refund", request: { address: raise.address, abi: LAUNCHER_ABI, functionName: "refund", gas: 2_500_000n } } as const;
    case "claim": return { action: "share", request: { address: raise.address, abi: LAUNCHER_ABI, functionName: "claim", gas: 3_000_000n } } as const;
    case "leftover": return { action: "leftover", request: { address: raise.address, abi: OPENFOUR_LAUNCHER_ABI, functionName: "claimLeftoverTo", args: [account], gas: 3_000_000n } } as const;
    case "trade": return { action: "trade", request: { address: raise.trader!, abi: GUEST_RAISE_ABI, functionName: "trade", args: [raise.address], gas: 1_500_000n } } as const;
    case "dividend": return { action: "dividend", request: { address: raise.taxVault, abi: VAULT_ABI, functionName: "claim", gas: 3_500_000n } } as const;
  }
}

export async function runFinishStep({ client, wallet, account }: { client: PublicClient; wallet: WalletClient; account: Address }, step: FinishStep, raise: FinishRaise): Promise<Hex> {
  const { action, request } = finishRequest(step, raise, account);
  const call = { ...request, account, chain: bscTestnet };
  await client.simulateContract(call as never);
  const hash = await wallet.writeContract({ ...call, account: wallet.account ?? account } as never);
  return waitForRaiseTx(client, raise.address, account, action satisfies RaiseAction, hash);
}
