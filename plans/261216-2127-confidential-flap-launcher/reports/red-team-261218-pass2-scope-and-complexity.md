# Red team, 18 Dec 2026, second pass: scope and complexity, with contract verification

Reviewer perspective: Scope & Complexity Critic, acting as Contract Verifier. This was a read-only pass over `plan.md`, `architecture.md` and Phases 1-9. I checked the claims against the source. No builds, tests or network calls were run. The 15 findings from the first pass (`plan.md` "Red Team Review, Session 2026-12-18") are not repeated here. This pass looks at the work that today's application added.

**Outcome.** Every task added today came from the red team. None was ratified by the owner: Validation Session 3 records "Questions asked: 0" and "Confirmed Decisions: None" (`plan.md:477`, `:534`). Some of these tasks are needed to keep the submission honest:
- the wording fixes;
- the key rename;
- the keeper gas and receipt fix;
- the zero-tip default;
- the abort-run recipe.

Several others are gold plating, duplicate other work, or rest on a false claim. The pre-freeze work is now packed into 29 Dec-3 Jan, and that window cannot hold it.

## Tasks added today, judged

| Task | Where | Judge-visible by 15 Jan? | Verdict |
|---|---|---|---|
| Wording: encrypted cap, oracle, failed-raise total, auditor, relayer tip | Phase 9 todo `:86-89` | Yes, as an honesty claim | Keep |
| Rename the four amount-named keys and correct `README.md:22` | Phase 9 `:90` | Yes | Keep. The consumer list is incomplete (Finding 2) |
| Stricter `problems()` | Phase 9 `:91` | No | Duplicate (Finding 6) |
| HCU count on paper | Phase 9 `:92` | Marginal: a mainnet-readiness note | Question for the owner. Cut it first if time runs short |
| `docs/flap-pre-audit-checks.md` or reword "9/9" | Phase 9 `:93` | Either option is invisible if done right | Take the reword: it costs minutes. The document is gold plating |
| Correct `docs/keeper.md:14` and `docs/gas-table.md:62` | Phase 9 `:94` | Yes | Keep |
| Create page: floor + 30% refusal | Phase 4 `:28` | Low: a judge rarely creates a raise below the floor | Question for the owner. The floor may not be readable (`plan.md:495`) |
| Create page: warning on the cap ratio | Phase 4 `:29` | Low. It is cheap | Keep as copy only |
| Relayed claim: zero tip by default, with a warning | Phase 4 `:30` | Yes | Keep |
| Keeper and web app share one decision | Phase 4 `:60`, Phase 5 step 4, Phase 8 item 1 | No | Rests on a false claim (Finding 1) |
| Three adversary demonstration scripts | Phase 5 `:25` | Partly | (b) duplicates a Phase 9 unit test. (a) and (c) constrain run 1 (Finding 5) |
| Abort run below the floor on the frozen deployment | Phase 5 `:26` | Yes | Keep |
| Run tooling: N wallets, refund and abort modes, writes both copies of the record | Phase 5 `:27` | Needed for the runs | Keep the modes. The write target is undefined (Finding 4) |
| Leak check also scans the repository and `dist/` | Phase 5 `:23` | It is the wrong tool for the job | Contradicts the committed `amounts.private.json` (Finding 3) |
| Dress rehearsal before 4 Jan | Phase 5 step 2 | Indirectly | Merge it with the Phase 8 keeper raise (Finding 4) |
| Review moved to 29 Dec-2 Jan | Phase 5 step 1 | Yes | Keep. It now falls after the 28 Dec contract-change decision (Finding 7) |
| Judge guide per track, also in the README | Phase 6 `:19` | Yes, once | Duplicates `/proof` and the Phase 6 criterion mapping (Finding 8) |
| Real-person video, Flap-page screenshots, three questions to the organisers | Phase 6 `:20-22` | Yes | Keep |

