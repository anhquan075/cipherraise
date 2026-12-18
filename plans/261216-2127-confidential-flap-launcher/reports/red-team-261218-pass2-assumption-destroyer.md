# Red team pass 2, 18 Dec 2026: Assumption Destroyer + Scope Auditor

Second pass, run after the first red team session and Validation Session 3. Findings that the first pass recorded and the plan already handles are not repeated. Every finding was checked by grep or read against the repository; no build, test, install or network call was made.

## Finding 1: "Every FHE transaction type has already succeeded on the live network" is false, and it is the only reason the compute limit was downgraded to a paper count
- **Severity:** High
- **Location:** plan.md, "Red Team Review, Session 2", sub-suggestions ("Measure HCU ... reduced to a count on paper"); Phase 9, Todo (paper HCU count); research report §7 "Compute budget" and §11 step 4
- **Flaw:** The live record has no transaction for `CrowdTaxVault.claimToWithSig` with a non-zero tip, `abortLaunch`, `abortStalledClose`, a refund after an abort, or an unwrap of a claimed `cTOKEN` share (the "convert back" step in deliverable 5). The vault's only live claim was `claimTo`, which takes the tip-zero short cut in `splitRelayerTip` (`ShareMath.sol:62-64`) and so never ran the 128-bit `FHE.mul` and `FHE.div` at `ShareMath.sol:71-72`. The tipped vault path adds those two 128-bit operations, a subtraction and a second confidential transfer (`CrowdTaxVault.sol:262-270`) on top of the vault payout calculation, which is the heaviest FHE path that has run live. A paper count cannot be checked against anything in the repository: the tests run on `FheMocks.sol`, which does not meter HCU, and a grep for "HCU" in `contracts/test` and `docs` finds nothing.
- **Failure scenario:** Phase 5 run 1 must include "an EIP-712 relayed claim" and "an encrypted `CrowdTaxVault` dividend claim" on the frozen deployment (phase-05:20). If the tipped vault relay exceeds the per-transaction or block HCU limit on 7 Jan, deliverable 8 fails three days after the 4 Jan freeze, and the plan allows no redeploy (plan.md:133). The paper count, labelled "not a freeze risk", will have said it fits.
- **Evidence:** `apps/web/src/data/bsc-testnet.json:82-111` (no `abortLaunch`, vault `claimToWithSig` or share-unwrap key; `run1_vaultAliceClaimTo` only); `ShareMath.sol:62-64,71-73`; `CrowdTaxVault.sol:262-270`; plan.md:291 "Every FHE transaction type has already succeeded on the live network"; phase-09:92.
- **Suggested fix:** Before 4 Jan, run each missing path once on the current deployment in the Phase 5 dress rehearsal: tipped vault `claimToWithSig`, `abortLaunch` and refund after it, and a share unwrap. Correct the sentence in plan.md and Phase 9 to name what has run live.

## Finding 2: Flap's floor, factory switch and creation pause are live admin settings, and the plan treats one 17 Dec reading as a constant
- **Severity:** High
- **Location:** Phase 5, Requirements (abort run, line 26); Phase 4, Requirements (floor check, line 28) and Risk table (line 99); plan.md "What we need" (Flap contact, line 95); plan.md open question 2
- **Flaw:** Flap's floor multiplier "is NOT snapshotted: it is read live" (`ILauncher.sol:8`, `LauncherBase.sol:28`). An enabled factory may have any multiplier including 0 (`IPortal.sol:226-230`). The plan asks Flap to enable our factory (plan.md:95; research §9 item 10). The abort run depends on the opposite: a raise whose total stays under Flap's floor at the moment of `launch()`. The Create-page fallback uses the 17 Dec fork figure, although the multiplier can be read through `launcherFactoryMultiplier(factory)` (`IPortal.sol:235`). Open question 2 counts "testnet does not require Flap to enable the factory" as resolved, but that rests on one fork run against Portal `v1.3.0` (`spike/f1-flap-launch/NOTES.md:9,21-23`). The interface says a disabled factory's `newLauncher` reverts (`IPortal.sol:228-229`), and `setCreationPaused` (`:211`) blocks every factory that is not enabled.
- **Failure scenario:** Flap answers the plan's request and enables the factory with a 50% multiplier on 2 Jan. The floor for a 50% pool drops from 1,500 to 750 USD. Run 3, started on 6 Jan with a 1,000 USD total, launches instead of failing, so the abort run never happens. The other way round: Flap pauses testnet creation during judging, and every "Create" a judge tries in the hosted app reverts.
- **Evidence:** as cited; `ConfidentialCrowdLauncher.sol:75` (pool share fixed at 50%); `scripts/e2e-testnet.ts:274` (floor hard-coded by hand).
- **Suggested fix:** Have the Create page and the run tool read `launcherFactoryMultiplier` and `featureFlags` live. Size run 3's hard cap from the floor measured that day, and check it again just before `launch`. Withdraw the request to enable the factory, or say what multiplier to ask for. Add a risk row for a creation pause.

