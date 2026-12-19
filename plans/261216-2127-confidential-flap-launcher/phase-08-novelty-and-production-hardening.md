---
phase: 8
title: "Novelty and production hardening"
status: in-progress
priority: P1
effort: "about 9d across 18 Dec-8 Jan; keeper launch and abort repaired and proven live before 4 Jan; item 6 decided with the other contract changes"
dependencies: [3]
---

# Phase 8: Novelty and production hardening

## Overview

Two goals. First, show the judges one privacy feature no rival has. Second, make the project runnable by someone who is not us. Research on 18 Dec ([prior-art report](../reports/261218-0007-researcher-prior-art-and-pros-cons.md)) found that three Zama-track rivals (VeilBid, privacy.MEME, Covalent) can also say "amounts stay hidden after the sale". What none of them show is an honest account of what an observer can still infer. That is item 2 below.

Items 1 to 5 do not touch `contracts/src/` or `contracts/src/flap/`. Item 6 is the only one that does, and it is off by default.

Non-goals: an external audit, a mainnet deployment, a new token standard, wallet anonymity claims.

Findings that shaped this phase, each checked against the code on 18 Dec:

- `scripts/keeper.ts` handles `close`, `finalize`, `finalizeUnwrap`, `launch` and `abortLaunch` for one launcher from one env key. It does not call `syncRevenue` or `abortStalledClose`.
- `contributorCount` counts every unique wallet whose callback arrived, including rejected and zero-value ones (`ConfidentialCrowdLauncher.sol:313-318`, note at `:103-104`). It is not a count of real contributors.
- The auditor gets `FHE.allow(updatedContrib, auditor)` on every accepted contribution (`:336-338`). It is given no decryption right on claimed shares or tax dividends (`CrowdTaxVault.sol:290` allows only the contributor), but it can calculate both: share = contribution × `reservedUnits` / `revealedTotal`, and the dividend follows from the share and the public `accRevenuePerUnit` (`CrowdTaxVault.sol:61`). The grant is permanent and the auditor can pass it on. The creator or Flap's Guardian can set or change the auditor until the first contribution (`:287-291`), and the creator may name itself.<!-- Updated: Red Team Session 2 - The auditor can derive shares and dividends -->
- `ConfidentialCrowdLauncher` has 1,671 B of EIP-170 headroom (`forge build --root contracts --sizes --skip Echidna`, 22,905 B runtime). Without the skip the command exits with an error, because the test-only `EchidnaLauncherHarness` is over the initcode limit.<!-- Updated: Validation Session 2 - Size check command -->
- Slither and Echidna are not installed; only Foundry is.

## Requirements

1. **Hosted keeper** (lead X; reopened 18 Dec). As built, the keeper cannot launch and never aborts: it sends `launch` with 6,000,000 gas (`scripts/keeper.ts:275`) where the live launch used 7,867,633, and `send()` (`:155-159`) waits for the receipt without reading its status, so a reverted launch is treated as sent, the abort branch (`:277-285`) is never reached, and the loop sends the same failing transaction again. Repair before 4 Jan: simulate before writing, read `receipt.status` and throw on a revert, give `launch` an estimated limit with headroom or at least the web app's 10,000,000 (`post-deadline-steps.ts:221`), and add a test in which a reverted receipt reaches the abort branch. The keeper and the web app already choose the same action for each state: both wait for the unwrapped funds and allow an abort after the same delay (`keeper-decision.ts:49-51`, `post-deadline-steps.ts:83-99`), so nothing is aligned there.<!-- Updated: Red Team Session 3 - The claim that the two differ was false --> Then drive one live testnet raise from open to launched with nobody clicking, on the contracts redeployed on 3 Jan and from a hosted container (the owner's choice on 18 Dec; the host is not named yet).<!-- Updated: Validation Session 4 - Hosted container, on the new deployment --> Until that run exists, `/proof` keeps its keeper row open and `docs/keeper.md` says what the keeper does not yet do.<!-- Updated: Red Team Session 2 - Keeper launch and abort do not work as built -->
   Original scope: extend `scripts/keeper.ts` to call `syncRevenue` on the tax vault and `abortStalledClose` after `CLOSE_TIMEOUT`, to watch every launcher the factory creates instead of one address, and to run as a container with the key in the host's secret store. No key in the repo, in logs, or in the image.