## Finding 1: The "keeper and web app decide differently" claim is false, and three phases own the fix
- **Severity:** High
- **Location:** Phase 4 "Related Code Files" (`phase-04:60`); Phase 5 "Implementation Steps" step 4 (`phase-05:82`); Phase 8 requirement 1 (`phase-08:30`); `plan.md` red-team row 15.
- **Flaw:** The plan says the two modules "decide the abort case differently (`post-deadline-steps.ts:90`, `keeper-decision.ts:51`)". The source gates abort the same way in both. Both wait until the unwrapped quote has arrived, then allow abort after the delay:
  - **Keeper.** It sets `unwrapArrived = balance >= revealedTotal * rate` (`scripts/keeper.ts:200`), returns `finalizeUnwrap` while that is false (`keeper-decision.ts:50`), and then returns `launch` with `abortIfFails: now >= finalizedAt + abortLaunchDelay` (`:51`).
  - **Web app.** It computes `canAbortLaunch = finalizedAt > 0 && now >= finalizedAt + abortDelay && underlyingBal >= neededWei` (`post-deadline-steps.ts:83-90`) and returns `finalize-unwrap` while `underlyingBal < neededWei` (`:91-99`).

  The only real difference is how each side acts. The keeper tries `launch` and aborts on failure. The web app offers abort as a button. That difference is fine.

  The real keeper defect is the 6,000,000 gas limit and the unchecked receipt (`keeper.ts:275`, `:155-159`). The first pass recorded it correctly.
- **Failure scenario:** One person spends a day of the overloaded 29 Dec-3 Jan window three times:
  - merging two modules that already agree (Phase 8, by 30 Dec);
  - writing a fixture comparison (Phase 5, 6 Jan);
  - re-checking it (Phase 4).

  A merge that moves `post-deadline-steps.ts` into `scripts/` also changes the web app's import graph three weeks before the deadline.
- **Evidence:** `keeper.ts:200`; `keeper-decision.ts:49-51`; `post-deadline-steps.ts:83-99`; `phase-04:60` "the two decide the abort case differently".
- **Suggested fix:** Correct the sentence in Phase 4, Phase 5 step 4, Phase 8 requirement 1 and red-team row 15. Keep only the gas and receipt repair, with its test. Delete the "share one decision" work.

## Finding 2: The key rename misses consumers (Contract Verifier: FAILED)
- **Severity:** High
- **Location:** Phase 9 todo "Rename the four transaction keys" (`phase-09:90`); risk row `phase-09:105`.
- **Flaw:** Phase 9 lists four places to change: both copies of the record, `scripts/e2e-testnet.ts` and `proof-ledger.ts`. The keys and the amounts have 13 consumers:
  1. `apps/web/src/data/bsc-testnet.json:91-93,108` (`txHashes`) and **`:122-124,139` (`gasUsed`, the same key names)**
  2. `contracts/deployments/bsc-testnet.json:91-93,108,122-124,139`
  3. `scripts/e2e-testnet.ts:353,366,379,678`
  4. `apps/web/src/lib/proof-ledger.ts:50`
  5. **`apps/web/src/pages/Sandbox.tsx:22`**: `DEPLOYMENTS.cipherraise.livePhase3E2E.txHashes.run1_aliceOverCap500` is a typed property read. It is not listed, and renaming the key breaks `pnpm typecheck`.
  6. **`apps/web/src/lib/sandbox-money.ts:34-36`**: `ALICE_IN = 1250`, `BOB_IN = 750`, with the comment "taken from the verified run: its transactions are named for Alice's 1,250 and Bob's 750". The shipped Judge Sandbox renders the real run amounts (`CHIPS.aliceIn`, `bobIn`, `:45-46`). Renaming the keys does nothing about this. It has four importers: `FlowNodeBody.tsx`, `ContractFlowDemo.tsx`, `FlowFocus.tsx` and `FlowDiagram.tsx`, plus `lib/sandbox-contract-flow.ts`.
  7. **`apps/web/e2e/flow.spec.ts:50`** asserts on "750".
  8. `apps/web/tests/proof-ledger.test.ts:7,17` reads the keys through `PROOF_SPECS`.
  9. `README.md:22`, the false sentence, which is already listed.
  10. `apps/web/src/components/HomeSections.tsx:136` reads `run1_launch`. It is not renamed and is shown only for completeness.
  11. `scripts/keeper.ts:19` and `scripts/keeper.Dockerfile:21` read the whole file. They are unaffected by the rename.
  12. `spike/f2-zama-round-trip/run-live.ts`, `docs/gas-table.md:38` and `contracts/test/gas/GasByWalletCount.t.sol:12` refer to the file. They are unaffected.
  13. `apps/web/src/lib/contracts.ts:1` imports it. It is unaffected.
