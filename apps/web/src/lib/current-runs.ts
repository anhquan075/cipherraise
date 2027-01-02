import data from "../data/current-runs.json" with { type: "json" };
import limits from "../data/flap-run-27.json" with { type: "json" };
import list from "../data/flap-run-29.json" with { type: "json" };
import keeper from "../data/flap-run-30.json" with { type: "json" };

/** Runs 16 to 21: the live scenarios recorded on the contracts new raises use. `scripts/record-current-runs.ts` writes the file. */
export interface CurrentRun {
  number: number;
  kind: "flap" | "openfour";
  version: string;
  factory: string;
  launcher: string;
  name: string;
  symbol: string;
  wallets: string[];
  minContributors: number;
  minRaise: string;
  hardCap: string;
  outcome: "Launched" | "Refunded";
  state: number;
  /** Public after a successful close, zero after a failed one. */
  revealedTotal: string;
  txHashes: Record<string, string>;
}

export const currentRuns: Record<keyof typeof data, CurrentRun> = data as never;

/** Run 27: five wallets with hidden price limits, on the price-limit factory. One of them was priced out, and nothing here says which. */
export const hiddenLimits = limits as unknown as CurrentRun & { clearingLevel: number; token: string };

/** Run 29: five of the eight members of a private list joined with a zero-knowledge proof each, on the private-list factory. */
export const privateList = list as unknown as CurrentRun & { token: string };

/** Run 30: another private-list raise. Our hosted keeper closed and launched it. */
export const keeperList = keeper as unknown as CurrentRun & { token: string };
