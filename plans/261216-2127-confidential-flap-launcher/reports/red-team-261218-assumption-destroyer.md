# Red team, 18 Dec 2026: Assumption Destroyer + Scope Auditor

Reviewer perspective: hostile skeptic. Every finding was checked against source with grep or a read. Nothing was built or run, and no network call was made.

## Finding 1: A failed raise still reveals its total, and the recorded refund run revealed one wallet's exact amount
- **Severity:** High
- **Location:** plan.md "Success Criteria"; Phase 2 "Success Criteria"; architecture.md "Raise lifecycle"
- **Flaw:** plan.md:144 promises "A raise below its minimum refunds every contributor without revealing amounts." The contract cannot keep that promise. `close()` always makes the total publicly decryptable (`contracts/src/ConfidentialCrowdLauncher.sol:353`), and the contract chooses `Refunding` only after the reveal (`:369-371`). A refund does not need the total; only a launch does.
- **Failure scenario:** Run 2 is the evidence that phase-02:89 ticks as done. It had one contributor, so its revealed total (`apps/web/src/data/bsc-testnet.json:75`, `"revealedTotal": "100000000"`) is exactly Alice's contribution (`:108`, `run2_aliceContribute100`). The proof page labels that row "testnet" (`apps/web/src/lib/proof-ledger.ts:90-92`). A judge who reads both sees a criterion marked passed by a run that breaks it. Any small failed raise in the hosted app does the same to real users.
- **Evidence:** `ConfidentialCrowdLauncher.sol:347-355,369-371`; `bsc-testnet.json:75,108`; phase-02-confidential-raise-contracts.md:89; plan.md:144.
- **Suggested fix:** Before the 4 Jan freeze, either decrypt only the encrypted result of `total >= minRaise` at close and reveal the total on the launch path alone (a contract change), or reword plan.md:144 and the proof row to "refunds; the total is revealed even when the raise fails", and add that to "What stays visible".

## Finding 2: "Encrypted per-wallet limit and hard cap" is false as worded, and the cap check works as an oracle
- **Severity:** High
- **Location:** plan.md "What we claim" (line 49), "What we build" #1 (line 62), "Criteria mapping" Originality row (line 132), success criterion (line 143); architecture.md:163
- **Flaw:** The plan sells the caps as an encrypted feature no rival has. They are plain public values: `uint64 public minRaise; hardCap; walletCap` (`ConfidentialCrowdLauncher.sol:112-114`). Only the outcome of the check is encrypted (`:329-330`), and the contributor may decrypt their own updated contribution (`:336`). That accept-or-refuse bit is an oracle. A refused probe is refunded in the same transaction and costs only gas. Once the raise is within one wallet cap of the hard cap, bisecting with probes gives the running total, and two bisections around another wallet's transaction give that wallet's contribution. The creator sets the caps, and `walletCap == hardCap` is allowed (`:230`), so a hostile creator can make the whole raise probeable. Criterion :143 ("an observer cannot tell") holds only for a passive third party.
- **Failure scenario:** A judge reads `walletCap` on the explorer or in the source, sees a public value, and discounts the other claims. The app repeats the wrong wording: "Encrypted per-wallet cap enforced homomorphically" (`apps/web/src/pages/Visible.tsx:61`).
- **Evidence:** as cited. The 18 Dec researcher report (§6, §7) is correct on this point, and the plan has not absorbed it.
- **Suggested fix:** Reword to "limits checked under encryption; the limit values are public". Disclose the oracle in the README, on the Visible page and in the threat model, with one unit test that demonstrates it. Have the Create page warn when `walletCap` is close to `hardCap`.