- **Failure scenario:**
  - Someone renames the four keys as listed. `Sandbox.tsx:22` fails to compile, and the 12 Jan app freeze is at risk.
  - If someone patches only the compile error, `/sandbox` still shows "Alice 1,250 / Bob 750" next to a link to the live transaction. A judge sees the exact leak the rename was meant to remove.
  - A rename that misses the `gasUsed` map leaves four amount-named keys in the shipped JSON.
- **Evidence:** as listed above, from `grep` across the repository with `node_modules`, `.git` and `dist` excluded.
- **Suggested fix:** Rewrite the todo with the full list: both the `txHashes` and `gasUsed` maps in both copies, `Sandbox.tsx:22`, `sandbox-money.ts:34-36` (use illustrative amounts labelled as such, or read the per-wallet amounts from nowhere), `flow.spec.ts:50`, `e2e-testnet.ts` and `proof-ledger.ts:50`. Then run typecheck, the unit tests and `cmp`.

## Finding 3: The repository leak scan contradicts the plan's own committed amounts file and has no workable match rule
- **Severity:** High
- **Location:** Phase 5 requirement 3 (`phase-05:23`); "Evidence layout" (`phase-05:41-42`); step 2 (`:80`); success criterion `:93`; `plan.md:188`.
- **Flaw:**
  - **The plan commits the amounts it scans for.** The scan looks for the known amounts in the repository and `apps/web/dist/`. The same phase commits `evidence/testnet-run-N/amounts.private.json` after the run (`phase-05:41-42`: "Git-ignored during the run, committed after it"). Either the scan fails on the plan's own file, or the file is excluded and the five-wallet run's amounts are published in the public repository. That is the leak the key rename removes. The first pass raised this (failure-mode report, Finding 6: "Phase 5 then repeats the pattern by committing `amounts.private.json`"), but `plan.md` row 5's disposition and Phase 5 never addressed it.
  - **There is no match rule.** The 18 Dec amounts are 100, 500, 750 and 1250. The value "100" appears in `ContributeSteps.tsx:22` and `Wallet.tsx:32` (default inputs), and the gas table has "100 wallets". A minified bundle is full of such numbers. "In key names, file names and fixtures" is not something a script can decide from minified JS.
  - **The real leaks are a short list.** It is Finding 2's list. A generic scanner is a larger tool built to find a list that is already known.
- **Failure scenario:** On 3 Jan the scanner reports hundreds of hits on "100" in `dist/`. Either half a day goes into heuristics, or the repository part is quietly dropped. On 10 Jan `amounts.private.json` is committed, and the README's "no per-wallet amount published" claim is false again.
- **Evidence:** `phase-05:23`, `phase-05:41-42`; `reports/red-team-261218-failure-mode-analyst.md:49`; `apps/web/src/components/ContributeSteps.tsx:22`; `apps/web/src/pages/Wallet.tsx:32`.
- **Suggested fix:**
  - Keep the chain scan.
  - Replace the repository and `dist/` scan with a fixed check: assert that none of the known key names, and no `ALICE_IN`/`BOB_IN`-style constants, exist (one `grep` in CI).
  - Never commit `amounts.private.json`. Keep it in the host's secret store and commit only a salted hash, so the leak check is reproducible on request without publishing the amounts.

