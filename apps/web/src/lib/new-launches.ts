import { getContractAddress, type Address, type PublicClient } from "viem";
import {
  CQUOTE_ABI, DEPLOYMENTS, LAUNCHER_ABI, LAUNCHER_FACTORY_ADDRESS, PORTAL_ABI, PORTAL_ADDRESS, VAULT_ABI, VAULT_FACTORY_ADDRESS,
} from "./contracts.ts";
import { guestContractOf } from "./guest-raise.ts";
import { LIST_FACTORY_ADDRESS } from "./member-list.ts";
import { PRICE_FACTORY_ADDRESS } from "./price-limit.ts";
import { recordedRaises } from "./recorded-raises.ts";

export interface RaiseListItem {
  address: Address;
  name: string;
  symbol: string;
  /** Missing until the chain answers. Finished raises carry their recorded values. */
  state?: number;
  minRaise: bigint;
  contributorCount?: bigint;
  note: string;
  flapToken?: Address;
  fork?: { token: Address; pool: Address };
}

export type LaunchReader = Pick<PublicClient, "readContract" | "getTransactionCount">;

const DEPLOYER = DEPLOYMENTS.cipherraise.shareTokenDeployer as Address;
/** How many of the deployer's newest contracts to look at. Some are vesting wallets or belong to the OpenFour fork. */
const LOOK_BACK = 24;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const isRecorded = (address: string) => recordedRaises.some((raise) => same(raise.address, address));
const clip = (text: string, limit: number) => text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
const closed = (deadline: bigint) => `${new Date(Number(deadline) * 1000).toLocaleString("en-GB", {
  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC",
})} UTC`;

/**
 * The newest raises that launched on Flap and that the site does not already record, newest first.
 *
 * Every launch creates its share token through one deployer, whose creation counter gives the addresses in order. That
 * needs no log search, which public nodes limit to about an hour of blocks. Anyone can call the deployer, so a launch
 * counts only when Flap's Portal records both its vault and its raise as made by our factories.
 */
export async function findNewLaunches(client: LaunchReader, limit: number): Promise<RaiseListItem[]> {
  const next = await client.getTransactionCount({ address: DEPLOYER });
  const nonces = Array.from({ length: Math.min(LOOK_BACK, Math.max(0, next - 1)) }, (_, i) => next - 1 - i);
  const raises = (await Promise.all(nonces.map((nonce) => raiseOf(client, nonce).catch(() => undefined))))
    .filter((raise) => raise !== undefined).filter(({ address }) => !isRecorded(address)).slice(0, limit);
  return Promise.all(raises.map(async ({ address, flapToken }) => {
    const read = { address, abi: LAUNCHER_ABI } as const;
    const [name, symbol, minRaise, contributorCount, deadline, creator] = await Promise.all([
      client.readContract({ ...read, functionName: "name" }),
      client.readContract({ ...read, functionName: "symbol" }),
      client.readContract({ ...read, functionName: "minRaise" }),
      client.readContract({ ...read, functionName: "contributorCount" }),
      client.readContract({ ...read, functionName: "saleDeadline" }),
      client.readContract({ ...read, functionName: "creator" }),
    ]);
    return {
      address, flapToken, minRaise, contributorCount, state: 4,
      // Anyone can create a raise, so its creator picks these words.
      name: clip(name, 40), symbol: clip(symbol, 12),
      note: `${guestContractOf(creator) ? "At least two wallets are ours · " : ""}Closed ${closed(deadline)}`,
    };
  }));
}

async function raiseOf(client: LaunchReader, nonce: number): Promise<{ address: Address; flapToken: Address } | undefined> {
  const share = getContractAddress({ from: DEPLOYER, nonce: BigInt(nonce) });
  const flapToken = await client.readContract({ address: share, abi: CQUOTE_ABI, functionName: "underlying" });
  const portal = { address: PORTAL_ADDRESS, abi: PORTAL_ABI } as const;
  const [vault, vaultFactory] = await client.readContract({ ...portal, functionName: "getLaunchVault", args: [flapToken] });
  if (!same(vaultFactory, VAULT_FACTORY_ADDRESS)) return;
  const address = await client.readContract({ address: vault, abi: VAULT_ABI, functionName: "launcher" });
  const [record, itsShare] = await Promise.all([
    client.readContract({ ...portal, functionName: "getLauncher", args: [address] }),
    client.readContract({ address, abi: LAUNCHER_ABI, functionName: "shareToken" }),
  ]);
  const ours = [LAUNCHER_FACTORY_ADDRESS, PRICE_FACTORY_ADDRESS, LIST_FACTORY_ADDRESS].some((factory) => factory && same(record.launcherFactory, factory));
  return ours && same(itsShare, share) ? { address, flapToken } : undefined;
}

/** The open raise, then new launches, then the recorded raises, each listed once. */
export function listRaises(open: RaiseListItem, launches: RaiseListItem[]): RaiseListItem[] {
  const fresh = launches.filter(({ address }) => !isRecorded(address));
  return [open, ...fresh, ...recordedRaises];
}
