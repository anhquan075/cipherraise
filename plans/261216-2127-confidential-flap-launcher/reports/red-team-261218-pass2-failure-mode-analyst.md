# Red team, 18 Dec 2026, second pass: Failure Mode Analyst (Flow Tracer)

Scope: `plan.md` (including the Session 2018-12-18 red-team table and Validation Session 3), `architecture.md`, phases 01 to 09, the first-pass report `red-team-261218-failure-mode-analyst.md`, and the source each new task touches. This pass skips findings that are already recorded and handled: the keeper gas and receipt bug, the three freeze dates, the missing abort driver, the missing floor check, the hard-cap oracle, the amount-named keys as such, staffing, and the `Unwrapping` stall.

Result: 8 new failure modes, 0 Critical, 6 High, 2 Medium.

## Finding 1: The contract-change decision (28 Dec) comes before the contract review (29 Dec-2 Jan), and a "go" leaves about two days to redeploy
- **Severity:** High
- **Location:** `plan.md`, "Schedule" and "Contract-change decision, proposed for 28 Dec". Phase 5, "Implementation Steps" 1-3. Phase 9, "Schedule". Phase 8, "Schedule".
- **Flaw:** The order is wrong in two ways. (1) The owner decides on contract changes on 28 Dec, and the review that could find more changes runs afterwards, from 29 Dec to 2 Jan. Phase 5 step 1 says a review finding is fixed "only if the owner chose a contract change on 28 Dec". So anything the review finds becomes a stated limit, whatever its severity, and the review cannot affect the contracts at all. (2) If the owner does say go, the redeploy cannot be on 28 Dec, because the review is still running. It falls on 2-4 Jan. A redeploy here is more than "one redeploy":
  - Beacon upgrades are Guardian-only (`ConfidentialCrowdLauncherFactory.sol:128-131`, `onlyGuardian`), so any change means a new factory and a new beacon, not an upgrade.
  - Decision 1 (bind the relayer in the claim) changes the EIP-712 type in both contracts (`CrowdTaxVault.sol:47-48` `CLAIM_TO_TYPEHASH`, and the launcher's equivalent). That breaks the signing code in `ClaimPanel.tsx`, `VaultPanel.tsx`, `contracts.ts` and `scripts/e2e-testnet.ts`, plus `Eip712Claim.t.sol` and the fork test at `FlapLaunchForkBase.sol:278-297`.
  - Nothing writes the deployment record (`e2e-testnet.ts:774-779` only prints a summary), so ten consumers have to be updated by hand in two copies.
  - The keeper live proof (due 3 Jan), the run tooling (29 Dec-3 Jan) and the dress rehearsal would all be built against contracts that are changing in the same window.
- **Failure scenario:** The owner says go on 28 Dec to decisions 1 and 2. The review runs until 2 Jan and finds an inference leak that it is not allowed to fix. On 2-4 Jan, one person has to deploy the new factory and beacons, update both JSON copies, re-verify 11 contracts on Sourcify, re-run the gas table, update the web signing code, and re-prove the keeper. The keeper proof and the dress rehearsal are both dropped. Evidence week then starts on contracts no rehearsal has ever exercised. In the other direction, if the decision slips past 28 Dec, which the plan allows ("owner to confirm the date"), there is no slack left at all.
- **Evidence:** `plan.md:130-135`; `phase-05:79-81`; `phase-09:49-52`; `phase-08:51-52`; `ConfidentialCrowdLauncherFactory.sol:128-131`; `CrowdTaxVault.sol:47-48`.
- **Suggested fix:** Reverse the order. Run a time-boxed review from 22 to 27 Dec, starting from the four red-team reports, and then make one decision on 28 Dec that covers both the red-team options and the review findings. If the answer is go, redeploy by 31 Dec and keep 1-3 Jan for tooling, the keeper proof and the rehearsal. Before 28 Dec, write a list of every file a redeploy touches, so the cost of a go is known when the decision is made.

## Finding 2: The web app has the same "reverted transaction counts as success" bug as the keeper, and run 1 is recorded through the web app
- **Severity:** High
- **Location:** Phase 8, requirement 1 (the repair covers only `scripts/keeper.ts`). Phase 5, step 5 ("Evidence run 1: five wallets, hosted app, screen recording"). Phase 4 gate ("a stranger can complete the flow").
- **Flaw:** `apps/web/src` calls `waitForTransactionReceipt` 23 times (ContributeSteps 5, Wallet 6, VaultPanel 3, ClaimPanel 2, post-deadline-steps 4, Raise 2, Create 1). It never reads `receipt.status`: a search for `receipt.status`, `"reverted"` and `!== "success"` finds nothing. Viem does not throw on a reverted receipt (verified in the first pass). Traced path:
  - `Raise.tsx:198-212`, `handleEscapeHatch`, sends `abortLaunch` and then always reports "completed; raise moved to Refunding".
  - `Raise.tsx:175-189` reports a refund as transferred whether or not it reverted.
  - `post-deadline-steps.ts:213-226` sends `launch`, ignores the status, and returns `inspectLauncherStep`, which reports "Ready to launch" again with no error.
  - In the same loop, close, finalize and finalizeUnwrap (`:140-209`) resend after a revert, up to 6 passes.
- **Failure scenario:** During the recorded five-wallet run, one wallet's contribution or claim reverts: gas, a nonce race, or an expired EIP-712 deadline. The app shows success on camera, and the explorer link it shows is a failed transaction. A judge who clicks the hash sees "Fail". For the abort, the operator clicks the escape hatch and the app says "moved to Refunding" while the state is still `Unwrapping`. The Phase 8 repair fixes the keeper only, so this survives into the 12 Jan app freeze.
- **Evidence:** `apps/web/src/pages/Raise.tsx:175-212`; `apps/web/src/lib/post-deadline-steps.ts:140-226`; the grep counts above.
- **Suggested fix:** Add one shared `sendAndConfirm` helper in `apps/web/src/lib/` that throws when `status !== "success"`, the same check `e2e-testnet.ts:219-221` already makes. Route all 23 call sites through it before 2 Jan. Add a Playwright or unit test with a mocked reverted receipt.

## Finding 3: The key rename misses consumers, and the Judge Sandbox republishes run 1's real amounts, so the planned leak scan fails on our own app
- **Severity:** High
- **Location:** Phase 9, todo "Rename the four transaction keys…". `plan.md` Validation Session 3, failure 3. Phase 5, requirement "check-no-amount-leak.ts … scans the repository and the built `apps/web/dist/`", and "Evidence layout" (`amounts.private.json`).
- **Flaw:** The rename lists both JSON copies, `e2e-testnet.ts` and `proof-ledger.ts`, and Validation Session 3 says those are the only places the keys appear. They are not:
  - `apps/web/src/pages/Sandbox.tsx:22` reads `DEPLOYMENTS.cipherraise.livePhase3E2E.txHashes.run1_aliceOverCap500` directly. After the rename this is a type error, or an `undefined` explorer link in the Judge Sandbox.
  - The `gasUsed` block carries the same amount-named keys (`bsc-testnet.json:122` and following), and the task only says "transaction keys".
  - Renaming does not remove the amounts. `apps/web/src/lib/sandbox-money.ts:34-36` hard-codes `ALICE_IN = 1250` and `BOB_IN = 750`, with the comment "taken from the verified run: its transactions are named for Alice's 1,250 and Bob's 750". `HomeLens.tsx:15-17` and `design-comparison.ts:41` also show 1,250. The e2e specs assert it (`flow.spec.ts:47-49`, `home-lens.spec.ts:11-19`).
  - The Phase 5 leak check fails "if any known contribution amount appears" in `dist/` or the repository. Run 1's amounts are 1,250 and 750, so the check fails on the Sandbox bundle, and also on `amounts.private.json`, which Phase 5 commits ("committed after it").
- **Failure scenario:** On 2 Jan the keys are renamed in the four listed files. `pnpm typecheck` fails on `Sandbox.tsx:22`, or a loosely typed build ships a broken "live tx" link in the 30-second demo. On 7-9 Jan the leak check flags our own Sandbox and evidence fixture. The operator then either adds an allowlist, which makes the check meaningless, or rewrites the Sandbox during evidence week. Meanwhile the Sandbox comment still tells any reader that 1,250 and 750 are the real run's amounts.
- **Evidence:** `Sandbox.tsx:22`; `sandbox-money.ts:34-36`; `HomeLens.tsx:15-17`; `bsc-testnet.json:91,122`; `phase-05:23,41-42`; `plan.md:489`.
- **Suggested fix:** Widen the rename to every reference (`grep -rn "run1_\|run2_" apps scripts docs`), including `gasUsed` and `Sandbox.tsx`. Change the Sandbox amounts to values not used in any recorded run, and remove the comment. Choose amounts for the new runs that appear nowhere in the app's source. Keep `amounts.private.json` out of git, or have the scanner exclude only that one path and say so. Add `pnpm typecheck` to the rename's done check.

## Finding 4: The abort run works only if the total, not the minimum, stays below a floor that Flap can lower live, and the plan asks Flap to enable our factory
- **Severity:** High
- **Location:** Phase 5, requirement "a third that ends in `abortLaunch`… create a raise whose minimum is below Flap's floor". `plan.md`, "What we need" (Flap contact: "enable our factory on testnet").
- **Flaw:** I traced the path on the frozen v2.0.0 contracts:
  1. `initialize` accepts any `minRaise > 0` (`ConfidentialCrowdLauncher.sol:230`).
  2. `close` (`:347-355`), then `finalize` with `plainTotal >= minRaise`, moves the raise to `Unwrapping` and requests an unwrap (`:372-379`).
  3. Someone must call `cQuote.finalizeUnwrap`, which needs a Zama decryption.
  4. `launch` (`:386-392`) passes the balance check and calls `Portal.launchTaxTokenV2` (`:436`). The Portal reverts with `LaunchLiquidityTooLow` when the pool quote is below the floor (`spike/f1-flap-launch/NOTES.md:25`: $1,500 at a 50% pool share, and `POOL_TOKEN = TOTAL_SUPPLY/2` at `:75`). The whole transaction reverts and the state stays `Unwrapping`.
  5. After `finalizedAt + 24h`, `abortLaunch` (`:462-477`) passes its three guards, moves to `Refunding` and re-wraps the quote.
  6. Each contributor then calls `refund` (`:577-595`).

  So the mechanism works, but only under conditions the plan does not state. First, `revealedTotal` must be below the floor; a minimum below the floor is not enough. Five wallets contributing $400 each pass $1,500 and launch. Second, the floor is not fixed. The Portal "applies the Launcher factory's floor multiplier, read live" (`LauncherBase.sol:28`), and "an enabled factory may have any multiplier including 0" (`IPortal.sol:225-232`). Our factory is unopened today, which means 1x (`IPortal.sol:229`). The plan asks Flap to enable it (`plan.md:95`). If Flap does that with a discount during the 24-hour wait, `launch()` succeeds, and any caller (the hosted keeper, a judge on the Raise page, or the operator's own "check it reverts" step if it sends rather than simulates) launches run 3 instead of aborting it. No Portal view returns the floor itself; the repository has only `launcherFactoryMultiplier` (`IPortal.sol:235`), and the $1,500 figure came from bisecting reverts.
- **Failure scenario:** Flap replies to our request on 6 Jan and enables the factory at 5,000 bps. Run 3, holding $900, becomes launchable. The keeper, now repaired and factory-wide, launches it. The 24-hour abort evidence is gone, and repeating it pushes past 11 Jan. A smaller version needs no Flap action at all: the run tool's abort mode uses the same five-wallet amounts as run 1, the total passes the floor, and the raise launches.
- **Evidence:** `ConfidentialCrowdLauncher.sol:75,230,372-379,386-392,436,462-477`; `LauncherBase.sol:28`; `IPortal.sol:225-235`; `NOTES.md:24-26`; `plan.md:95`; `phase-05:26`.
- **Suggested fix:** Reword the requirement as "a raise whose revealed total is below the floor". In the abort mode, keep the total at or below a third of the measured floor. Just before `finalize`, and again before waiting, read `launcherFactoryMultiplier(factory)` and simulate `launch()` with `eth_call`, never a send, and record both. Tell Flap that the test launch must stay at 1x, or hold the factory-enable request until after run 3.

## Finding 5: The factory-wide keeper and the run tool race on the same raises, and "keep the keeper away" has no mechanism
- **Severity:** High
- **Location:** Phase 5, requirement for run 3 ("keep the keeper away from it") and steps 4-5. Phase 8, requirement 1 (factory-wide watching, live keeper proof by 3 Jan).
- **Flaw:** The keeper discovers every launcher the factory creates (`keeper.ts:476-499`). The only scoping options are a single `LAUNCHER_ADDR` or extra launchers (`:418-424`); there is no exclusion list. So "keep the keeper away" from run 3 means stopping it, or pinning it to one other launcher, for the whole of 6-11 Jan. That is the same week in which Phase 8 wants the keeper hosted and Phase 5 wants it to agree with the app (step 4). The run tool is modelled on `e2e-testnet.ts`, whose `sendAndWait` throws on any reverted receipt (`:219-221`). Every post-deadline step can be called by anyone. If the keeper closes, finalizes or finalize-unwraps a run first, the run tool's own call reverts with `InvalidState`, and the tool stops part-way through a recorded run. Once the keeper is repaired, it will also call `abortLaunch` on run 3 itself after 24 hours (`keeper-decision.ts:51`), racing the tool's abort.
- **Failure scenario:** The keeper is left running after its 3 Jan proof. On 8 Jan the run tool's `close` loses the race, throws, and the five-wallet run ends with half its hashes recorded. The tool keeps everything in memory until the end (Finding 7), so the record is lost. The operator re-runs the whole run with fresh wallets.
- **Evidence:** `scripts/keeper.ts:418-424,476-499`; `scripts/keeper-decision.ts:49-51`; `scripts/e2e-testnet.ts:219-221`; `phase-05:26,82-83`; `phase-08:30-31,51`.
- **Suggested fix:** Either add `KEEPER_EXCLUDE_LAUNCHERS`, or write in Phase 5 that the keeper is stopped from 6 Jan until the last recorded run ends and say so in the evidence. Make the run tool tolerate an action someone else already took: before each step, read the state, and skip the step when the state has already moved past it.

## Finding 6: The planned floor-plus-30% check on the Create page rejects the page's own default raise and has no source to read the floor from
- **Severity:** Medium
- **Location:** Phase 4, the requirement added 18 Dec ("the Create page reads Flap's current minimum liquidity … and refuses a minimum raise below that figure plus 30%"). `plan.md` Validation Session 3, unverified 1.
- **Flaw:** The Create form's default and its cUSD preset set `minRaise: "1600"`, `hardCap: "3000"` and `walletCap: "1500"` (`Create.tsx:74-76`, `:314`). The measured floor at a 50% pool share is $1,500 (`NOTES.md:25`), so floor plus 30% is $1,950, and the check as written refuses the page's own default. The repository's Portal interface exposes no floor view, only `launcherFactoryMultiplier` (`IPortal.sol:235`). "Reads Flap's current minimum liquidity" therefore has no read path, and the floor would have to be hard-coded, which is not a live read and goes wrong when the multiplier changes (Finding 4). The task is due 2 Jan, one day before the keeper proof and inside the review window.
- **Failure scenario:** A hard-coded $1,500 floor ships, the preset is bumped to 1,950 at the last minute, and the "stranger completes the flow" gate (Phase 4, 7 Jan) runs on a preset nobody rehearsed. Or the check is weakened to pass the preset, and the 30% margin quietly disappears.
- **Evidence:** `apps/web/src/pages/Create.tsx:74-76,314`; `apps/web/src/lib/raise-form-validation.ts:40-47`; `IPortal.sol:165-235` (function list); `NOTES.md:24-26`; `plan.md:495`.
- **Suggested fix:** State the source of the floor in Phase 4: a constant from spike F1, times the live `launcherFactoryMultiplier`, labelled as the app's estimate. Update both presets to at least floor × 1.3 in the same change, and add a unit test that the default form passes validation.

## Finding 7: Evidence week stacks every live run into 6-11 Jan, although under the default the deployment is already final, and the run tooling cannot resume
- **Severity:** High
- **Location:** Phase 5, "Implementation Steps" 4-6, "Risk Assessment" and "Rollback". `plan.md` "One contract freeze".
- **Flaw:** If the owner makes no contract change, which is the stated default, the deployment recorded on 18 Dec is the final one. Even so, runs 2 and 3 (refund, and the 24-hour abort) wait for 6-9 Jan, so every live dependency (Zama relayer, Flap Portal, the publicnode RPC) has to work in one five-day window. The tooling has no recovery behaviour:
  - `decryptWithRetry` makes 16 attempts 5 seconds apart, about 80 seconds, and then throws (`e2e-testnet.ts:129-142`).
  - Results stay in memory and are printed only after the final step (`:774-779`). Nothing is written as the run goes, and there is no resume from chain state.
  - A process that has to live through a 24-hour wait on a laptop will meet sleep or network loss.
  - A raise stuck in `Closing` (finalize blocked by a relayer outage) exits only after `CLOSE_TIMEOUT = 7 days` (`ConfidentialCrowdLauncher.sol:82,568-571`). A run that stalls in `Closing` after 5 Jan cannot reach refund before the 12 Jan freeze.

  The first pass covered the `Unwrapping` stall. This is the `Closing` stall, plus the absence of resume.
- **Failure scenario:** On 8 Jan the relayer is degraded for two hours. The five-wallet run's tool throws after `close`, its in-memory hashes are lost, and the raise sits in `Closing`, refundable only on 15 Jan. The run is repeated on 9 Jan with new wallets. Run 3's 24-hour wait, started on 6 Jan, dies when the laptop sleeps, and the second attempt overlaps the 10 Jan documentation day. By 11 Jan there is one complete run, and the rollback falls back to the 18 Dec two-wallet runs, whose amounts follow from subtraction and whose keys are being renamed.
- **Evidence:** `scripts/e2e-testnet.ts:129-142,774-779`; `ConfidentialCrowdLauncher.sol:82,568-571`; `phase-05:82-85,109-117`; `plan.md:133`.
- **Suggested fix:** On 28 Dec, if the default holds, record runs 2 and 3 on the current deployment in the last days of December, and keep 6-11 Jan for run 1 and repeats. Build the run tool as a resumable state machine: one launcher address per run in a state file, the step derived from `state()` on chain, and each hash appended to the evidence folder as it lands. Raise the relayer retry to a backoff of at least 30 minutes.

## Finding 8: The pre-freeze workload double-books 29 Dec-3 Jan, and the new dates break the declared phase dependencies
- **Severity:** Medium
- **Location:** `plan.md` "Schedule" (Phase 3, 5, 8 and 9 rows). Phase 5, steps 1-2 and 4. Phase 8, "Schedule" and "Unresolved questions". Phase 3 status.
- **Flaw:** One author (`git shortlog`) has to do all of the following between 18 Dec and 4 Jan, which includes New Year:
  - the keeper repair (by 30 Dec) and a live keeper-driven raise with an auditor (by 3 Jan), which is blocked because no keeper host or key exists (`phase-08:86`);
  - ten Phase 9 disclosure tasks, including a new Foundry test and a `problems()` change (by 2 Jan);
  - three Create and claim changes (by 2 Jan);
  - a five-day contract review (29 Dec-2 Jan);
  - N-wallet run tooling with refund and abort modes and record writing, a leak scanner with a leaky dummy contract, `Inference.t.sol`, CI, and a dress rehearsal (29 Dec-3 Jan);
  - the Zama workshop (22 Dec), the vesting gate (24 Dec), and possibly a redeploy (Finding 1).

  That is roughly 18-20 person-days in 17 calendar days, with the review and the tooling on the same days. The dependencies also do not hold. Phase 5 lists dependencies 3, 4 and 9, but starts on 29 Dec, while Phase 9 ends on 5 Jan and Phase 4 on 7 Jan. Phase 3 is marked "Done" (`plan.md:111`), but its gate includes "one aborted raise refunds" (`plan.md:125`), which has never happened live (`plan.md:496`). Phase 5 step 4 (keeper and app agreement, on 6 Jan) repeats Phase 8's 30 Dec repair item.
- **Failure scenario:** The first thing to give is the review. It shrinks to a skim, and because it is a self-review it fails without anyone seeing it. Next the keeper live proof slips past 3 Jan for lack of a host, so `/proof` keeps the keeper row open, and the dress rehearsal is skipped. Evidence week then opens with untested tooling (Finding 7).
- **Evidence:** `plan.md:111,125-131,496`; `phase-05:7,79-82`; `phase-08:51,86`; `phase-09:50`.
- **Suggested fix:** Give each task a deadline set by what actually needs the freeze. Only contract changes and the review need to be done before 4 Jan; tooling, the dress rehearsal and the keeper proof do not. Cut Phase 5 step 4 as a duplicate. Set Phase 3 back to "Done except the live abort", or move its abort gate to Phase 5. Name the keeper host by 22 Dec, or replace the keeper deadline with "proof row stays open".

## Flows traced

1. **CONFIRMED, with conditions.** The abort path on the frozen deployment: `initialize` → contributions → `close` → `finalize` (total ≥ minimum) → `finalizeUnwrap` → `launch` reverts with `LaunchLiquidityTooLow` (state unchanged) → 24 hours → `abortLaunch` → `refund`. Two conditions: the revealed total must be below the live floor, and the factory multiplier must not drop (Finding 4).
2. **FAILED.** "The web app reports reverted transactions": none of the 23 receipt waits check status (Finding 2).
3. **FAILED.** "The rename touches both JSON copies, `e2e-testnet.ts` and `proof-ledger.ts`": `Sandbox.tsx:22` and the `gasUsed` keys are missed, and the amounts stay hard-coded in the Sandbox (Finding 3).
4. **FAILED.** "Keep the keeper away from run 3": factory-wide discovery has no exclusion (Finding 5).
5. **FAILED.** "Create page reads Flap's minimum liquidity": no view in `IPortal.sol` returns it (Finding 6).

Not checked (network calls not allowed): the live Portal multiplier for our factory, the current `quotePriceUsd` of the test USD token, and the relayer's rate limits.