## Finding 4: The run tool "writes both copies of the record" without saying where, and the extra live raises exceed the stated fund reserve
- **Severity:** Medium
- **Location:** Phase 5 requirement 7 (`phase-05:27`), step 2 (`:80`), step 6 (`:84`), risk row `:110`; Phase 8 schedule (`phase-08:51`).
- **Flaw:**
  - **No write target.** `/proof` reads only `DEPLOYMENTS.cipherraise.livePhase3E2E.txHashes` (`apps/web/src/pages/Proof.tsx:5`), and `buildProofRows` takes a single map (`proof-ledger.ts:171-175`). The plan names keys (`evidence5w_*`) but no section:
    - Writing the runs into `livePhase3E2E` labels the 6-11 Jan runs as Phase 3 evidence.
    - Writing them into a new section changes the `buildProofRows`/`Proof.tsx` interface, which no phase lists.
  - **Two writers.** Phase 5 step 6 also edits the record by hand on 10 Jan. That gives two writers of the same file.
  - **Stale keeper image.** `keeper.Dockerfile:21` copies the web copy at image build time, so a keeper image built before the runs carries a stale record.
  - **The tool is large.** `scripts/e2e-testnet.ts` is 798 lines. N wallets plus refund and abort modes plus the record writer is a rewrite due 3 Jan.
  - **Funds.** Before 4 Jan the plan now needs three live raises that are not evidence:
    - the Phase 8 keeper raise with an auditor (by 3 Jan);
    - the dress rehearsal of the five-wallet run (by 3 Jan);
    - the leak check tested against a "deliberately leaky dummy contract", a new deployment.

    These come on top of the three recorded runs. The only funds row keeps "a reserve from Phase 1 for exactly two full runs" (`phase-05:110`).
- **Failure scenario:** On 7 Jan run 1 lands under keys `/proof` never reads, so its rows stay "not yet proven". Or testnet BNB runs out on the dress rehearsal and run 1 has no spare wallets.
- **Evidence:** `Proof.tsx:5`; `proof-ledger.ts:171-182`; `keeper.Dockerfile:21`; `wc -l scripts/e2e-testnet.ts` = 798; `phase-05:110`; `phase-08:51`.
- **Suggested fix:**
  - Have the run tool write only `evidence/<run>/transactions.json`. Phase 5 step 6 then merges that into the record once, into a named `evidence` section, and `buildProofRows` takes a second map. List this as an interface change.
  - Make the Phase 8 keeper-and-auditor raise double as the dress rehearsal: one raise, not two.
  - Test the leak check against a fixture transaction log, not a new contract.

## Finding 5: The adversary demonstrations duplicate a Phase 9 test and silently fix run 1's configuration
- **Severity:** Medium
- **Location:** Phase 5 requirement 5 (`phase-05:25`), success criterion `:94`; Phase 9 todo `:87`; Phase 4 `:30`.
- **Flaw:**
  - **Demo (b) is already a test.** The hard-cap probe is a unit test in Phase 9 ("Add a unit test that shows it", `phase-09:87`, due 2 Jan). Phase 5 adds the same demonstration as a script, which is the same work twice.
  - **Demos (a) and (c) are arithmetic.** They follow from public formulas (`ShareMath.sol:71-73`, share = contribution × reserved / total). To show them "working" on the live run, run 1 must use a non-zero relayer tip and name an auditor. Phase 4 meanwhile makes the zero tip the app default (`phase-04:30`). So the recorded run either deviates from the app's defaults, or (a) and (c) need extra live transactions on the frozen deployment, from a funded relayer and auditor.
- **Failure scenario:** On 8 Jan run 1 is recorded through the hosted app with its zero-tip default. Demo (a) then has no tip to decrypt and needs another relayed claim, or it is dropped and its success criterion stays unticked.
- **Evidence:** `phase-05:25`, `:94`; `phase-09:87`; `phase-04:30`; `plan.md:58`.
- **Suggested fix:**
  - Keep (b) as the Phase 9 unit test only.
  - Make (a) and (c) unit tests or a short worked example in `docs/limits.md`, using the 18 Dec run 1, which already used 200 bps (`plan.md:272`).
  - Question for the owner: is a live demonstration of our own leaks worth a funded relayer and auditor during the runs?

## Finding 6: A stricter `problems()` duplicates an existing test and cannot be done inside `problems()`
- **Severity:** Medium
- **Location:** Phase 9 todo (`phase-09:91`); risk row `:105` ("the stricter `problems()` check exists to catch that").
- **Flaw:**
  - **The test already does it.** `apps/web/tests/proof-ledger.test.ts:13-20` fails when any key a testnet row cites is missing from the record. That is the protection the risk row asks for, and it runs today.
  - **The data is gone before `problems()` runs.** `problems()` receives `ProofRow[]`, and `buildProofRows` has already filtered out missing keys (`proof-ledger.ts:182`). `problems()` cannot know a key was missing without a change to the `ProofRow` shape or to `buildProofRows`.
  - **Caller count for `problems()`: 5, all tests** (`proof-ledger.test.ts:10,26,35,44,49`). There is no runtime caller.