## Finding 3: The creator can make itself auditor and read every amount, permanently; the claims table ignores this
- **Severity:** High
- **Location:** plan.md "What we claim", CipherRaise row (line 45, "Every amount, for the whole raise"); deliverable 9 (line 71); architecture.md:163 (the auditor view listed as a defence against insider misuse)
- **Flaw:** The creator or Flap's Guardian may name any address as auditor before the first contribution, including the creator's own address (`apps/web/src/components/TrustAssumptions.tsx:20`; `ConfidentialCrowdLauncher.sol:288-289`). The auditor receives a persistent `FHE.allow` on every accepted contribution (`:338`). The grant cannot be revoked, and decryption rights can be re-shared. For a raise run by its creator, the auditor view is the insider's view, not a defence against insiders.
- **Failure scenario:** A judge reads "Every amount, for the whole raise", then reads the trust table and sees that the creator can name itself. The headline claim reads as overstated, and so does D3's "No fix; stated in the app", because this hole is a separate one.
- **Evidence:** `TrustAssumptions.tsx:20,25-28`; `ConfidentialCrowdLauncher.sol:288-289,338`.
- **Suggested fix:** Qualify the row: "hidden from everyone except a named auditor, shown on the raise page before the first contribution". State that the grant is permanent and can be re-shared. Record the evidence runs with no auditor, and say so.

## Finding 4: The freeze and redeploy dates contradict each other, and evidence run 3 (abort) cannot happen as written
- **Severity:** Critical (blocks the success criterion at plan.md:145)
- **Location:** plan.md "Schedule" (line 118, "code freeze 12 Jan"; line 122, "contracts frozen 4 Jan"); phase-05 steps 3-4 (lines 74-75); phase-09 "Schedule" (line 50); phase-08 "Schedule" (line 52); phase-03 step 8 (line 83)
- **Flaw:** Phase 9 says "A redeploy after 4 Jan would invalidate recorded evidence runs, so there is no later window". Phase 5 step 3 redeploys "the final contracts" on 8 Jan, and plan.md:118 puts the code freeze on 12 Jan. Run 3 needs a launch that fails, and phase-03:83 gets one "on a test build", which breaks the freeze. Without a failing launch, `abortLaunch` needs only 24 hours in `Unwrapping` (`ConfidentialCrowdLauncher.sol:462-464`). However, the hosted keeper watches every launcher of the factory (`scripts/keeper.ts:93`) and launches as soon as the quote is in hand (`scripts/keeper-decision.ts:51`); anyone else can call `launch()` too.
- **Failure scenario:** Run 3 starts on 8 Jan, the same day as the redeploy. Phase 8's hosted keeper launches the raise within one poll, so the abort never happens, and no 24-hour slack is left before the 12 Jan freeze. Success criterion :145 is never recorded. Alternatively the run uses a test build, and the evidence does not come from the frozen code.
- **Evidence:** as cited.
- **Suggested fix:** Name the 4 Jan deployment as final and delete the 8 Jan redeploy. Make run 3 fail on the frozen factory by setting `minRaise` below Flap's floor, which works because nothing checks it (Finding 5). Exclude that launcher from the keeper, or pause the keeper, and start the run by 6 Jan.

## Finding 5: "minRaise is checked at initialize against the floor plus 30%" is false; neither the contract nor the app checks it
- **Severity:** High
- **Location:** phase-03 "Architecture", the "Liquidity floor" bullet (line 54); plan.md "Top risks" (line 169, "Minimum raise set 30% above the floor")
- **Flaw:** `initialize` checks only that `minRaise` is non-zero and that the caps are in order (`ConfidentialCrowdLauncher.sol:230`). The Create form makes the same checks (`apps/web/src/lib/raise-form-validation.ts:40-47`). Nothing reads Flap's floor: a grep of `contracts/src` for "floor" and "LaunchLiquidityTooLow" finds no check. The pre-decided response in this risk row does not exist.
- **Failure scenario:** A judge, or Phase 4's "stranger", creates a small raise in the hosted app. It reaches its minimum and reveals its total, and then `launch()` reverts on Flap's floor. The funds sit for 24 hours until `abortLaunch`. The demo ends in failure, and a total was revealed for nothing (see Finding 1).
- **Evidence:** as cited. The e2e script picks 1,600 above a $1,500 floor by hand (`scripts/e2e-testnet.ts:274`).
- **Suggested fix:** Without a contract change, have the Create page read the Portal's floor and refuse a `minRaise` below floor × 1.3. Correct phase-03:54.

