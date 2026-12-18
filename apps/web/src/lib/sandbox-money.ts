import { VERIFIED_E2E_RUN1 } from "./contracts";

/** Who can read a value: one contributor, everyone, or nobody (only the contract can use it). */
export type Reader = "alice" | "bob" | "nobody" | "everyone";

/** Whose eyes the demo shows the money through. */
export type View = "observer" | "alice" | "bob";

export const VIEWS: { key: View; label: string }[] = [
  { key: "observer", label: "Observer" },
  { key: "alice", label: "Alice" },
  { key: "bob", label: "Bob" },
];

/** A value that sits in a contract or travels between two of them. */
export interface Chip {
  id: string;
  label: string;
  amount: string;
  unit: string;
  reader: Reader;
  /** A call with no money in it, such as `close()`. Always shown as plain text. */
  call?: true;
}

export type Reading = "public" | "yours" | "hidden";

/** What `view` is able to see of `chip`. */
export function reading(chip: Chip, view: View): Reading {
  if (chip.call || chip.reader === "everyone") return "public";
  return chip.reader === view ? "yours" : "hidden";
}

/** The amounts, taken from the verified run: its transactions are named for Alice's 1,250 and Bob's 750. */
const ALICE_IN = 1250;
const BOB_IN = 750;
const fmt = (n: number) => n.toLocaleString("en-US");

/** The total the launcher revealed, from the verified run record. */
const TOTAL = Number(VERIFIED_E2E_RUN1.revealedTotal) / 1_000_000;
/** Tax revenue the vault synced, cut (not rounded) to cents so it never overstates. */
const REVENUE = Math.floor(Number(VERIFIED_E2E_RUN1.vaultTotalRevenueSynced) / 10_000) / 100;
const pct = (n: number) => `${((n / TOTAL) * 100).toFixed(1)}%`;

export const CHIPS = {
  aliceIn: { id: "alice-in", label: "Alice", amount: fmt(ALICE_IN), unit: "cUSD", reader: "alice" },
  bobIn: { id: "bob-in", label: "Bob", amount: fmt(BOB_IN), unit: "cUSD", reader: "bob" },
  pot: { id: "pot", label: "Pot", amount: fmt(ALICE_IN + BOB_IN), unit: "cUSD", reader: "nobody" },
  total: { id: "total", label: "Total", amount: fmt(TOTAL), unit: "cUSD", reader: "everyone" },
  pooled: { id: "pooled", label: "Pooled", amount: fmt(TOTAL), unit: "cUSD", reader: "everyone" },
  funds: { id: "funds", label: "Launch funds", amount: fmt(TOTAL), unit: "cUSD", reader: "everyone" },
  tokens: { id: "tokens", label: "Tokens", amount: "500M", unit: "", reader: "everyone" },
  reserved: { id: "reserved", label: "Reserved", amount: "500M", unit: "tokens", reader: "everyone" },
  bobShare: { id: "bob-share", label: "Bob share", amount: pct(BOB_IN), unit: "", reader: "bob" },
  revenue: { id: "revenue", label: "Revenue", amount: REVENUE.toFixed(2), unit: "cUSD", reader: "everyone" },
  aliceCut: { id: "alice-cut", label: "Dividend", amount: pct(ALICE_IN), unit: "of revenue", reader: "alice" },
} satisfies Record<string, Chip>;

/** A call that carries no money, drawn as a plain label on the arrow. */
export function callToken(label: string): Chip {
  return { id: `call-${label}`, label, amount: "", unit: "", reader: "everyone", call: true };
}

/** The text a chip shows: its amount when `view` can read it, otherwise dots. */
export function chipValue(chip: Chip, view: View): { text: string; hidden: boolean } {
  if (chip.call) return { text: "", hidden: false };
  if (reading(chip, view) === "hidden") return { text: "••••", hidden: true };
  return { text: `${chip.amount} ${chip.unit}`.trim(), hidden: false };
}