- **Failure scenario:** Someone changes the `ProofRow` interface and two test expectations to get protection that already exists.
- **Evidence:** `proof-ledger.test.ts:13-20`; `proof-ledger.ts:171-182`, `:201-214`.
- **Suggested fix:** Delete the todo and cite the existing test in risk row `:105`.

## Finding 7: The pre-freeze work is packed into six days, and the contract review now runs after the contract-change decision
- **Severity:** High
- **Location:** `plan.md` "Schedule" (`:127`, `:130-131`) and "Contract-change decision" (`:135`); Phase 5 steps 1-2 (`phase-05:79-80`); Phase 4 `:28-30`; Phase 8 schedule (`phase-08:51`); Phase 9 schedule (`phase-09:50`).
- **Flaw:** The arithmetic below uses the plan's own frontmatter figures. My own estimates are marked "est".

  | Work | Plan's figure | Before 4 Jan | Dated window |
  |---|---|---|---|
  | Phase 5 | "about 9d" (`phase-05:6`) | Contract review 5d (29 Dec-2 Jan) and run tooling, leak check, inference tests and rehearsal (29 Dec-3 Jan, est. 4d) | 29 Dec-3 Jan |
  | Phase 4 | "10d half time" = 5d (`phase-04:6`) | About 3d, including the three tasks added today, due 2 Jan | 29 Dec-3 Jan |
  | Phase 9 disclosures | "about 2d" (`phase-09:6`) | 2d | Due 2 Jan |
  | Phase 8 keeper repair and live raise | Not costed (est. 1.5d) | 1.5d | Repair by 30 Dec, live raise by 3 Jan |

  Before 4 Jan that is about 15.5 person-days, of which about 13 are dated inside **29 Dec-3 Jan, 6 calendar days including 1 Jan**, for one person. Only the Phase 9 disclosures and the keeper repair can start in 18-28 Dec, which is 11 days with about 3.5 days of dated work.

  After the freeze, 4-12 Jan is 9 calendar days. It holds:
  - Phase 5 runs, checks, threat model, README and CI: est. 4d.
  - The rest of Phase 4 (claim and sandbox polish, hosting, stranger test): est. 2d.
  - The start of Phase 6 ("5d part time" = 2.5d, of which about 1d falls by 12 Jan).

  That is about 7d in 9 days, and the abort run's 24-hour wait cannot be compressed. Optional Phase 7 ("5d", 6-11 Jan) does not fit at all.

  Overall, 18 Dec-12 Jan holds about 22.5 person-days of work in about 21 working days (26 calendar days less the 24-25 Dec and 1 Jan holidays). That is already over capacity before any slip. The 29 Dec-3 Jan window is overloaded about two to one.

  **Sequencing defect.** The contract-change decision is proposed for 28 Dec (`plan.md:135`), but the contract review that could find more contract-level leaks runs 29 Dec-2 Jan (`phase-05:79`). A review finding on 31 Dec that needs a contract change then has only 4 days for the change, the redeploy, re-verification, a new gas table and re-recorded runs.
- **Failure scenario:** On 2 Jan the review is half done, the run tool is unfinished and the Create-page tasks are open. The freeze passes with the review declared complete, or the 6 Jan abort run starts without tooling.
- **Evidence:** the frontmatter lines cited above; `plan.md:127`, `:130-131`, `:135`; `phase-05:79-80`.
- **Suggested fix:**
  - Move the contract review to 19-27 Dec, so it comes before the 28 Dec decision, and start the run tooling in 22-28 Dec.
  - Questions to the owner, in this order, before cutting anything:
    1. the repository and `dist/` leak scan (Finding 3);
    2. the stricter `problems()` (Finding 6);
    3. the shared-decision work (Finding 1);
    4. the live adversary scripts (Finding 5);
    5. the separate dress rehearsal (Finding 4);
    6. `docs/flap-pre-audit-checks.md` (take the reword);
    7. the paper HCU count;
    8. the floor-plus-30% Create check (the floor may not be readable, `plan.md:495`).
  - Record the result as a decision. Phase 7 should be declared infeasible on capacity grounds at the 5 Jan checkpoint, as the owner's decision rule already allows.