## Finding 3: The fallback differentiator, "a real launch through the live Portal", is the cheapest thing in this field to copy
- **Severity:** High
- **Location:** plan.md "What we claim" table; plan.md "Top risks" (rows at lines 190, 193, 197); research §1 and §3 "What could beat us"; Phase 9 Overview
- **Flaw:** Three risk rows answer a rival's move with "our claim rests on the real launch". Our own spike shows that a factory Flap has not enabled can launch on testnet (`spike/f1-flap-launch/NOTES.md:21-23`). The enabled testnet USD quote is free to mint at $1 (`NOTES.md:15`; `e2e-testnet.ts:89,303`). The whole two-raise live run cost 0.017 tBNB (`bsc-testnet.json:46`). SealedLaunch already creates launchers on the live Portal and failed only at the launch step (plan.md:44). One afternoon's work removes our moat. The claim also depends on rivals' state on 18 Dec, and six of the eight rows were never re-read (plan.md:64).
- **Failure scenario:** On 10 Jan SealedLaunch or VeilFlap fixes its floor parameters and posts a launch hash. The 5 Jan check has already passed, so the write-ups still say "only", and the first judge who opens the rival's page finds the claim false.
- **Evidence:** as cited.
- **Suggested fix:** Base the fallback on what takes weeks to copy: amounts encrypted from contribution through to dividends, the recorded runs with several wallets, and the proof page. Re-check rivals' live launches on 14 Jan as well as on 5 Jan. Date the "only" wording in every write-up, or drop it.

## Finding 4 (Scope Auditor, FAILED): the planned evidence files publish the wallet-to-amount map that the plan has just disowned, and wallet keys have two homes and no owner
- **Severity:** High
- **Location:** Phase 5, Architecture (`amounts.private.json`, lines 41-42); Phase 5, Requirements (leak check, line 23; run tooling, line 27)
- **Flaw:** `amounts.private.json` is "Git-ignored during the run, committed after it". `.gitignore:9` ignores `*.private.json`, so the commit needs a force-add. The leak check scans "the repository" for those amounts (phase-05:23). It must therefore either flag the very file it reads its targets from, or exclude it, and excluding it publishes a labelled map from each wallet to its amount. That is red-team finding 5 (plan.md:61, 276) again, in a more complete form than the four key names being renamed. The wallet keys are a second piece of state with no fixed home: Phase 5 puts them "in the host's secret store", while the run script reads `PRIVATE_KEY` from `.env` (`e2e-testnet.ts:165-167`). The host is not named (plan.md:207). The recipients' keys must outlive judging if "a fresh recipient decrypts its share" is to stay checkable.
- **Lifetime classification:**
  - `amounts.private.json`: created per run (ignored by git), then made permanent and public by a commit. It is read by the leak check, which also scans where the file lives. FAILED: leaks the data it protects.
  - N contributor and recipient keys: created before 4 Jan. They are read by the run tool (`.env` or a secret store) and later by whoever demonstrates recipient decryption after 15 Jan. FAILED: two stores, no host, no lifetime past submission.
  - New `evidence5w_*` keys in both copies of `bsc-testnet.json`: written by the run tool and read by the hard-coded `PROOF_SPECS` (`proof-ledger.ts:41-176`). OK if Phase 5 step 6 edits `PROOF_SPECS` before the 12 Jan app freeze.
  - The Create-page floor figure: a stored copy of live Portal state (Finding 2). FAILED: a duplicate of chain state that is never refreshed.
