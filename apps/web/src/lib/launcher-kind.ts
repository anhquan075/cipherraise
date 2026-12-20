/**
 * Which launcher a raise page is talking to, decided from the version text the contract reports. Kept free of imports so
 * a plain test can load it. The Flap launcher reports "v3.0.0"; the OpenFour variant reports "openfour-v1.1.0".
 */
export type LauncherKind = "flap" | "openfour";

export function launcherKindFromVersion(version: string): LauncherKind {
  return version.trim().toLowerCase().startsWith("openfour-") ? "openfour" : "flap";
}

/** "openfour-v1.1.0" gives 1, "v3.0.0" gives 3, anything else 0. */
export function launcherMajor(version: string): number {
  const match = /^(?:openfour-)?v(\d+)\./i.exec(version.trim());
  return match ? Number(match[1]) : 0;
}

/** A createArgs or signature value pasted by the user: 0x plus whole bytes of hex, nothing else. */
export function isHexBytes(value: string): boolean {
  const v = value.trim();
  return /^0x(?:[0-9a-fA-F]{2})+$/.test(v);
}