2. **Privacy-floor meter** (lead Y). A panel on the Raise page showing what an outside observer can work out: the count of wallets that sent a callback (labelled "wallets that tried", never "contributors"), the public amounts at the wrap step, and a warning level when the wallet count is too low for the revealed total to protect individual amounts. The threshold is a named constant, shown as a heuristic, never a guarantee.
3. **Static analysis and fuzzing** (lead X). Install Slither and Echidna, run them on `contracts/src/` excluding `flap/`, triage every finding, and turn the two existing invariant tests in `FuzzAndInvariant.t.sol` into Echidna properties. Record results, and what was not run, in `docs/audit-phase4.md`.
4. **Auditor view** (lead Y). A read-only page where the auditor wallet decrypts each wallet's running contribution. The page states plainly that the auditor is given no decryption right on claimed shares or tax dividends, and that it can still work both out from the contribution and public figures.<!-- Updated: Red Team Session 2 - Auditor wording --> The Create and Raise pages show the auditor's address before anyone contributes, because it is public on chain.
5. **Mainnet gate** (lead X). One page in `docs/` listing what blocks mainnet: Zama on BNB Chain mainnet (announced for 2027), an external audit of the Flap-facing contracts, and the open residual risks, including the `Unwrapping` stall that has no on-chain exit.
6. **Optional on-chain minimum contributors** (lead X, off by default). A `RaiseConfig` field plus an encrypted count of non-zero contributions made publicly decryptable at `finalize`. A floor on `contributorCount` is not enough, because zero-value callbacks inflate it. Since the contracts freeze on 4 Jan, a go on 5 Jan is no longer possible: this item was to be decided with the other contract changes. It stays off: the owner's 18 Dec redeploy decision does not include it (`plan.md`, Validation Log, Session 4).<!-- Updated: Validation Session 4 - Item 6 is off --> The second pass marked it not recommended: publishing the count brings back the leak of how many contributions were refused (`ConfidentialCrowdLauncher.sol:103-104`), and it does not stop one person funding several small wallets.<!-- Updated: Red Team Session 3 - Item 6 not recommended --> Go only if all of these hold at that decision:<!-- Updated: Red Team Session 2 - Decision date moved before the freeze --> items 1 to 3 are green, a prototype compiles inside the 1,671 B headroom (or the logic moves to a helper contract, as `ShareTokenDeployer` does), and the team accepts re-recording the evidence runs. Cost if it goes ahead: `finalize` takes a second decrypted value, which changes the keeper, the web app and the relay path, and a new factory must be deployed and verified before the 4 Jan contract freeze.

## Files

- Modify: `scripts/keeper.ts`
- Create: `scripts/keeper.Dockerfile` and a short run note in `docs/`
- Modify: `apps/web/src/pages/Raise.tsx`, `apps/web/src/lib/contracts.ts`
- Create: `apps/web/src/pages/Auditor.tsx` (and its route), a privacy-floor component under `apps/web/src/components/`
- Create: `docs/audit-phase4.md`, `docs/mainnet-readiness.md`
- Create: Echidna config and properties under `contracts/test/echidna/`
- Item 6 only: `contracts/src/ConfidentialCrowdLauncher.sol`, its factory, `scripts/keeper.ts`, web reads

## Schedule (Vietnam time)

- Items 1 to 5 were built on 18 Dec (see Outcome). What remains is dated here.
- Item 1 repair (launch gas, receipt status, abort branch test): by 30 Dec. Live keeper-driven raise that also names an auditor, closing the open rows for items 1 and 4: 3 to 5 Jan, after the redeploy. This raise is also the rehearsal for Phase 5 run 1; the keeper runs in single-launcher mode on it and is not pointed at the recorded evidence raises.
- Item 6: off. The owner's 18 Dec redeploy decision (Phase 10) does not include it. A redeploy after 4 Jan would invalidate evidence runs, so there is no later window.
- Contracts freeze 4 Jan; the app and docs freeze 12 Jan. This phase adds no work after either.
<!-- Updated: Red Team Session 2 - Schedule lines for built items retired; item 1 repair dated -->

## Implementation steps

1. Read `scripts/keeper.ts` end to end, then add the vault sync, the stalled-close abort and factory-wide watching. Keep one code path per raise state.
2. Write the stalled-close fork or unit check before changing the keeper, so the abort path is tested.
3. Check on a live testnet raise what the wrap step exposes (wrapper and underlying-token events) before building the meter, then build it on those reads only.
4. Install Slither and Echidna in a scratch environment, not in the repo's tracked files, and run them.
5. Build the auditor page against a testnet raise created with an auditor address.
6. Write the mainnet gate from facts already in `docs/audit-phase3.md` and the prior-art report.
7. Item 6 is off; nothing to decide (Validation Session 4).
8. Repair the keeper's launch and abort path as described in requirement 1, test first: a reverted receipt must reach the abort branch.

