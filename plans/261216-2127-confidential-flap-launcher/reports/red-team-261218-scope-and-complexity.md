# Red team, 18 Dec 2026: scope and complexity, with contract verification

Reviewer perspective: Scope & Complexity Critic, acting as Contract Verifier. Read-only review of `plan.md`, `architecture.md`, `phase-01` to `phase-09` and `reports/researcher-261218-all-tracks-rivals-novelty-and-first-prize-review.md`, with each claim checked against the codebase. No tests or builds were run.

The plan's biggest problem is that its own dates disagree. There are three different contract freeze dates and a redeploy scheduled after the freeze. Second, the deployment-record interface that both `/proof` and the evidence runs rely on has never been reconciled. Third, the plan and the shipped app still say the caps are encrypted, which the source contradicts. Most of the plan's status markers no longer match its phase files.

## Finding 1: Three different freeze dates, and a redeploy after the freeze
- **Severity:** Critical
- **Location:** Phase 5 "Implementation Steps" step 3; Phase 9 "Schedule"; Phase 8 item 6; plan.md "Schedule"
- **Flaw:**
  - Phase 9 freezes contracts on 4 Jan and says "A redeploy after 4 Jan would invalidate recorded evidence runs, so there is no later window" (phase-09:48-50).
  - Phase 8 requires any new factory "before Phase 5 evidence runs start on 6 Jan" (phase-08:35, :52).
  - Phase 5 step 3 still says "**8 Jan.** Redeploy the final contracts to BSC testnet; verify on the explorer; update the deployments file and the app" (phase-05:74).
  - Phase 5 starts the 24-hour abort run "on 8 Jan" (phase-05:75), which is the same day as that redeploy.
  - plan.md:118 and phase-05:77 give a third date, a "code freeze 12 Jan".
- **Failure scenario:** If X follows Phase 5 and redeploys on 8 Jan:
  - Every Sourcify link already recorded in `cipherraise.verification` points at stale addresses (apps/web/src/data/bsc-testnet.json:145-174).
  - Every run1/run2 hash cited on `/proof` (apps/web/src/lib/proof-ledger.ts:41-92) refers to the old factory.
  - The gas table no longer describes the deployed contracts.
  - The abort run started that morning runs on the factory being replaced.

  If X follows Phase 9 instead, Phase 5 step 3 is dead text that a fresh agent will still execute.
- **Evidence:** phase-05:74 "8 Jan. Redeploy the final contracts"; phase-09:50 "no later window"; plan.md:118 "code freeze 12 Jan"; phase-05:100 rollback "if the final redeploy on 8 Jan misbehaves".
- **Suggested fix:** Pick one date (4 Jan) for the contract freeze. Rewrite Phase 5 step 3 as "re-check verification and the deployment record on the 4 Jan contracts, no redeploy". Rename the 12 Jan date "app/docs freeze".

## Finding 2: The deployment-record interface has unlisted consumers, no writer, and no path for Phase 5 evidence to reach `/proof`
- **Severity:** High
- **Location:** plan.md "Validation Log (Session 2) → Other role findings" (Contract Verifier); Phase 9 requirement 4; Phase 5 "Architecture → Evidence layout"
- **Flaw:** plan.md:328 says `bsc-testnet.json` has "five consumers" and marks the check passed. The real list has ten entries:
  1. apps/web/src/lib/contracts.ts:1
  2. scripts/keeper.ts:19
  3. scripts/keeper.Dockerfile:21
  4. scripts/e2e-testnet.ts:170 (contracts copy)
  5. docs/keeper.md:64
  6. **spike/f2-zama-round-trip/run-live.ts:105** (contracts copy, not listed)
  7. **apps/web/tests/proof-ledger.test.ts:6,17** (asserts every `run1_*`/`run2_*` key exists, not listed)
  8. **apps/web/src/lib/proof-ledger.ts:41-92** (key names, through the Proof page, not listed)
  9. **README.md:32,36** (not listed)
  10. **docs/gas-table.md:38** (not listed)

  Nothing writes the file:
  - `e2e-testnet.ts` only prints a summary (`console.log(JSON.stringify(summary…))`, scripts/e2e-testnet.ts:784).
  - `contracts/script/Deploy.s.sol` has no JSON write.
  - Both copies are therefore edited by hand.

  Phase 5 stores its runs in a different format, `evidence/testnet-run-N/transactions.md` and `addresses.json` (phase-05:33-42). Phase 9 requirement 4 says `/proof` data "comes from `bsc-testnet.json` and the evidence folders" (phase-09:33), but no code reads the evidence folders. The names also collide: the existing `run1` (Phase 3) and Phase 5's `testnet-run-1` both exist.
