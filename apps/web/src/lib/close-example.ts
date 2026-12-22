/** Example raises for the sandbox: a minimum of 2,000, a cap of 3,000 and a minimum crowd of three. */
const terms = { min: 2_000, cap: 3_000, crowd: 3 };

export const CLOSE_CASES = [
  { key: "met", label: "Both met", total: 2_400, wallets: 4 },
  { key: "money", label: "Too little money", total: 900, wallets: 5 },
  { key: "crowd", label: "Too few wallets", total: 2_600, wallets: 2 },
  { key: "over", label: "Above the cap", total: 4_000, wallets: 6 },
] as const;

export type CloseCase = (typeof CLOSE_CASES)[number]["key"];

/** What the close makes public, as `ConfidentialCrowdLauncher.close` and `finalize` do it. */
export function closeExample(key: CloseCase) {
  const { total, wallets } = CLOSE_CASES.find((c) => c.key === key)!;
  const met = total >= terms.min && wallets >= terms.crowd;
  const opened = met ? total : 0;
  const pool = Math.min(opened, terms.cap);
  return { met, opened, pool, back: opened - pool };
}
