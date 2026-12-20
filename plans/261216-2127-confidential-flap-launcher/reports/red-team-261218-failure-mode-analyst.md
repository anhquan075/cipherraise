# Red team, 18 Dec 2026: Failure Mode Analyst (Flow Tracer)

This review covers `plan.md`, `architecture.md` and phases 01 to 09. Every claim was checked against the source. It found 8 failure modes: 1 Critical, 5 High and 2 Medium.

## Finding 1: The keeper cannot launch, treats reverted transactions as success, and so never aborts
- **Severity:** Critical
- **Location:** Phase 8, "Verification" (keeper line) and the Outcome table, item 1. Phase 3, step 7. Architecture, `scripts/keeper` row.
- **Flaw:** The keeper sends `launch()` with a fixed gas limit of 6,000,000 (`scripts/keeper.ts:275`). The one live launch used 7,867,633 gas (`apps/web/src/data/bsc-testnet.json`, `gasUsed.run1_launch`; `docs/gas-table.md:51`), so every keeper launch runs out of gas. Viem's `writeContract` does not simulate the call first. When `gas` is given, gas estimation is skipped (viem `prepareTransactionRequest.js:452`), and `waitForTransactionReceipt` never throws on a reverted status (the string "reverted" does not appear in that file). As a result, `send()` (`keeper.ts:155-159`) returns normally after a revert, and the `catch` that calls `abortLaunch` (`keeper.ts:277-285`) is never reached. `stepLauncher` returns "progressed", so the `for(;;)` loop (`keeper.ts:513-521`) sends the same transaction again at once.
- **Failure scenario:** The Phase 8 check "with only the keeper running, a testnet raise goes from Open to launched" fails. Instead, the keeper sends a reverting 6M-gas `launch()` about once per block until its key runs out of funds. After 24 hours it still never calls `abortLaunch`, because nothing throws. `docs/gas-table.md:62` and `docs/keeper.md:14` both claim the keeper handles this, so both are wrong. If the team relies on the keeper for the 9 Jan five-wallet run or for the abort run, nothing moves. The 5 keeper tests cover only the pure `decideAction` function and never send a transaction. The web app sets 10,000,000 gas for launch (`apps/web/src/lib/post-deadline-steps.ts:221`), which is why the bug has not shown up.
- **Evidence:** `keeper.ts:155-159` and `keeper.ts:269-286`; `bsc-testnet.json` `run1_launch: 7867633`. Plan quote: "After 24 hours without a launch it calls `abortLaunch`" (`phase-03:82`).
- **Suggested fix:** Run `simulateContract` before each write. After the receipt arrives, throw when `receipt.status === "reverted"`. Raise the launch gas limit to 10M or more, or estimate it. Add a test showing that a reverted receipt leads to the abort branch. Prove the fix on one live raise before the 4 Jan freeze.

## Finding 2: Phase 5 redeploys on 8 Jan, but Phases 8 and 9 forbid any redeploy after 4–5 Jan
- **Severity:** High
- **Location:** Phase 5, "Implementation Steps" 3 and 4, and "Rollback". Phase 9, "Schedule". Phase 8, "Schedule".
- **Flaw:** Phase 5 step 3 says "8 Jan. Redeploy the final contracts to BSC testnet; verify…" (`phase-05:74`), and step 4 starts the 24-hour abort run on the same day (`phase-05:75`). Phase 9 says "contracts frozen on 4 Jan … A redeploy after 4 Jan would invalidate recorded evidence runs, so there is no later window" (`phase-09:48,50`). Phase 8 says the same about 5 Jan (`phase-08:52`).
- **Failure scenario:** If the redeploy goes ahead on 8 Jan, several things go stale the day before evidence day. The Sourcify links in both copies of `bsc-testnet.json`, the `/proof` rows, the gas table and the keeper's default `FACTORY_ADDR` (`keeper.ts:412`) all still point at the old v2.0.0 factory `0xa5aAF…`. Runs 1 and 2 (`livePhase3E2E`) were also recorded on the old deployment. On top of that, the 24-hour abort run has to start on contracts deployed only hours earlier, with no slack. If there is no redeploy, the findings from the 7–8 Jan review cannot be fixed in code. The plan does not say which of these two applies.
- **Evidence:** `phase-05:73-75`, `phase-05:100`, `phase-09:48-50`, `phase-08:52`.
- **Suggested fix:** Pick one freeze date. Either delete Phase 5 step 3 and move the contract review to before 4 Jan, or move the freeze to 8 Jan and schedule the re-verification and gas-table re-run after it. State that review findings made after the freeze go only into `docs/limits.md`.