- **Failure scenario:** On 10 Jan the evidence folder is committed. A judge opens `amounts.private.json` and sees each run-1 wallet beside its contribution, in the same repository whose README says amounts stay hidden.
- **Suggested fix:** Keep the amounts out of git. Commit only a hash of the amounts and a salt, and let the leak check read the amounts from an untracked file. Or decide to publish the amounts as fixtures and say so on `/proof`. Name one store for the keys, for example the host's secret store, and drop `.env`. Keep the recipients' keys until judging ends.

## Finding 5: No recovery path if Zama changes its BSC testnet before judging ends
- **Severity:** High
- **Location:** plan.md "Top risks" (the Zama row covers only the spike); plan.md success criterion "All submission links live 12 hours before the deadline"; Phase 5 Risk Assessment
- **Flaw:** The factory stores Zama's ACL, coprocessor and KMS addresses at construction (`ConfidentialCrowdLauncherFactory.sol:62-64`) and passes them to every launcher (`ConfidentialCrowdLauncher.sol:142,214-225`). Zama's own config has no entry for chain 97, so the addresses were copied by hand (`spike/f2-zama-round-trip/NOTES.md:17`). Only Flap's Guardian can upgrade the beacon (`ConfidentialCrowdLauncherFactory.sol:129`; `Deploy.s.sol:35` sets Flap's guardian), and the plan rules out any redeploy after 4 Jan (plan.md:133). The plan itself calls Zama on BSC testnet "one day old" (plan.md:182). Its only response covers 20 Dec and the evidence days, and no criterion covers the judging period after 15 Jan.
- **Failure scenario:** Zama rotates its testnet contracts or keys on 9 Jan. Every new raise reverts at its first FHE call, runs 1 and 3 cannot be recorded on the frozen deployment, and the hosted app is dead while judges use it.
- **Evidence:** as cited.
- **Suggested fix:** Add a risk row with a decided response: a documented redeploy exception for an upstream address change, with re-verification; screen recordings of the runs as standing evidence; and a watch on Zama's testnet announcements. Add a success criterion that the hosted app is checked daily until judging ends.

## Finding 6: The decrypt-denied evidence treats any relayer error as proof of privacy
- **Severity:** Medium
- **Location:** Phase 5, Requirements (`check-decrypt-denied.ts`, line 24); plan.md success criterion "A wallet that is not the contributor cannot decrypt"
- **Flaw:** The existing check catches every error from `decryptPublicValues` and logs "[privacy OK]" (`scripts/e2e-testnet.ts:149-160`). A rate limit, a timeout or an outage counts as a pass. It also tests public decryption, which is refused to the owner as well, so it says nothing about whether another wallet can user-decrypt. Phase 5 does not require the new script to separate a refusal by the access list from a transport failure, or to check first that the owner's own decryption works. The plan also assumes the hosted relayer, used without an API key (plan.md:97), will carry five wallets, a dress rehearsal, three adversary demonstrations and a series of cap probes. The repository has no rate-limit handling: a grep for "429" or "rate limit" in `apps/web/src/lib/zama.ts`, `scripts/keeper.ts` and `docs` finds nothing.
- **Failure scenario:** On 8 Jan the relayer throttles the run. The denied check passes because of the 429s, and the output saved as evidence proves nothing. A judge who reruns it gets a different error message.
- **Evidence:** as cited; `spike/f2-zama-round-trip/NOTES.md:32,42` ("DENIED (Public decryption failed)").
- **Suggested fix:** Require a positive control (the owner decrypts in the same session), an assertion on the specific access-list error, and user decryption by a second wallet. Space out relayer calls in the run tool and log each error class.