## Finding 8: The limits text must now be kept in sync across eight surfaces, and the judge guide repeats `/proof`
- **Severity:** Medium
- **Location:** Phase 5 requirement 8 and files (`phase-05:28`, `:72`: `docs/threat-model.md` and `docs/limits.md`); Phase 9 todo `:86-89` (Visibility page, README, `TrustAssumptions.tsx`); Phase 6 `:19` (judge guide "at the top of each write-up and in the README", with "the limit that applies"); Phase 8 item 5 (`docs/mainnet-readiness.md`).
- **Flaw:** Each of the five limits found by the red team must be written, and kept identical, in:
  - `README.md` "What stays public" (`:7`) and "Limits" (`:68`);
  - `apps/web/src/pages/Visible.tsx`;
  - `TrustAssumptions.tsx`;
  - `docs/mainnet-readiness.md` sections 2-3;
  - the new `docs/threat-model.md`;
  - the new `docs/limits.md`;
  - two judge guides, plus a third copy in the README;
  - `architecture.md`.

  The judge guide's criterion → evidence → limit table is the same mapping that `/proof` (claim → evidence → label) and the existing Phase 6 criterion "maps every track criterion to a file, a transaction or a script" (`phase-06:79`) already provide. Phase 6's own risk row (`phase-06:93`) shows drift is expected: it greps drafts for four disproved phrases.
- **Failure scenario:** A contract-change decision on 28 Dec, for example binding the relayer, changes one limit. Five of the eight copies are updated, and a judge reads a limit in the README that the Visibility page says is fixed.
- **Evidence:** the files and lines cited above.
- **Suggested fix:**
  - Make `docs/limits.md` the only place the limits are written. The README, the Visibility page and the write-ups link to it, or quote it through one generated snippet.
  - Merge `docs/threat-model.md` into the same file, or link one to the other.
  - The judge guide is one table per track that links `/proof` rows. Do not put a third copy in the README.

## Interfaces checked

- **Amount-named keys in `bsc-testnet.json`: FAILED.** 13 consumers, listed in Finding 2. Phase 9 lists 4. The missing ones are `Sandbox.tsx:22` (breaks typecheck), the `gasUsed` map (`:122-124,139` in both copies), `sandbox-money.ts:34-36` (shipped plain amounts) and `flow.spec.ts:50`.
- **Run tool writing both copies of the record: FAILED.** No target section is defined. `Proof.tsx:5` and `buildProofRows` (`proof-ledger.ts:171`) read only `livePhase3E2E.txHashes`. A second writer exists (Phase 5 step 6). `keeper.Dockerfile:21` snapshots the record at image build.
- **Stricter `problems()`: not compatible as written.** It needs a `ProofRow` shape change, because missing keys are dropped at `proof-ledger.ts:182`. There are 5 callers, all in `proof-ledger.test.ts`. The behaviour is already covered by `proof-ledger.test.ts:13-20`.
- **Keeper ↔ web post-deadline decision: compatible today.** Both gate abort on the unwrap having arrived and on time (`keeper.ts:200`, `keeper-decision.ts:49-51`, `post-deadline-steps.ts:83-99`). The plan's "differ" claim is false.

## Status

Status: DONE_WITH_CONCERNS
Summary: 8 findings: 4 High (a false keeper/web divergence that three phases plan to fix; a key rename that misses `Sandbox.tsx` and the Sandbox's hard-coded 1,250 and 750; a repository leak scan that contradicts the committed amounts file; 29 Dec-3 Jan overloaded about two to one, with the contract review after the contract-change decision) and 4 Medium.
Concerns/Blockers: none of today's additions has owner approval. The effort figures for Phase 8's remaining work and for the split of Phase 5 are my estimates, marked "est".