## Finding 3: Run 3 (abort) has no driver, and no test has ever made a real launch fail
- **Severity:** High
- **Location:** Phase 5, step 4 ("Evidence run 3 … script-driven"). Phase 3, step 8 and the abort success criterion. `plan.md` success criterion "aborted after 24 hours … Recorded on testnet".
- **Flaw:** `scripts/e2e-testnet.ts` contains no `abortLaunch` call (grep finds nothing). Phase 3 step 8 makes the launch fail "on a test build", which the freeze rules out. Phase 3 marks the abort as "verified in … both fork suites", but the fork test never calls `launch()` against the live Portal: it moves the clock forward and aborts (`contracts/test/fork/FlapLaunchForkBase.sol:381-399`), with FHE mocked (`:22`). In the traced path, `abortLaunch` (`ConfidentialCrowdLauncher.sol:462-477`) requires state `Unwrapping`, `finalizedAt + 24h`, and the unwrapped quote already in the launcher (`:469`). Nothing in it checks that a launch actually failed.
- **Failure scenario:** On 8–9 Jan someone has to build a raise by hand whose total is above `minRaise` but below Flap's dollar floor, take it through close, finalize and finalizeUnwrap, then wait 24 hours. During that wait the factory-wide keeper keeps sending reverting launches at it (Finding 1). With no script, the operator must either write one during the evidence window or use the web abort button (`RaiseActions.tsx:47-48`). One slow Zama relayer day pushes run 3 past 11 Jan. There is room for at most about two attempts.
- **Evidence:** `phase-05:75`, `phase-03:83`, `FlapLaunchForkBase.sol:381-399`, `ConfidentialCrowdLauncher.sol:462-477`.
- **Suggested fix:** Before 4 Jan, add an `--abort` mode to `e2e-testnet.ts`. It should set a total below the floor, check that `launch()` reverts with `LaunchLiquidityTooLow`, wait out or warp past the delay, abort, and refund. Add a fork test that calls the real `launch()`, expects the revert, then aborts. Start run 3 no later than 6 Jan.

## Finding 4: The claimed `minRaise` floor check does not exist, so a raise can be created that can never launch
- **Severity:** Medium
- **Location:** Phase 3, "Architecture → Liquidity floor". `plan.md` Top risks, "Minimum raise set 30% above the floor".
- **Flaw:** Phase 3 says "`minRaise` is checked at `initialize` against the floor measured in spike F1 plus a 30% margin" (`phase-03:54`). This is not true. `initialize` checks only that `minRaise != 0`, `hardCap >= minRaise` and `walletCap <= hardCap` (`ConfidentialCrowdLauncher.sol:230`). Neither the factory nor the quote adapters check the floor. The Create form only checks that the values are non-zero and in order (`apps/web/src/lib/raise-form-validation.ts:40-47`).
- **Failure scenario:** A judge or a first-time tester creates a raise with `minRaise = 100` cUSD, which is below Flap's floor. Contributions arrive, finalize moves the raise to `Unwrapping`, and `launch()` reverts. The funds are then locked for at least 24 hours, and until someone calls `abortLaunch` by hand, because the keeper never aborts (Finding 1). The Phase 4 gate, "a stranger completes the flow", fails in front of exactly that audience.
- **Evidence:** `phase-03:54`, `ConfidentialCrowdLauncher.sol:230`, `raise-form-validation.ts:40-47`.
- **Suggested fix:** Contracts freeze on 4 Jan, so put the floor check (the measured floor plus 30%) in the Create form and in the schema description. Correct the Phase 3 sentence, and list "no on-chain floor check" in `docs/limits.md`.