## Verification

- Keeper: a unit test shows a reverted `launch` receipt reaching the abort branch; with only the keeper running, a testnet raise goes from Open to launched with nobody clicking; a second launcher from the same factory is picked up without a config change. `forge test --root contracts --match-test abortStalledClose` passes.
- Meter: a Playwright test in `apps/web` with 1, 2 and 10 wallets shows the right warning level and never uses the word "contributors" for the count. `pnpm typecheck` and `pnpm run build` stay green.
- Analysis: `docs/audit-phase4.md` lists every Slither finding with a disposition, the Echidna property results, and the tools or runs not performed.
- Auditor: the auditor wallet decrypts a contribution on testnet; a non-auditor wallet is refused.
- Mainnet gate: every claim in the page points to a file or source.
- Item 6, if taken: `forge build --root contracts --sizes --skip Echidna` shows the launcher under 24,576 B, the unit tests still pass, and evidence runs are recorded again on the new factory.

## Risks

- Keeper key handling and Zama relayer rate limits when watching several launchers.
- The meter can read as a privacy guarantee; the copy must call it a heuristic.
- Item 6 can invalidate recorded evidence if it slips past 4 Jan.
- The keeper as built on 18 Dec would resend a failing `launch` on every loop and spend its gas balance. Repaired 19 Dec (see the update below): a reverted launch is simulated first, and abort runs only on a revert. A reverted launch reaching `abortLaunch` has still not happened on chain, so on a real raise with a funded key, watch the first launch.
- The `Unwrapping` stall has no on-chain exit. The keeper reduces the chance of it, but does not remove it.

## Unresolved questions

- Which host runs the keeper container, and which key does it use? The owner chose a hosted container on 18 Dec and has not named the host. The live keeper run cannot happen without it.
- Does Flap need to enable a new factory on testnet? `phase-01-start.md:27` says it does not; not confirmed for ours.
- Is the wrap step's public amount visible on the wrapper's own events, or only on the underlying token's transfer?

## Outcome (18 Dec 2026)

Items 1 to 5 are built. Item 6 stays off. `contracts/src/` was not changed.

| Item | Built | Evidence | Not yet proven |
|---|---|---|---|
| 1 Keeper | `scripts/keeper.ts`, `keeper-decision.ts`, `keeper.Dockerfile`, `docs/keeper.md` | 5 decision tests; `abortStalledClose` test passes; live read-only pass and `/healthz` against testnet with an unfunded key | Docker image not built (base image could not be pulled); no raise driven from open to launched by the keeper. Found 18 Dec by the red team: `launch` is sent with too little gas and a reverted receipt is not detected, so launch and abort do not work as built |
| 2 Meter | `PrivacyFloor`, `lib/privacy-floor.ts`, Raise page block | 7 unit tests (`pnpm test:unit`); Playwright at 1, 2 and 10 wallets; typecheck and build green | Wrap-step exposure confirmed in wrapper source only, not on a live log |
| 3 Slither, Echidna | `contracts/test/echidna/`, `docs/audit-phase4.md` | 70 Slither findings, 0 to fix; 200,000 Echidna calls, 5 properties pass, reachability checked | `finalize` path, tax vault, real Zama stack not fuzzed |
| 4 Auditor view | `/auditor/:address`, `AuditorNote`, auditor row on Raise, Create field text | Playwright: scope text, named and unnamed auditor, decrypt disabled without the auditor wallet | Decrypt by the real auditor wallet on a testnet raise created with an auditor |
| 5 Mainnet gate | `docs/mainnet-readiness.md` | Sources: Zama announcement, audit documents, plan notes | Zama operator-risk lead rests on one secondary source |

The two "not proven" entries that need a funded wallet are items 1 and 4. Close them with one testnet raise that names an auditor and runs under the keeper.


## Update (19 Dec 2026): keeper launch and abort repair

The repair listed above is in the code: `launch` uses `LAUNCH_GAS_LIMIT` (12,000,000, over the 8,752,673 measured with a creator tranche), `send()` throws a `RevertedError` on a reverted receipt, and each abort branch is a small function in `scripts/keeper-decision.ts` that takes the chain calls as arguments, so tests can check which calls it makes:

