import { currentRaise } from "./recorded-raises";

export const PAGES = [
  { label: "Home", path: "/" },
  { label: "Sandbox", path: "/sandbox" },
  { label: "Proof", path: "/proof" },
  { label: "Judges", path: "/judges" },
  { label: "OpenFour", path: "/openfour-preview" },
  { label: "Raise", path: "/raise", to: `/raise/${currentRaise.address}` },
  { label: "Create", path: "/create" },
  { label: "Wallet", path: "/wallet" },
  { label: "Visibility", path: "/visible" },
  { label: "Auditor", path: "/auditor" },
];