## Finding 6: "9/9 Flap pre-audit checks" and "dual-chain mainnet readiness" are not backed by the repository
- **Severity:** High
- **Location:** plan.md deliverable 6 (line 67), "Criteria mapping" (lines 130 and 135), success criterion (line 148); phase-03 "Success Criteria"; the phase-06 video outline
- **Flaw:** The fork suite has five tests (`contracts/test/fork/FlapLaunchForkBase.sol:233,253,354,382,414`, commented "1." to "5.") run on two chains, which is where "10/10" comes from. Nothing in the repository lists nine Flap pre-audit checks or maps them to assertions; a grep for "pre-audit" or "9/9" finds only the suite's header comment (`:71`). On both chains the FHE layer is `MockACL` and `MockFHEVMExecutor` (`:22,118-121`), so the chain-56 run exercises Flap with no Zama at all. The plan's own proof page is more honest than the plan: "Runs on forks, not on the live chains. Zama is not on mainnet." (`proof-ledger.ts:94-97`).
- **Failure scenario:** A judge searches for the nine checks, finds five tests, and treats "9/9" as inflation. The Zama row's "dual-chain Flap fork readiness", offered as mainnet readiness, falls with it.
- **Suggested fix:** Either write the nine checks in `docs/`, each tied to a named assertion, or drop "9/9" and say "5 fork tests × 2 chains, FHE mocked".

## Finding 7 (Scope Auditor, FAILED): Two hand-kept copies of the deployment record, read by different consumers; proof rows tied to v2.0.0 key names
- **Severity:** Medium
- **Location:** phase-05 step 3 (line 74, "update the deployments file and the app", which names one file); phase-09 "Verification" (`cmp`, Phase 9 only); phase-05 "Architecture" (`evidence/*/addresses.json`, a third copy)
- **Flaw:** Nothing writes either copy: neither `contracts/script/Deploy.s.sol` nor `scripts/e2e-testnet.ts` writes JSON. The e2e script reads the contracts copy (`scripts/e2e-testnet.ts:170`). The keeper reads the web copy (`scripts/keeper.ts:19`), and so does the app (`apps/web/src/lib/contracts.ts:1,187-188`). `/proof` binds to `livePhase3E2E.txHashes` through hard-coded `run1_*` and `run2_*` keys (`apps/web/src/pages/Proof.tsx:5`, `proof-ledger.ts:45-92`). `buildProofRows` silently drops missing keys, and `problems()` flags a testnet row only when every hash is missing, so partial drift passes the test. The two copies are identical today (`cmp` passes), but the Phase 5 redeploy and the new evidence runs have no single writer.
- **Failure scenario:** After a redeploy or a new run, the evidence runs hit one factory while the hosted app, the keeper and `/proof` point at another. Or `/proof` keeps showing v2.0.0 hashes beside new addresses, and its test still passes.
- **Lifetime classification:** cross-version and synced by hand. Created by manual edit. Read at `e2e-testnet.ts:170` (contracts copy) and at `keeper.ts:19`, `contracts.ts:1`, `Proof.tsx:5`, `keeper.Dockerfile` and `docs/keeper.md` (web copy). Planned duplicate: `evidence/*/addresses.json`.
- **Suggested fix:** Keep one source file and generate or import the other. Have the e2e script write its run block. Key proof rows by deployment version, and make `problems()` fail on any missing key. Add the `cmp` check to Phase 5 step 3.

## Finding 8: The repository and the web bundle publish the test contribution amounts in plain key names
- **Severity:** Medium
- **Location:** plan.md success criterion (line 141); phase-05 `check-no-amount-leak.ts`, whose scope is the chain only
- **Flaw:** Transaction keys `run1_aliceContribute1250`, `run1_bobContribute750`, `run1_aliceOverCap500` and `run2_aliceContribute100` (`apps/web/src/data/bsc-testnet.json:91-93,108`) are imported into the shipped bundle (`contracts.ts:1`) and cited on `/proof` (`proof-ledger.ts:50`).
- **Failure scenario:** A judge opens the JSON or the page source and sees each "encrypted contribution" hash labelled with its amount. The leak check still passes, because it scans only the chain. Together with Finding 1, the showcase runs have no hidden amount left.
- **Suggested fix:** Rename the keys neutrally (for example `run1_contribute_a`). Keep the amounts only in the evidence folder's private file, labelled as test fixtures.

