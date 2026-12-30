import { concat, parseAbi, parseEther, zeroHash, type Address, type Hex, type PublicClient, type WalletClient } from "viem";
import { bscTestnet } from "viem/chains";
import { CREATE2_FACTORY, guestContracts } from "./guest-raise.ts";
import { waitForSuccess } from "./wait-for-success.ts";

/** Enough for twenty guest raises at Flap's fee of 0.005. */
export const GUEST_FUNDS = parseEther("0.1");
/** Deploying took 3.9M gas in the tests, and the two smaller transactions very little. */
export const SETUP_GAS = parseEther("0.0008");
const DEPLOY_GAS = 5_000_000n;

const OWNED = parseAbi(["function owner() view returns (address)", "function withdraw(address to)"]);

export interface GuestSetup {
  deployed: boolean;
  /** What the new contract holds, and what the older one still does. */
  funds: bigint;
  oldFunds: bigint;
  /** The one account that may move the older contract's test BNB. */
  oldOwner: Address;
}

export async function readGuestSetup(client: Pick<PublicClient, "getCode" | "getBalance" | "readContract">): Promise<GuestSetup> {
  const [next, old] = guestContracts as [typeof guestContracts[0], typeof guestContracts[0]];
  const [code, funds, oldFunds, oldOwner] = await Promise.all([
    client.getCode({ address: next.address }), client.getBalance({ address: next.address }), client.getBalance({ address: old.address }),
    client.readContract({ address: old.address, abi: OWNED, functionName: "owner" }),
  ]);
  return { deployed: !!code && code !== "0x", funds, oldFunds, oldOwner };
}

export type SetupStep = "deploy" | "withdraw" | "fund";

/** What is left before the guest page can use the new contract. Any wallet can do it. Only the older contract's owner can move its money. */
export function setupSteps(setup: GuestSetup, account: Address): SetupStep[] {
  const owner = setup.oldOwner.toLowerCase() === account.toLowerCase();
  return [
    ...(setup.deployed ? [] : ["deploy"] as const),
    ...(setup.funds >= GUEST_FUNDS ? [] : [...(owner && setup.oldFunds > 0n ? ["withdraw"] as const : []), "fund"] as const),
  ];
}

/** What the wallet must hold before it starts. Money it takes back on the way counts. */
export function setupCost(setup: GuestSetup, account: Address): bigint {
  const steps = setupSteps(setup, account);
  if (steps.length === 0) return 0n;
  const missing = steps.includes("fund") ? GUEST_FUNDS - setup.funds : 0n;
  const back = steps.includes("withdraw") ? setup.oldFunds : 0n;
  return SETUP_GAS + (missing > back ? missing - back : 0n);
}

/** Runs the steps in order. The wallet confirms each. */
export async function setUpGuest(
  { client, wallet, account, initCode }: { client: PublicClient; wallet: WalletClient; account: Address; initCode: Hex },
  setup: GuestSetup,
  onStep: (step: SetupStep, hash?: Hex) => void,
) {
  const [next, old] = guestContracts;
  const from = { account: wallet.account ?? account, chain: bscTestnet } as const;
  const send: Record<SetupStep, () => Promise<Hex>> = {
    // The factory takes a salt followed by the code.
    deploy: () => wallet.sendTransaction({ ...from, to: CREATE2_FACTORY, data: concat([zeroHash, initCode]), gas: DEPLOY_GAS }),
    withdraw: () => wallet.writeContract({ ...from, address: old!.address, abi: OWNED, functionName: "withdraw", args: [account], gas: 100_000n }),
    fund: () => wallet.sendTransaction({ ...from, to: next.address, value: GUEST_FUNDS - setup.funds, gas: 50_000n }),
  };
  for (const step of setupSteps(setup, account)) {
    onStep(step);
    const hash = await send[step]();
    await waitForSuccess(client, hash);
    if (step === "deploy" && !(await readGuestSetup(client)).deployed) throw new Error("The contract is not at its address yet. Try again shortly");
    onStep(step, hash);
  }
}