## Finding 5: The hard-cap oracle is real, not disclosed, and has no decision date before the freeze
- **Severity:** High
- **Location:** `plan.md` "What we claim" (`:49`), deliverable 1 (`:62`), criteria mapping (`:132`).
- **Flaw:** In `onConfidentialTransferReceived` (`:300-320`), `_applyEncryptedContribution` computes `ok = and(amount <= walletCap - prev, amount <= hardCap - totalRaised)` (`:328-331`). The contributor is granted decryption of their updated contribution (`:336`), and a refused contribution costs only gas because OZ's transferAndCall refunds on `false`. So, near the cap, a contributor can bisect the remaining room and learn the running total. The limits are public plain values (`:112-114`), which contradicts the plan's phrase "encrypted per-wallet limit and hard cap". The oracle is not mentioned in `README.md`, `docs/*.md` or `proof-ledger.ts`. A pro-rata redesign is only possible before the 4 Jan freeze, and the plan gives that decision no owner or date.
- **Failure scenario:** A Zama judge reads `:328-336` and finds the oracle before we disclose it, and every other privacy claim loses credibility. Or option (b) is chosen after 4 Jan, which means a redeploy and invalid evidence (Finding 2).
- **Evidence:** `ConfidentialCrowdLauncher.sol:112-114, 328-338`; `plan.md:49, 62, 132`.
- **Suggested fix:** Decide by 24 Dec, with option (a), disclose and keep, as the default. Then add a unit test that demonstrates the oracle, disclose it in the README, the Visibility page and the threat model, and reword the claim to "limits checked under encryption; the limits are public".

## Finding 6: The recorded evidence publishes the contribution amounts it claims to hide
- **Severity:** High
- **Location:** `plan.md` "What we claim" (CipherRaise row) and Success Criteria item 2. Phase 5, "Evidence layout" (`amounts.private.json` is committed).
- **Flaw:** The deployment record shipped with the app names transactions after their amounts: `run1_aliceContribute1250`, `run1_bobContribute750` and `run1_aliceOverCap500` (`apps/web/src/data/bsc-testnet.json:91` and following, and the same keys in the contracts copy). The web app bundles this file. `README.md:22` says "No per-wallet amount was published". The over-cap label also shows that a contribution was refused, which decision D5 says an observer cannot tell.
- **Failure scenario:** A judge opens the proof page's data file or the list of explorer links and reads both contributions and the refusal in plain text. The planned leak-check script scans only on-chain data, so it still passes. Phase 5 then repeats the pattern by committing `amounts.private.json`.
- **Evidence:** `bsc-testnet.json:91` and `:122`; `README.md:22`; Phase 5 evidence layout.
- **Suggested fix:** Rename the keys (for example to `run1_aliceContribute`) in both copies, and confirm they match with `cmp`. Keep plain amounts out of the shipped bundle. Extend the leak check to scan the repository and the built `dist/` for the known amounts.

## Finding 7: The whole plan rests on one person, one laptop, and work that is not committed
- **Severity:** High
- **Location:** `plan.md` open question 5 ("Who are X and Y?") and Staffing. Phase 5 review checklist ("person who did not write them"). Phase 6 step 4 and the success criterion "signed off by a second person". The Phase 7 schedule. Phase 8's unresolved question, "Who hosts the keeper, and with which key?"
- **Flaw:** `git shortlog` shows one author and one commit (18 Dec). 52 paths are uncommitted, 21 of them untracked, including `README.md`, `Proof.tsx`, `proof-ledger.ts`, `docs/gas-table.md`, `contracts/test/gas/` and `scripts/gas-table.sh`. The plan requires an independent contract reviewer (`phase-05:14,73`) and a second sign-off (`phase-06:67,76`). It also keeps Phase 7 on X's days alongside Phase 5, and the keeper's host and key are not decided.
- **Failure scenario:** If X and Y are the same person, the 7–8 Jan independent review cannot happen, the Phase 6 sign-off is not real, and 6–11 Jan has to hold the review, the evidence runs and possibly Phase 7 at once. If the one laptop is lost or broken before a push, the proof page, the README and the gas evidence are lost with it. The Sourcify note says the bytecode "matches the repository source", but that source is not reliably on the public repository.
- **Evidence:** `git shortlog -sne` shows 1 author; `git status --porcelain` shows 52 paths; `plan.md:185`; `phase-05:73`; `phase-06:67,76`.
- **Suggested fix:** Answer open question 5 now. If the team is one person, name an outside reviewer or stop calling the review independent. Commit and push today. Close Phase 7 now. Name who hosts the keeper and where its key is stored.