## Finding 9: The five-wallet run 1 has no tool, and the claimTo recipients have no keys
- **Severity:** Medium
- **Location:** phase-05 "Requirements" (line 18) and step 4 (line 75); plan.md success criterion (line 140, "at least three wallets", not yet ticked)
- **Flaw:** `scripts/e2e-testnet.ts` handles exactly two wallets. Alice comes from `PRIVATE_KEY`, and Bob's key is created with `generatePrivateKey()` and lost after each run (`:189-190`). The claim recipients are addresses derived from fake nonces with `getContractAddress` (nonces 999901 and 999902, `:191-192`). Nobody holds their keys, so "a fresh recipient wallet decrypts and unwraps its share" can never be shown. The hosted-app path depends on Phase 4's stranger gate, which has not passed (plan.md:104). No phase schedules extending the script.
- **Failure scenario:** On 9 Jan an untried five-wallet run in the app runs out of time, and the team falls back to the two-wallet script. The `/proof` row "A live raise with more than two wallets" stays open at submission. The researcher report ranks this gap first against VeilBid.
- **Suggested fix:** Before 4 Jan, give `e2e-testnet.ts` N persistent wallets (keys from the secret store) and recipients whose keys are held, and have it decrypt one recipient's balance. Use it as the default for run 1, with the hosted app as an extra.

## Assessment of the 18 Dec researcher report
- **Correct, checked against source:** the caps are public (`:112-114`); the cap oracle (`:329-330,336`); the auditor grant is permanent (`:338`, `TrustAssumptions.tsx:25-28`); the two-wallet leak (1,250 and 750); Sourcify on 11 addresses; the line citations :282, :559 and :651.
- **Overreach:** it presents "HCU not measured" as a risk to fix before the freeze. Every FHE transaction type has already succeeded on the live coprocessor: gasUsed is recorded for contribute, finalize, launch, claimTo, claimToWithSig and the vault claim (`bsc-testnet.json:122-137`). With no loops, the HCU per transaction does not grow with the crowd. Only the block-level limit under concurrent contributions is open. The figures are worth publishing for Zama's "mainnet readiness" criterion, but they are not a contract risk.
- **Missed:** Findings 1, 3 (creator as auditor), 4, 5 and 8.
- **Not checkable from the repository:** the rival and prior-art rows (Covalent, SealPad, VeilBid, Quietfill) rest on external READMEs. The Zama row at plan.md:134 still relies only on "named in Zama's own idea list", but that list describes sealed-bid allocations, and plan.md:77 rules out price discovery. The row needs the report's reframing (a launch on a third-party protocol plus encrypted dividends) before the write-up.

## Scope audit: what I audited and its status
- Deployment record, both copies: FAILED (Finding 7). The copies are identical today.
- Binding of proof-ledger rows to transaction keys: FAILED. Partial drift goes undetected.
- `evidence/*/addresses.json` (planned): FAILED. A third duplicate with no writer.
- Phase 8 item 6, a new `RaiseConfig` field: OK. Default no-go, and its 5 Jan deadline is consistent with phase-08:52, but it conflicts with the redeploy at phase-05:74 (Finding 4).
- Keeper environment (`FACTORY_ADDR`, `KEEPER_EXTRA_LAUNCHERS`, state file `fromBlock`): OK. Process lifetime only; reads the web copy only.
- Explorer API key: not present in the repository; no secret printed.
- Phase 9 todo: the vesting decision is ticked as "(24 Dec)", six days in the future. The feasibility report exists; the date stamp is wrong.

Status: DONE_WITH_CONCERNS
Summary: Nine findings, each backed by source. The most serious: the refund criterion is contradicted by its own recorded run, the "encrypted caps" claim is false, run 3 (abort) cannot happen under the current freeze and keeper, and "9/9" is unsupported.
Concerns/Blockers: Rival and prior-art claims could not be checked without network access, which was not allowed.