## Finding 7: "Flap's launch-page component" and the Flap-page screenshots are unverified
- **Severity:** Medium
- **Location:** plan.md "Criteria mapping", Flap / Pool Launch integration row; Phase 4 Requirements (line 32); Phase 6 Requirements (screenshots, line 21) and Success Criteria (line 81)
- **Flaw:** `apps/web/src/components/FlapLauncher.tsx` is our own component: it imports only wagmi, viem, lucide and our own libraries (lines 1-9), and nothing comes from `flap-vault-component-template`. The screenshot task assumes Flap's `/create/launcher?chain=bnb-testnet&factory=<ours>` renders a factory Flap has not enabled and lists its raises. That URL comes from the research run alone. Even if the form renders, a creation from it reverts unless it sends exactly `SALT_LOCK_FEE` (`ConfidentialCrowdLauncher.sol:242-243`) and a mined salt. The schema declares no value field (`ConfidentialCrowdLauncherFactory.sol:141-180`).
- **Failure scenario:** On 11 Jan the Flap page shows an empty or error state for our factory. The criterion row still claims Flap's component, and a Flap judge who compares it with the template sees a lookalike.
- **Suggested fix:** Open the URL once this week and record the result. Reword the criterion to "a launch page modelled on Flap's template" unless the template is imported. Drop the screenshot box if Flap's UI does not list factories that are not enabled.

## Finding 8: Today's edits left wrong or stale citations, and one "proven on testnet" row rests on a read that was not kept
- **Severity:** Medium
- **Location:** plan.md "What we claim" (line 58); Phase 9 Overview (line 20); Validation Session 3 "Verified, worth knowing"
- **Flaw:**
  - plan.md:58 still cites `ConfidentialCrowdLauncher.sol:522-546` for the relayer tip. Validation Session 3 says this citation was fixed in plan.md (plan.md:488), but only the table row at :272 was changed. The relayer is paid at `:548-551`.
  - phase-09:20 says the LP burn is "not yet observed on a live pool". `/proof` labels the same claim proven on testnet, on the strength of "a read of the pool on 18 Dec" given only as a note (`proof-ledger.ts:66-73`), with no saved command or output.
  - The validation log says the second wallet's key is discarded at `e2e-testnet.ts:190`. It is generated at `:191`; line 190 is Alice's account.
  - Every run-1 and run-2 value in the deployment record was printed to stdout and copied by hand (`e2e-testnet.ts:783-784`; the script writes no file). No raw log is kept, so the record cannot be traced back to a run.
- **Failure scenario:** A judge checks the plan's own citation for the relayer leak and lands on the recipient transfer. Or a judge asks how the LP burn was shown and gets prose.
- **Suggested fix:** Correct the three citations. Save the LP read as a script and its output. Have the run tool save its stdout beside the record.

## Finding 9: "Disclosing limits is not punished" has no evidence behind it
- **Severity:** Medium
- **Location:** Phase 9, Risks (line 104); the plan's choice to disclose the five limits rather than change contracts (plan.md:135, 295-305)
- **Flaw:** "Rivals that disclose (Quietfill, Disclosure Gate) were not marked down for it in what we could read." Both are entries in this hackathon, which has not been judged, so no marking exists to read. The only judging evidence in the research points the other way for Flap: thoroughness did not win ("Covenant reported 398 tests ... and got a mention only", research §2), and Flap rewarded playful, consumer-facing launches. The default of no contract change for all five leaks (relayer tip, auditor, failed-raise total, minimum contributors, cap oracle) rests on this unsupported premise.
- **Failure scenario:** Judges read five disclosed leaks, two of them in features we advertise (the relayed claim and the auditor), score the privacy design down, and rank a rival with fewer stated limits above us.
- **Suggested fix:** Delete the sentence or replace it with Zama's stated criterion as the only support. At the 28 Dec decision, weigh decisions 1 and 2 (small changes that remove leaks in advertised features) on their own merits, without leaning on the claim that disclosure is free.

Status: DONE_WITH_CONCERNS
Summary: Nine findings, none repeated from the first pass. Most serious: the false "every FHE path ran live" premise, the live Flap admin state that can undo the abort run, a moat that is cheap to copy, and an evidence file that would publish the wallet-to-amount map.
Concerns/Blockers: Rival status, Flap's UI behaviour and Zama relayer limits could not be checked without network access.