- **Failure scenario:** After the five-wallet run on 9 Jan, the `/proof` rows "A live raise with more than two wallets", "No amount appears…" and "A wallet that is not the contributor cannot decrypt…" (proof-ledger.ts:123-153) stay "open". No phase owns moving them to "testnet" and no reader exists. Judges see the strongest new evidence listed as unproven. If someone renames or replaces the `run1_*` keys during a hand sync, `proof-ledger.test.ts:17` fails.
- **Evidence:** plan.md:328 "five consumers … no consumer breaks"; phase-09:33; proof-ledger.ts:148-153; e2e-testnet.ts:784.
- **Suggested fix:**
  - Status for this interface: FAILED (five consumers missing from the list).
  - Give Phase 5 a step, owned by Y on 9-10 Jan, that appends the new runs' keys to `txHashes` in both copies and flips the matching `PROOF_SPECS` rows.
  - Name the keys `evidence5w_*` to avoid the run1 collision.
  - Have `e2e-testnet.ts` write the summary to the contracts copy and copy it across, so the copies are not synced by hand.

## Finding 3: The cap oracle and the "encrypted cap" wording have no owning phase, and the false claim ships in the app
- **Severity:** High
- **Location:** plan.md "What we claim" (:49), "What we build" row 1 (:62), "Criteria mapping" (:132), "Success Criteria" (:143); Phase 2 overview (:14); architecture.md:163
- **Flaw:**
  - **The caps are public.** `minRaise`, `hardCap` and `walletCap` are `uint64 public` (contracts/src/ConfidentialCrowdLauncher.sol:112-114), so "encrypted per-wallet limit and hard cap" is false.
  - **Accept or refuse is an oracle.** The decision is `FHE.and(amount ≤ walletRoom, amount ≤ hardCap − totalRaised)` (:328-331), and the contributor is granted decryption of the result (:336). A wallet can therefore bisect the remaining room and recover the running total.
  - **The app repeats the false claim:** apps/web/src/pages/Visible.tsx:61 says "Encrypted per-wallet cap enforced homomorphically".
  - **The trust table contradicts the oracle:** apps/web/src/components/TrustAssumptions.tsx:9-10 says an onlooker "cannot: Read any wallet's contribution".
  - **Nothing discloses it:** "oracle", "bisect" and "remaining room" appear nowhere in README, docs/ or contracts/test (one unrelated hit in apps/web/src/lib/design-comparison.ts).
  - **A success criterion overclaims:** plan.md:143 says "an observer cannot tell it from an accepted one", which does not hold against the probing wallet itself.

  The research report's enhancements 2, 3 and 5 describe this correctly; I checked their line citations against source. No phase owns any of them.
- **Failure scenario:** A Zama judge opens the launcher on Sourcify, sees `uint64 public hardCap`, and then reads Visible.tsx's "encrypted cap". That undermines every other privacy claim. The research report says this risk directly.
- **Evidence:** as cited above.
- **Suggested fix:**
  - Put report enhancements 2, 3 and 5 into Phase 9 with a date before 4 Jan, because the oracle test touches `contracts/test/`.
  - Edit plan.md:49, :62, :132 and :143, phase-02:14, architecture.md:163 and Visible.tsx:61.
  - These are text plus one unit test; they do not change any contract interface.

## Finding 4: The owner's vesting decision was closed as no-go without the owner, and Phase 9 status contradicts plan.md
- **Severity:** High
- **Location:** Phase 9 "Todo"; plan.md "Phases" table and Session 2 "Action Items"
- **Flaw:**
  - The owner answered "Pull creator vesting or LP lock in now" (plan.md:349).
  - The vesting report recommends no-go and says the "owner may overrule" (reports/researcher-261218-creator-vesting-feasibility.md:5, :69).
  - Phase 9 nevertheless ticks "go or no-go recorded (24 Dec): no-go recommended" and "Vesting built and tested, or recorded as no-go" (phase-09:75, :79). Both were ticked on 18 Dec, against a 24 Dec gate.
  - Phase 9 is marked "Pending" in plan.md:108 and in its own frontmatter (phase-09:4), yet 7 of its 8 boxes are ticked.
  - plan.md:367-369 shows the README, vesting and verification action items unticked, while phase-09:73-75 shows them done.