## Finding 8: A Zama outage during evidence week has no real recovery path
- **Severity:** Medium
- **Location:** Phase 5 risk "Zama's testnet or Flap's Portal is down on the evidence day". Architecture, "One case has no exit".
- **Flaw:** The planned response is "try again on 10 or 11 Jan". But a raise that stalls after `finalize` stays stuck permanently. `launch()` and `abortLaunch()` both revert with `QuoteNotUnwrapped` until the unwrap completes (`ConfidentialCrowdLauncher.sol:392, 469`), and the wrapper has no way to cancel it (`docs/audit-phase3.md:147`). That raise cannot be retried, so a new one must start from scratch with wallets funded again, while the 24-hour abort run competes for the same days. Each launcher fixes the FHE coprocessor addresses when it is created (`:243-244`), and so does the factory (`ConfidentialCrowdLauncherFactory.sol:49-55`). If Zama moves its testnet addresses, a redeploy after the freeze is needed. Every test, including the fork suites, uses hand-written FHE mocks (`FlapLaunchForkBase.sol:22`), so the HCU cost of a five-wallet run has never been measured.
- **Failure scenario:** On 9 Jan the KMS stalls after run 1's `finalize`. The five wallets' funds are stranded in a launcher that stays `Unwrapping` forever, on video. Run 3, started on 8 Jan, waits on the same service. By 11 Jan there is no complete five-wallet run, and the video falls back to the two-wallet run, which leaks each amount by subtraction.
- **Evidence:** `ConfidentialCrowdLauncher.sol:392, 469`; `docs/audit-phase3.md:147`; `docs/mainnet-readiness.md:19`; Phase 5 risk table.
- **Suggested fix:** Do a full rehearsal of the five-wallet run before 4 Jan. Record runs 1 and 3 on different days, starting run 3 by 6 Jan. Keep a set of spare wallets funded in advance. Measure HCU once on Zama's `@fhevm/forge` stack. Write the fallback down: the 18 Dec two-wallet run, labelled as such on `/proof`.

## Flows traced

1. **FAILED.** "The keeper drives the raise from Open to Launched" (Phase 8; `docs/keeper.md:3`). `keeper.ts:269-276` sends `launch()` with 6M gas, but it needs 7.87M, and `send` (`:155-159`) does not notice the revert.
2. **FAILED.** "After 24 hours without a launch it calls `abortLaunch`" (`phase-03:82`). The `catch` at `keeper.ts:277` is never reached for an on-chain revert, and the loop at `:513-521` repeats forever.
3. **PARTIAL.** "After 24h anyone can abort" (plan deliverable 3). `ConfidentialCrowdLauncher.sol:462-477` works only once the quote has arrived (`:469`). There is no exit from `Unwrapping` before that.
4. **FAILED.** "`minRaise` is checked at `initialize` against the floor plus 30%" (`phase-03:54`). `:230` checks only that the values are non-zero and in order.
5. **PARTIAL.** Abort "verified in both fork suites". `FlapLaunchForkBase.sol:381-399` never calls `launch()` and uses mocked FHE.
6. **CONFIRMED.** The hard-cap accept-or-refuse oracle, traced through `:300-320`, `:328-331` and `:336`.
7. **CONFIRMED.** Only Flap's Guardian can upgrade the beacon (`ConfidentialCrowdLauncherFactory.sol:129`), and the creator or the Guardian can set the auditor before the first contribution (`ConfidentialCrowdLauncher.sol:287-289`).
8. **CONFIRMED.** Source citations (`:112-114`, `:282`, `:559`, `:615`, `:651`), the two-wallet run of 1,250 and 750, the 11 Sourcify matches, and the use of hand-written mocks.

Status: DONE_WITH_CONCERNS
Summary: Found 8 failure modes. The most serious is that the keeper can neither launch nor abort a raise (its 6M gas cap is below the 7.87M needed, and it does not check for reverted receipts), so the plan's automation claims are false today.
Concerns/Blockers: Flap's live floor value and Zama's current testnet addresses were not checked, because network calls were not allowed. Viem's behaviour was checked against the installed `viem@2.58.13`.
