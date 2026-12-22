import data from "../data/current-runs.json" with { type: "json" };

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