- **Failure scenario:** On 4 Jan the freeze passes with vesting treated as decided. In practice no owner ever chose no-go, which reverses an explicit user decision without telling them. Separately, a lead reading plan.md would re-plan work that is already finished.
- **Evidence:** plan.md:108, :349, :367-369; phase-09:4, :73-80.
- **Suggested fix:** Untick phase-09:75 and :79 until the owner confirms no-go. Set the Phase 9 status to in-progress in both places and sync the action items. Question for the owner: do you accept the no-go given the +578 B and the redeploy cost?

## Finding 5: Phase 1 and the open questions are stale against what is on disk
- **Severity:** Medium
- **Location:** Phase 1 "Success Criteria" and "Related Code Files"; plan.md "Open questions" 7 and Session 2 "Unverified"
- **Flaw:**
  - Phase 1 is marked Done (plan.md:100, phase-01:4), but all 6 of its boxes are unticked (phase-01:79-84).
  - The required decision record `docs/decisions/2026-12-20-go-no-go.md` (phase-01:55) does not exist; `docs/decisions/` is absent.
  - plan.md:187, :323 and :391 say a plain transfer after the exemption window "is not recorded". spike/f3-tax-token-wrapper/NOTES.md:5 and :14-17 record exactly that: a fork test `test_F3_taxTokenPlainTransfersAndERC7984WrapperAfterExemptWindow`, run 7 days later, with 0 tax.
  - Phase 8 schedules item 5 for 3-8 Jan (phase-08:51) while its Outcome says it was built on 18 Dec (phase-08:89-97).
- **Failure scenario:** A fresh agent re-runs spike F3 or treats Phase 1's gate as unpassed. Time is spent re-proving facts the repository already holds.
- **Evidence:** as cited above.
- **Suggested fix:**
  - Tick the Phase 1 boxes against the spike NOTES and either write the decision record or mark it waived.
  - Close open question 7 citing the F3 test; say it ran on a fork, not live.
  - Retire Phase 8's schedule lines for items that are already built.

## Finding 6: Two separate post-deadline state machines, despite the plan saying "shared"
- **Severity:** Medium
- **Location:** Phase 4 "Related Code Files" (:56) and step 4 (:68); Phase 8 step 1 (:57)
- **Flaw:** Phase 4 specifies `apps/web/src/lib/post-deadline-steps.ts (shared with scripts/keeper.ts)`. The keeper actually imports `./keeper-decision.ts` (scripts/keeper.ts:16); only apps/web/src/pages/Raise.tsx:7 and apps/web/src/components/RaiseActions.tsx:2 import post-deadline-steps. The two disagree:
  - The web side allows `abortLaunch` only when `underlyingBal >= neededWei` (post-deadline-steps.ts:90).
  - The keeper decides `abortIfFails` from time alone (scripts/keeper-decision.ts:51).

  This breaks Phase 8's own rule, "one code path per raise state".
- **Failure scenario:** During evidence run 3, the abort path, the button and the keeper disagree about whether abort is allowed. The recorded run then depends on which one fired first.
- **Evidence:** as cited above.
- **Suggested fix:** Correct Phase 4's file note to match reality. Add a Phase 5 check that both decide the same action for each state fixture. Merging the two before 6 Jan is optional.

## Finding 7: Cost against value for the report's 14 enhancements
- **Severity:** Medium
- **Location:** Input report, §9 table (researcher-261218-all-tracks-rivals-novelty-and-first-prize-review.md:151-166) and §10 defaults
- **Flaw:** The report sends items 1-11 into the plan as a block (§10, :170). Judged item by item:

  **Worth it before 15 Jan:**
  - 2, 3 and 5 (Finding 3).
  - 7: two hours of screenshots.
  - 9: no cost.
  - 10: one message.
  - 11: already tracked in Phase 9 and blocked on an API key.

  **Already done or already planned (the report is stale):**
  - 1: the two-wallet line already exists on `/proof` (proof-ledger.ts:147-153), and the five-wallet run is already in Phase 5.
  - 4: duplicates Phase 6, which already "maps every track criterion to a file, a transaction or a script" (phase-06:25, :74).

  **Cost understated:**
  - 6 (HCU, "one day"): the tests run on hand-written mocks (contracts/test/mocks/FheMocks.sol), and no `@fhevm/forge` harness exists. A measured figure needs a new test stack before 4 Jan. A paper count from the cost table, labelled as such, is the proportionate version.

  **Gold plating:**
  - 8 (wrap rounding): half a day of UI that blurs only the wrap leak, which is already disclosed.
  - 13 (pro-rata redesign): rewrites contribution, claim and refund math 16 days before the freeze. It would invalidate run1, the Sourcify links and the unit suite, while disclosure plus a Create-page guideline (keep the wallet cap well below the hard cap) covers the same risk.

  **Owner decisions, raised as questions only:**
  - 12 is Phase 8 item 6, owner default no-go.
  - 14 is listed under "Not building".
  - Closing Phase 7 reverses Session 1 Q4.