- `runLaunchStep`: after the 24 h window, `abortLaunch` runs only when the contract rejected the launch (a revert in simulation or on chain). A network failure is rethrown and the keeper backs off, because an abort is final and a failed RPC call says nothing about whether the launch would have worked.
- `runFinalizeStep`: after `CLOSE_TIMEOUT`, any failure except a plain RPC failure ends in `abortStalledClose`, including the relayer never returning the decryption, which is the stall the abort exists for.
- `launch` is simulated before it is sent, so a launch that would revert costs no gas on each retry.

`node --test scripts/keeper-decision.test.ts` runs 23 tests: which errors count as a revert or a network failure, the wiring of both steps (which abort call is made, and when not), and the gas price floor. `stepLauncher` itself still has no test, because `keeper.ts` starts the keeper when imported.

### Live proof (19 Dec 2026, BSC Testnet)

Closed the two "not proven" rows for items 1 and 4. Script: `scripts/keeper-live-raise.ts` (`setup`, then `verify`). The keeper ran from the Docker image, watching the factory with no launcher address configured, with the key mounted as a file.

- Raise `0x369d8adb5966e723921FfB6979E05dB0C890dc81` (v3.0.0, auditor named at creation, two contributions, 900 s sale). After setup nobody else sent a transaction. The keeper sent `close` (`0xfc73d80f...0bf7`), `finalize` with the public total (`0x06e456aa...1787`), `finalizeUnwrap` (`0x6c5da4e5...bb4`) and `launch` (`0x1efb73e8...3600`). Launched token `0x1D5ca4F4dF60547f906d1894C7633F074b6A7777`.
- A second launcher with no contributions (`0xb7AB8C3DB33aC93045ADe79aCE65d622fD62b852`, left over from a failed first attempt) was picked up in the same pass without a config change and taken Open to Refunding by the keeper. The abort branches themselves (`abortLaunch`, `abortStalledClose`) still have not run live.
- Auditor view, checked through the SDK, not the `/auditor/:address` page: the auditor wallet decrypted both wallets' contributions and they add up to the public total; a fresh wallet that is neither was refused with "not entitled to decrypt". `verify` accepts only that refusal, not any error. The launched raise used amounts chosen when the script was first written; the script now draws random amounts per run and never prints or stores them, and `verify` checks the sum against the public total, not against a stored amount.
- Container: the image builds, runs as the `node` user, reads the key from `/run/secrets/keeper_key`, answers `/healthz`, and exits with a clear error when no key is mounted.

Two problems found by the run and fixed:

1. **Zero-fee transactions.** The public RPC returned a fee estimate of zero. viem signed transactions with `maxFeePerGas: 0`; the node accepted them and never mined them, which blocked every later nonce from the key. The keeper's `send()` and the script now pass an explicit gas price with a floor (`gasPriceWithFloor`, 0.2 gwei).
2. **`scripts/keeper.Dockerfile` cannot build behind a TLS-intercepting proxy** because `pnpm install` (corepack) does not trust the proxy's CA. It builds on an open network. The image here was built from a copy that adds the CA for the install step; the repository's Dockerfile is unchanged.

Still not proven live: `abortLaunch`, `abortStalledClose`, and a reverted `launch` reaching the abort branch on chain (the wiring is unit tested). The new random-amount `setup` has not been run on testnet; only `verify` was re-run, against the raise above. Bob is a throwaway wallet funded with 0.004 tBNB whose key is not saved.

## Status after 19 Dec 2026 (reconciled)

Keeps the 18 Dec outcome table above as it was written; this is where each "not yet proven" cell stands now.

| Item | Was open | Now |
|---|---|---|
| 1 Keeper | Launch gas and the reverted-receipt check; Docker image; Open-to-launched run | Gas and receipt repaired and unit tested (23 tests). Image built and run on 19 Dec. A raise went Open to Launched under the keeper on testnet. **Still open:** `abortLaunch` and `abortStalledClose` on chain (the timed raises in Phase 5 cover these, 20 and 26 Dec), and a reverted `launch` reaching the abort branch on chain. The keeper is not yet hosted anywhere: the owner has not named the host |
| 2 Meter | Wrap-step exposure only read in source | Unchanged |
| 3 Slither, Echidna | `finalize` path, tax vault and the real Zama stack not fuzzed | Unchanged |
| 4 Auditor view | Decrypt by the real auditor wallet | Done through the SDK on 19 Dec: the auditor wallet decrypted both contributions and their sum matched the public total; a stranger was refused. **Still open:** the `/auditor/:address` page itself was not driven with that wallet |
| 5 Mainnet gate | One secondary source | Unchanged |

Item 6 stays off.
