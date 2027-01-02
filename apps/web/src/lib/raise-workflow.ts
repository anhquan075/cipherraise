import deployments from "../data/bsc-testnet.json" with { type: "json" };
import eight from "../data/openfour-run-8.json" with { type: "json" };
import crowd from "../data/flap-crowd-runs.json" with { type: "json" };
import large from "../data/flap-run-14.json" with { type: "json" };
import modules from "../data/openfour-run-13.json" with { type: "json" };
import twentyTwo from "../data/openfour-run-22.json" with { type: "json" };
import { currentRuns, hiddenLimits, keeperList, privateList } from "./current-runs.ts";
import { flapRuns, holdersOf } from "./flap-demo.ts";
import type { RaiseAction } from "./raise-receipts";
import type { PostDeadlineActionKind } from "./post-deadline-steps";

export const stages = {
  Fund: ["create", "mint", "deposit", "approve", "wrap", "max-price", "contribute"],
  Close: ["close", "confirm-crowd"], Finalize: ["finalize"], Unwrap: ["finalize-unwrap"], Launch: ["launch"],
  Claim: ["share", "relayShare", "trade", "sync", "dividend", "relayDividend", "leftover"],
  Refund: ["abortStalledClose", "abortLaunch", "refund"],
} satisfies Record<string, RaiseAction[]>;
export type Stage = keyof typeof stages;

export function workflow(state: number, next: PostDeadlineActionKind | undefined, finalized: boolean, met: boolean) {
  const path: Stage[] = ["Fund", "Close"];
  if (state !== 2 || finalized) path.push("Finalize");
  if (state !== 2 || (finalized && met)) path.push("Unwrap");
  if (state === 2) path.push("Refund");
  else path.push("Launch", "Claim");
  const current: Stage = state === 4 ? "Claim" : state === 2 ? "Refund" :
    state === 3 ? next === "launch" ? "Launch" : "Unwrap" :
    state === 5 ? "Close" :
    state === 1 ? "Finalize" : next === "close" ? "Close" : "Fund";
  return { path, current };
}

type Recording = Partial<Record<Stage, [string, string][]>>;