- **Failure scenario:** Taking 6 at face value, or 8 or 13 at all, puts 1-3 days of unplanned work into the 18 Dec-4 Jan window. Phase 9 and Phase 8 items are already scheduled in that window, and X owns both.
- **Evidence:** as cited above.
- **Suggested fix:** Absorb 2, 3, 5, 7, 9 and 10 into Phase 9 or Phase 6. Record 1 and 4 as done or duplicate. Rescope 6 to a paper count. Drop 8 and 13. Ask the owner about 12, 14 and Phase 7 at the 5 Jan checkpoint.

## Finding 8: Success criteria and the five-wallet run disagree, and a "P1" criterion has no realistic owner
- **Severity:** Medium
- **Location:** plan.md "Success Criteria" (:140, :148); Phase 5 requirements (:18-19)
- **Flaw:**
  - plan.md:140 requires "at least three wallets", while Phase 5 requires five (phase-05:18, :81).
  - plan.md:148 and Phase 5 (:19, :82) require `evidence/fork-suite.txt` with "EIP-712 recipient-tamper / replay reverts" in the fork suite. The fork directory has only `FlapLaunchBSC.fork.t.sol`, `FlapLaunchBSCTestnet.fork.t.sol` and `FlapLaunchForkBase.sol`; EIP-712 tamper coverage lives in `contracts/test/unit/Eip712Claim.t.sol`.
  - No `evidence/` directory exists yet, and no step in Phase 5 produces `fork-suite.txt`.
- **Failure scenario:** On 11 Jan the fork-suite criterion cannot be ticked as written. Either someone writes new fork tests after the freeze, or the criterion is quietly dropped.
- **Evidence:** contents of `contracts/test/fork/` (three files listed above); plan.md:140 against phase-05:81.
- **Suggested fix:** Align plan.md:140 to five wallets. Reword the fork criterion to cite where the EIP-712 tamper tests actually live (unit suite). Add a Phase 5 step that writes the fork output into `evidence/fork-suite.txt`.

## Interfaces checked

- `bsc-testnet.json`, both copies: identical by `cmp`. Consumer list in plan.md:328: **FAILED**, 5 of 10 consumers missing (run-live.ts:105, proof-ledger.test.ts:6/17, proof-ledger.ts key names, README.md:32/36, gas-table.md:38). No writer exists.
- `PROOF_SPECS` tx-key contract (proof-ledger.ts ↔ `txHashes`): compatible today; **no migration path** for Phase 5 runs.
- Phase 5 `evidence/*` layout as a `/proof` input: **FAILED**, no reader for it.
- Post-deadline step logic (post-deadline-steps.ts ↔ keeper-decision.ts): **FAILED** against the "shared" claim (phase-04:56); two implementations whose abort rules differ.
- Launcher cap interface (`hardCap`/`walletCap` public, accept-or-refuse decryptable): source **contradicts** plan.md:49/62/132 and Visible.tsx:61.
- Report's citations to our code (ConfidentialCrowdLauncher.sol:282, :306, :328-331, :336-338, :559, :615, :651; TrustAssumptions auditor row; 11 Sourcify URLs): **verified**. Report enhancement 1's "proof-page line" is **already shipped**.

## Status

Status: DONE_WITH_CONCERNS
Summary: 8 findings. One Critical: the redeploy scheduled for 8 Jan contradicts the 4 Jan contract freeze. Four High: the deployment record's consumers are incompletely listed and it has no writer; the cap oracle and "encrypted cap" wording ship unowned; the vesting no-go was ticked without the owner; status drift between plan.md and Phase 9. Of the report's 14 enhancements, six are recommended (2, 3, 5, 7, 9, 10). Items 1 and 4 are already done or duplicated, 6 is under-costed, 8 and 13 are gold plating, and 12, 14 and closing Phase 7 are owner questions.
Concerns/Blockers: The research report changed on disk during the review. These verdicts use the current file, whose §9 matched what was read. No tests were run, so the "40/40" and fork pass counts in plan.md were taken at face value.
