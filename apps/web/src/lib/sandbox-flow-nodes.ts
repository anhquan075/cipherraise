import { CircleDollarSign, Coins, DoorOpen, KeyRound, LockKeyhole, Rocket, Users, Vault, Wallet, type LucideIcon } from "lucide-react";
import { CUSD_ADDRESS, PORTAL_ADDRESS, VERIFIED_E2E_RUN1 } from "./contracts";

export type NodeKey = "alice" | "bob" | "anyone" | "cusd" | "launcher" | "kms" | "portal" | "pool" | "ctoken" | "vault";

/** What sort of thing a box is, so each sort is drawn differently: a person, a token, a Flap contract, an off-chain service, the hub. */
export type NodeKind = "wallet" | "public" | "token" | "flap" | "offchain" | "hub";

export interface FlowNode {
  key: NodeKey;
  kind: NodeKind;
  /** Drawn at the top of the box so each contract is recognisable at a glance. */
  icon: LucideIcon;
  name: string;
  /** Two or three words, shown while the box holds nothing. */
  role: string;
  /** One or two sentences for the inspector. */
  about: string;
  address?: string;
  /** A second address worth showing, such as the token that lives beside its pool. */
  extra?: { label: string; address: string };
  /** Contracts that do not exist at the start are drawn as ghosts until this call has run. */
  createdAt?: { step: number; call: number };
  offChain?: boolean;
}

export const FLOW_NODES: Record<NodeKey, FlowNode> = {
  alice: {
    key: "alice",
    kind: "wallet",
    icon: Wallet,
    name: "Alice",
    role: "Contributor",
    about: "A contributor. Her wallet address is public. The amount she sends and the share she holds are not.",
  },
  bob: {
    key: "bob",
    kind: "wallet",
    icon: Wallet,
    name: "Bob",
    role: "Contributor",
    about: "A contributor. His wallet address is public. The amount he sends and the share he holds are not.",
  },
  anyone: {
    key: "anyone",
    kind: "public",
    icon: Users,
    name: "Anyone",
    role: "Any wallet",
    about: "Closing, finalizing, launching and syncing can be called by any wallet. A relayer can also submit a signed claim.",
  },
  cusd: {
    key: "cusd",
    kind: "token",
    icon: CircleDollarSign,
    name: "cUSD",
    role: "Encrypted dollars",
    about: "A confidential token. Balances and transfers are encrypted, so the amount of a transfer is never visible.",
    address: CUSD_ADDRESS,
  },
  launcher: {
    key: "launcher",
    kind: "hub",
    icon: Rocket,
    name: "Launcher",
    role: "Runs the raise",
    about:
      "Collects contributions, closes the raise, launches the token on Flap and pays out each person's share. Its state only moves forward.",
    address: VERIFIED_E2E_RUN1.launcher,
  },
  kms: {
    key: "kms",
    kind: "offchain",
    icon: KeyRound,
    name: "Zama keys",
    role: "Off chain",
    about:
      "Zama's key service runs off chain. It decrypts one value when the launcher asks for it: the pool total. It returns a proof, and the launcher checks that proof on chain.",
    offChain: true,
  },
  portal: {
    key: "portal",
    kind: "flap",
    icon: DoorOpen,
    name: "Flap Portal",
    role: "Flap launcher",
    about: "Flap's launch contract. It creates the token, its trading pool and the tax vault.",
    address: PORTAL_ADDRESS,
  },
  pool: {
    key: "pool",
    kind: "flap",
    icon: Coins,
    name: "Token pool",
    role: "Where people trade",
    about: "The launched token, whose address ends in 7777, and its Pancake V2 trading pool. Both are public.",
    address: VERIFIED_E2E_RUN1.launchedPool,
    extra: { label: "Token", address: VERIFIED_E2E_RUN1.launchedToken },
    createdAt: { step: 2, call: 1 },
  },
  ctoken: {
    key: "ctoken",
    kind: "token",
    icon: LockKeyhole,
    name: "cTOKEN",
    role: "Encrypted shares",
    about: "The encrypted version of the token. Each contributor's share sits here as an encrypted balance.",
    address: VERIFIED_E2E_RUN1.shareToken,
    createdAt: { step: 2, call: 3 },
  },
  vault: {
    key: "vault",
    kind: "flap",
    icon: Vault,
    name: "Tax vault",
    role: "Pays dividends",
    about: "Collects the token's trading tax and pays each contributor an encrypted dividend.",
    address: VERIFIED_E2E_RUN1.taxVault,
    createdAt: { step: 2, call: 1 },
  },
};

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  w: number;
  h: number;
}

export interface FlowLayout {
  width: number;
  height: number;
  /** Size of a box, unless `sizes` names its own. */
  node: Size;
  sizes: Partial<Record<NodeKey, Size>>;
  pos: Record<NodeKey, Point>;
}

export function sizeOf(layout: FlowLayout, key: NodeKey): Size {
  return layout.sizes[key] ?? layout.node;
}

/**
 * The launcher is the hub, a tall card on the right; the three people (Anyone, Alice, Bob) stand in the left column and the contracts sit in two columns beside them, the people and
 * the off-chain service shorter than the contracts. Connectors are routed at right angles through the gaps by
 * `orthogonal-router`. The arrangement came from routing every connector for many arrangements and keeping one with no
 * crossings and few turns. Box edges sit on multiples of 10 so the connectors line up with them. Phones do not use
 * this board: they show the current call as two cards.
 */
export const WIDE_LAYOUT: FlowLayout = {
  width: 1030,
  height: 620,
  node: { w: 150, h: 110 },
  sizes: {
    launcher: { w: 200, h: 600 },
    alice: { w: 130, h: 120 },
    bob: { w: 130, h: 120 },
    anyone: { w: 130, h: 80 },
    cusd: { w: 150, h: 140 },
    ctoken: { w: 150, h: 170 },
    pool: { w: 150, h: 120 },
    portal: { w: 150, h: 120 },
    vault: { w: 150, h: 130 },
  },
  pos: {
    anyone: { x: 75, y: 80 },
    alice: { x: 75, y: 305 },
    bob: { x: 75, y: 535 },
    pool: { x: 355, y: 80 },
    vault: { x: 355, y: 305 },
    cusd: { x: 355, y: 535 },
    portal: { x: 625, y: 80 },
    ctoken: { x: 625, y: 305 },
    kms: { x: 625, y: 535 },
    launcher: { x: 920, y: 310 },
  },
};

export function nodeExists(node: FlowNode, stepIdx: number, callIdx: number): boolean {
  if (!node.createdAt) return true;
  const { step, call } = node.createdAt;
  return stepIdx > step || (stepIdx === step && callIdx >= call);
}
