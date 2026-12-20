import { VERIFIED_E2E_RUN1 } from "./contracts";

export const PAGES = [
  { label: "Home", path: "/" },
  { label: "Sandbox", path: "/sandbox" },
  { label: "Raise", path: "/raise", to: `/raise/${VERIFIED_E2E_RUN1.launcher}` },
  { label: "Create", path: "/create" },
  { label: "Wallet", path: "/wallet" },
  { label: "Visibility", path: "/visible" },
  { label: "Proof", path: "/proof" },
  { label: "Auditor", path: "/auditor" },
];
