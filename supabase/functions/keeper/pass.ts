// One scheduled pass: which raises to step, when to stop, and when to look at each one again. No chain or database here.
import type { Address } from "viem";
import { errorText, type StepResult } from "../../../scripts/keeper-step.ts";

/** An Edge Function has 2 s of CPU and 150 s of wall time, so a pass is short and the next minute carries on. */
const MAX_TRANSACTIONS = 3;
const START_BUDGET_MS = 45_000;
const MAX_SLEEP_MS = 3_600_000;
const VAULT_SYNC_MS = 600_000;
const MAX_BACKOFF_MS = 300_000;

export interface Saved {
  nextAttemptAt: number;
  failures: number;
  finished: boolean;
  error: string | null;
}

export async function runPass(io: {
  raises: { launcher: Address; failures: number }[];
  now: () => number;
  step: (launcher: Address) => Promise<StepResult>;
  save: (launcher: Address, value: Saved) => Promise<void>;
}) {
  const started = io.now();
  const result = { transactions: 0, errors: 0 };
  const canStart = () => result.transactions < MAX_TRANSACTIONS && io.now() - started < START_BUDGET_MS;

  for (const { launcher, failures } of io.raises) {
    if (!canStart()) break;
    const value: Saved = { nextAttemptAt: io.now(), failures: 0, finished: false, error: null };
    try {
      while (canStart()) {
        const step = await io.step(launcher);
        value.nextAttemptAt = io.now();
        if (step.kind === "progressed") {
          result.transactions++;
          continue;
        }
        if (step.kind === "waiting") value.nextAttemptAt += Math.min(Number(step.seconds) * 1000, MAX_SLEEP_MS);
        if (step.kind === "idle") value.nextAttemptAt += VAULT_SYNC_MS;
        if (step.kind === "done") value.finished = true;
        break;
      }
    } catch (err) {
      result.errors++;
      value.failures = failures + 1;
      value.nextAttemptAt = io.now() + Math.min(MAX_BACKOFF_MS, 60_000 * 2 ** value.failures);
      value.error = errorText(err);
    }
    await io.save(launcher, value);
  }
  return result;
}
