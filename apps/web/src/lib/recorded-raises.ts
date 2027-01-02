import type { Address } from "viem";
import large from "../data/flap-run-14.json" with { type: "json" };
import supply from "../data/openfour-run-25.json" with { type: "json" };
import { currentRuns, hiddenLimits, privateList, type CurrentRun } from "./current-runs.ts";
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
  /** The launched token, for raises on Flap. */
  flapToken?: Address;
  /** The launched token and its PancakeSwap pool, for raises on our OpenFour fork. */
  fork?: { token: Address; pool: Address };
}

const recorded = (run: CurrentRun, note: string, flapToken?: Address): RecordedRaise => ({
  address: run.launcher as Address, name: run.name, symbol: run.symbol, version: run.version, outcome: run.outcome,
  state: run.state, minRaise: BigInt(run.minRaise), contributorCount: BigInt(run.wallets.length), note: `Run ${run.number} · ${note}`, flapToken,
});

/** Run 19: five wallets against a minimum of three, on the contracts new raises use. */
export const currentRaise = recorded(currentRuns.run19, "Both minimums met", "0xF48e836B9F41998fE0e45836f96F23E435947777");

/** Run 17: too little money, and no minimum crowd. Everyone was refunded and the total never opened. */
export const refundedRaise = recorded(currentRuns.run17, "Minimum missed, total stayed sealed");

/** Run 16: more came in than the hard cap, so every contributor got part of theirs back. */
export const oversubscribedRaise = recorded(currentRuns.run16, "Above its hard cap, the rest returned", "0x65d223bc2f24D2454cfbA4BB50fCb173121d7777");

/** Run 27: five wallets with hidden price limits, on the prototype factory. One was priced out and got its money back. */
export const hiddenLimitsRaise = recorded(hiddenLimits, "Hidden price limits, one of five priced out · price-v0.1.0", hiddenLimits.token as Address);

/** Run 29: a private list of eight, and five members who joined it. */
export const privateListRaise = recorded(privateList, "Private list, five of eight members joined", privateList.token as Address);

/** Run 14: fifty scripted wallets. */
export const largeRaise: RecordedRaise = {
  address: large.launcher as Address, name: `CipherRaise ${large.wallets} test wallets`, symbol: "EVBIG", version: large.version,
  outcome: "Launched", state: 4, minRaise: 6_000_000_000n, contributorCount: BigInt(large.wallets),
  note: "Run 14 · Large crowd, our own test wallets, on v3.2.0", flapToken: "0x668343A960DA602C5B762316F0fcD3eDedd87777",
};

/** The raises the site points visitors to. An older version is named in its note. */
export const recordedRaises: RecordedRaise[] = [
  currentRaise,
  hiddenLimitsRaise,
  privateListRaise,
  oversubscribedRaise,
  {
    address: supply.launcher as Address, name: supply.name, symbol: supply.symbol, version: supply.version,
    outcome: "Launched", state: 4, minRaise: BigInt(supply.minRaise), contributorCount: 3n, note: "Run 25 · OpenFour fork, our modules",
    fork: { token: supply.token as Address, pool: supply.pool as Address },
  },
  largeRaise,
  {
    address: flapDemo.launcher as Address, name: flapDemo.name, symbol: flapDemo.symbol, version: flapDemo.version,
    outcome: "Launched", state: 4, minRaise: BigInt(flapDemo.minRaise), contributorCount: 5n, note: "Run 23 · Five dividend checks",
    flapToken: flapDemo.token as Address,
  },
  refundedRaise,
];

/** What Run 19 published and Run 17 did not. Stored with 6 decimals. */
export const revealedTotal = Number(currentRuns.run19.revealedTotal) / 1_000_000;