// Only link the public hashes for this exact launcher. They never determine the next action.
export function recordedSteps(address: string): Recording {
  const { cipherraise, previousDeployments, openfour } = deployments;
  const matches = (run: { launcher: string }) => run.launcher.toLowerCase() === address.toLowerCase();
  const { runs, txHashes: t } = cipherraise.evidence;
  for (const run of [23, 10] as const) {
    if (!matches(flapRuns[run])) continue;
    const h = flapRuns[run].txHashes;
    const fund: [string, string][] = [["Create", h.create]];
    const claims: [string, string][] = [];
    for (const { label, contribution, share } of holdersOf(run)) {
      fund.push([`Contribution ${label}`, h[contribution]]);
      claims.push([`Share ${label}`, h[share]]);
    }
    claims.push(["Buy", h["swap.buy"]], ["Sell", h["swap.sell"]], ["Sync", h["vault.syncRevenue"]]);
    for (const { label, dividend, result } of holdersOf(run)) claims.push([`Dividend ${label} (${result.claim})`, h[dividend]]);
    return {
      Fund: fund, Close: [["Close", h.close]], Finalize: [["Finalize", h.finalize]],
      Unwrap: [["Unwrap", h.finalizeUnwrap]], Launch: [["Launch", h.launch]], Claim: claims,
    };
  }
  for (const phase of [cipherraise.livePhase3E2E, previousDeployments.v2_0_0.livePhase3E2E]) {
    const h = phase.txHashes;
    if (matches(phase.run1)) return {
      Fund: [["Create", h.run1_newLauncher], ["Contribution A", h.run1_aliceContribute1250], ["Contribution B", h.run1_bobContribute750]],
      Close: [["Close", h.run1_close]], Finalize: [["Finalize", h.run1_finalize]],
      Unwrap: [["Unwrap", h.run1_finalizeUnwrap]], Launch: [["Launch", h.run1_launch]],
      Claim: [["Share", h.run1_aliceClaimTo], ["Relay share", h.run1_bobClaimToWithSig],
        ["Sync", h.run1_vaultSyncRevenue], ["Dividend", h.run1_vaultAliceClaimTo]],
    };
    if (matches(phase.run2)) return {
      Fund: [["Create", h.run2_newLauncher], ["Contribution", h.run2_aliceContribute100]],
      Close: [["Close", h.run2_close]], Finalize: [["Finalize", h.run2_finalize]], Refund: [["Refund", h.run2_refund]],
    };
  }
  if (matches(large)) {
    const h: Record<string, string> = large.txHashes;
    const each = (label: string, step: string) =>
      Array.from({ length: large.wallets }, (_, i): [string, string] => [`${label} ${i + 1}`, h[`wallet${i + 1}.${step}`]]);
    return {
      Fund: [["Create", h.create], ...each("Contribution", "contribute")],
      Close: [["Close", h.close], ["Count wallets", h.confirmCrowd]], Finalize: [["Finalize", h.finalize]],
      Unwrap: [["Unwrap", h.finalizeUnwrap]], Launch: [["Launch", h.launch]], Claim: each("Share", "claimTo"),
    };
  }
  for (const { launcher, wallets, txHashes: h } of [...Object.values(currentRuns), hiddenLimits, privateList, keeperList]) {
    if (!matches({ launcher })) continue;
    const each = (label: string, step: string) => wallets.flatMap((_, i): [string, string][] =>
      h[`wallet${i + 1}.${step}`] ? [[`${label} ${i + 1}`, h[`wallet${i + 1}.${step}`]]] : []);
    const one = (label: string, step: string): [string, string][] => h[step] ? [[label, h[step]]] : [];
    const recorded: Recording = {
      Fund: [["Create", h.create], ...each("Highest price", "setMaxPrice"), ...each("Join list", "join"), ...each("Contribution", "contribute")],
      Close: one("Close", "close"), Finalize: one("Finalize", "finalize"),
      Unwrap: one("Unwrap", "finalizeUnwrap"), Launch: one("Launch", "launch"),
      Claim: [...each("Share", "claimTo"), ...each("Return", "claimLeftoverTo"),
        ...one("Buy", "swap.buy"), ...one("Sell", "swap.sell"), ...one("Sync", "vault.syncRevenue"), ...each("Dividend", "dividend")],
      Refund: each("Refund", "refund"),
    };
    return Object.fromEntries(Object.entries(recorded).filter(([, steps]) => steps.length > 0));
  }
  if (matches(crowd.run11)) {
    const h = crowd.run11.txHashes;
    return {
      Fund: [["Create", h.create], ...([1, 2, 3, 4, 5] as const).map((n): [string, string] => [`Contribution ${n}`, h[`wallet${n}.contribute`]])],
      Close: [["Close", h.close], ["Count wallets", h.confirmCrowd]], Finalize: [["Finalize", h.finalize]],
      Unwrap: [["Unwrap", h.finalizeUnwrap]], Launch: [["Launch", h.launch]],
      Claim: ([1, 2, 3, 4, 5] as const).map(n => [`Share ${n}`, h[`wallet${n}.claimTo`]]),
    };
  }
  if (matches(crowd.run12)) {
    const h = crowd.run12.txHashes;
    return {
      Fund: [["Create", h.create], ...([1, 2, 3] as const).map((n): [string, string] => [`Contribution ${n}`, h[`wallet${n}.contribute`]])],
      Close: [["Close", h.close], ["Count wallets", h.confirmCrowd]],
      Refund: ([1, 2, 3] as const).map(n => [`Refund ${n}`, h[`wallet${n}.refund`]]),
    };
  }
  if (matches(runs.abortLaunch)) return { Refund: [["Abort launch", t.abortLaunch], ["Refund", t.abortLaunchRefund]] };
  for (const id of ["ev1", "ev2", "ev3", "ev4"] as const) {
    if (!matches(runs[id])) continue;
    const result: Recording = { Close: [["Close", t[`${id}_close`]]], Finalize: [["Finalize", t[`${id}_finalize`]]] };
    if (id === "ev1" || id === "ev2") {
      result.Fund = [["Create", t[`${id}_create`]]];
      for (const n of [1, 2, 3] as const) {
        result.Fund.push([`Contribution ${n}`, t[`${id}_wallet${n}_contribute`]]);
        if (id === "ev1") (result.Claim ??= []).push([`Share ${n}`, t[`ev1_wallet${n}_claimTo`]]);
        else (result.Refund ??= []).push([`Refund ${n}`, t[`ev2_wallet${n}_refund`]]);
      }
    } else {
      result.Fund = [["Create", t[`${id}_newLauncher`]], ["Contribution A", t[`${id}_contributeA`]], ["Contribution B", t[`${id}_contributeB`]]];
      result.Claim = [["Share", id === "ev3" ? t.ev3_claim : t.ev4_claimTo], ["Relay share", t[`${id}_claimToWithSig`]]];
      if (id === "ev4") result.Claim.push(["Sync", t.ev4_vaultSync], ["Dividend", t.ev4_vaultClaim], ["Relay dividend", t.ev4_vaultClaimToWithSig]);
    }
    if (id !== "ev2") {
      result.Unwrap = [["Unwrap", t[`${id}_finalizeUnwrap`]]];
      result.Launch = [["Launch", t[`${id}_launch`]]];
    }
    return result;
  }
  for (const run of [twentyTwo, modules, eight, openfour.run, openfour.previousFactories.openfour_v1_0_0.run]) {
    if (!matches(run)) continue;
    const h = run.txHashes;
    const result: Recording = {
      Fund: [["Create", h.create]], Close: [["Close", h.close], ...("confirmCrowd" in h ? [["Count wallets", h.confirmCrowd] as [string, string]] : [])],
      Finalize: [["Finalize", h.finalize]],
      Unwrap: [["Unwrap", h.finalizeUnwrap]], Launch: [["Launch", h.launch]], Claim: [],
    };
    for (const n of [1, 2, 3] as const) {
      result.Claim?.push([`Share ${n}`, h[`wallet${n}.claimTo`]]);
      if ("wallet1.contribute" in h) {
        result.Fund?.push([`Contribution ${n}`, h[`wallet${n}.contribute`]]);
        result.Claim?.push([`Return ${n}`, h[`wallet${n}.claimLeftoverTo`]]);
      }
    }
    return result;
  }
  return {};
}
