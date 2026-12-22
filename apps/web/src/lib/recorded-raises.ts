import type { Address } from "viem";
import crowd from "../data/flap-crowd-runs.json" with { type: "json" };
import modules from "../data/openfour-run-13.json" with { type: "json" };
import { flapDemo } from "./flap-demo.ts";

export interface RecordedRaise {
  address: Address;
  name: string;
  symbol: string;
  version: string;
  outcome: "Launched" | "Refunded";
  state: number;
  minRaise: bigint;
  contributorCount: bigint;
  note: string;
}

/** Run 11: enough wallets, launched on Flap with the contracts new raises use. */
export const currentRaise: RecordedRaise = {
  address: crowd.run11.launcher as Address, name: "CipherRaise crowd", symbol: "EVCRD", version: crowd.version,
  outcome: "Launched", state: 4, minRaise: 2_000_000_000n, contributorCount: 5n, note: "Run 11 · Minimum crowd met",
};

/** Run 12: too few wallets, so every wallet could claim a refund and the total was never revealed. */
export const refundedRaise: RecordedRaise = {
  address: crowd.run12.launcher as Address, name: "CipherRaise crowd-miss", symbol: "EVMIS", version: crowd.version,
  outcome: "Refunded", state: 2, minRaise: 2_000_000_000n, contributorCount: 3n, note: "Run 12 · Refunded, total stayed sealed",
};

/** The raises the site points visitors to. An older version is named in its note. */
export const recordedRaises: RecordedRaise[] = [
  currentRaise,
  {
    address: modules.launcher as Address, name: "CipherRaise Sealed Modules", symbol: "CRSEAL", version: modules.version,
    outcome: "Launched", state: 4, minRaise: 1_000n, contributorCount: 3n, note: "Run 13 · OpenFour fork, our modules",
  },
  {
    address: flapDemo.launcher as Address, name: "CipherRaise Five", symbol: "CRFIVE", version: "v3.0.0",
    outcome: "Launched", state: 4, minRaise: 2_000_000_000n, contributorCount: 5n, note: "Run 10 · Five dividend checks, on v3.0.0",
  },
  refundedRaise,
];

/** What Run 11 published and Run 12 did not. Stored with 6 decimals. */
export const crowdRevealedTotal = Number(crowd.run11.revealedTotal) / 1_000_000;
