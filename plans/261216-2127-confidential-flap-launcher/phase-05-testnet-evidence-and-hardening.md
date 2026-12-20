---
phase: 5
title: "Testnet evidence and hardening"
status: in-progress
priority: P1
effort: "about 9d across 22 Dec-11 Jan: agent review closed by 26 Dec, run tooling by 3 Jan, evidence runs 4-9 Jan on the redeployed contracts"
dependencies: [3, 4, 9, 10]
---

# Phase 5: Testnet evidence and hardening

## Overview

Produce the evidence judges can check in minutes: three recorded runs on BSC testnet (a launch with `CrowdTaxVault` tax claim + `claimTo` / EIP-712 relay, a refund, an abort) with every transaction hash, dual-chain (BSC Mainnet 56 & Testnet 97) fork test output (seven tests per chain, FHE mocked), a script that shows no amount leaks, a script that shows an outsider cannot decrypt, a written threat model, and a review of the contracts by someone who did not write them. The contracts freeze on 4 Jan; the app and docs freeze on 12 Jan.<!-- Updated: Validation Session 1 - Added CrowdTaxVault P1, EIP-712 claimTo, and dual-chain 9/9 fork suite evidence -->

The 18 Dec red team changed three things in this phase. The contract review moves before the 4 Jan freeze, because a finding after the freeze cannot be fixed. The 8 Jan redeploy is removed, because it contradicted the freeze. The documents must also show what a party with decryption rights can work out (a relayer from its tip, a contributor from the hard-cap check, an auditor from public figures), because a check that only looks for plain numbers and refused outsiders cannot see those.<!-- Updated: Red Team Session 2 - Review before the freeze, no 8 Jan redeploy, authorised-party leaks -->

The second pass the same evening cut this phase back where the first pass had over-built it and fixed its order. The review closes before the owner's contract decision, not after. The evidence never commits an amount. Three demonstration scripts, a repository scan and a separate dress rehearsal are gone. The run tool saves as it goes. Not every encrypted path has run live: the vault's relayed claim, `abortLaunch`, a refund after an abort and a share converted back have not, so the runs must cover them; `abortStalledClose` needs a seven-day wait and stays fork-tested only.

Validation Session 4 (18 Dec) changed the ground under this phase. The owner chose one redeploy on 3 Jan ([Phase 10](./phase-10-contract-changes-and-redeploy.md)): no relayer tip, a bound submitter, a fixed auditor, corrected descriptions and creator vesting. Nothing has run live on those contracts, so the three runs here are the only live evidence the submission has and must cover every path, in 4-9 Jan. The owner also chose to have the review steps done by a subagent, and kept the 5 Jan gate for Phase 7.<!-- Updated: Validation Session 4 - Redeploy chosen; all evidence is recorded on the new deployment --><!-- Updated: Red Team Session 3 - Second-pass summary -->

## Requirements

- Functional: an evidence run with at least five wallets and different amounts, through the hosted app where possible, recorded on video — including `claimTo(recipient)`, an EIP-712 relayed claim on the launcher and one on `CrowdTaxVault`, a real swap generating tax into `CrowdTaxVault`, an encrypted `CrowdTaxVault` dividend claim, and one share converted back to plain tokens. The recording must not show a contribution amount on screen: the person recording types amounts off camera or the frame is cropped. The redeployed contracts have no tip, so the relayed claims pay the relayer nothing; the run also shows a relayed claim failing when a different address submits it. The raise is created with a creator tranche and a short vesting period, and the run records one release from the vesting contract.<!-- Updated: Validation Session 4 - No tip; bound submitter; one vesting release shown --><!-- Updated: Red Team Session 3 - Run 1 covers paths never run live and shows no amount -->
- Functional: dual-chain Foundry fork suite (`FlapLaunchBSC.fork.t.sol` on Chain 56 & `FlapLaunchBSCTestnet.fork.t.sol` on Chain 97) passing 100%: seven tests per chain, with the FHE layer mocked (`FlapLaunchForkBase.sol:22`), including Beacon upgrade state survival, with output committed under `evidence/fork-suite.txt`. The full-launch fork test also checks the EIP-712 recipient-tamper and replay reverts (`FlapLaunchForkBase.sol:278-297`); `contracts/test/unit/Eip712Claim.t.sol` covers them in more detail.<!-- Updated: Validation Session 3 - The fork suite does include the tamper and replay checks --> "9/9 Flap pre-audit checks" may be written only once a document lists the nine checks and the assertion behind each (Phase 9 todo).<!-- Updated: Red Team Session 2 - The fork suite has seven tests per chain; no list of nine checks exists yet -->
<!-- Updated: Validation Session 1 - Added Vault, EIP-712 claimTo, and dual-chain fork evidence requirements -->
- Functional: `check-no-amount-leak.ts` takes the run's addresses, scans every transaction input, event and the launcher's storage, and fails if any known contribution or share amount appears in the clear. It runs where the run's `amounts.private.json` is, and that file is never committed. It does not scan the repository or the built app: a plain number such as 100 is a default input in the app (`ContributeSteps.tsx:22`), so such a scan has no workable rule. Each test wallet wraps a different amount from the one it contributes; otherwise the public wrap amount would equal the contribution and the check would prove nothing.<!-- Updated: Red Team Session 3 - No repository scan; the amounts file stays local -->
- Functional: `check-decrypt-denied.ts`: a wallet that is not the owner asks Zama to decrypt another wallet's contribution and share, and is refused. The absence of a plain number alone is weak evidence; this shows the access rule. The check must tell a refusal from any other failure: today's helper treats every error as proof (`scripts/e2e-testnet.ts:149-160`), so a rate limit or an outage would pass. It must try user decryption by a non-owner as well as public decryption, and fail when the error is not an authorisation refusal.<!-- Updated: Red Team Session 3 - A relayer error is not a refusal -->
- Functional: the three authorised-party limits are worked through in `docs/limits.md` with real figures, not with new scripts. (a) A relayer paid a non-zero tip decrypts the tip and derives the share and contribution: use the 18 Dec run, whose relayed claim paid 200 bps. This limit belongs to the previous deployment and is the reason the tip was removed; the document says so. (b) A contributor near the hard cap learns the running total from accepted and refused tries: the Phase 9 unit test shows it. (c) The auditor derives a wallet's share and dividend from its contribution and public figures: plain arithmetic on run 1. Each has its mitigation beside it. The amounts of the two 18 Dec test runs are already public (the Sandbox shows them as its example, `apps/web/src/lib/sandbox-money.ts:34-36`), so using them publishes nothing new; no amount from a later run appears in any committed file.<!-- Updated: Red Team Session 2 - Show the limits working instead of leaving them for a judge to find --><!-- Updated: Red Team Session 3 - Worked examples in one document replace three scripts -->
- Functional: a second run that ends in refund, and a third that ends in `abortLaunch` and refund. The abort run needs a launch that fails on the frozen deployment, not on a test build. What must be below Flap's floor is the revealed total, not the minimum: set a low minimum, contribute a total above it and below the floor, let the raise reach `Unwrapping`, keep the keeper away, and call `abortLaunch` 24 hours after the reveal. The floor depends on a multiplier Flap can change for our factory at any time (`LauncherBase.sol:28`, `IPortal.sol:225-235`), and the plan asks Flap to enable the factory, so read `launcherFactoryMultiplier` just before the run and choose the total from it.<!-- Updated: Red Team Session 2 - How the abort run fails on the frozen deployment --><!-- Updated: Red Team Session 3 - The total must be under the floor, and the floor is a live setting -->
- Functional: run tooling that can do this. `scripts/e2e-testnet.ts` today drives two wallets, creates the second with a throwaway key (`:191`) and sends claims to addresses nobody holds a key for (`:186-193`), never calls `abortLaunch`, keeps every hash in memory until the end and only prints its summary (`:783-784`), and stops on the first revert (`:219-221`). It must take N funded wallets, claim to recipients that have keys, offer a refund mode and an abort mode, write each hash to `evidence/<run>/transactions.json` as soon as it is sent, and resume from the last completed step. It does not write the deployment record: step 6 merges each run's file into the record once, into a new `evidence` section, so there is one writer. Wallet keys are passed the way the script takes its key today (an environment variable, `:165`), supplied from the secret store when the run starts and never written to a file in the repository.<!-- Updated: Red Team Session 2 - No tool existed for the five-wallet or abort runs --><!-- Updated: Red Team Session 3 - The tool saves per step and resumes; one writer for the record; neutral names for new runs only -->
- Functional: `docs/threat-model.md`: what is hidden, from whom, what stays public, trust assumptions, misuse risks and mitigations, limits.
- Functional: README complete: what it is, quick start, how to reproduce the run, addresses, versions, limits, prior work and attribution (Flap's example contracts, OpenZeppelin, Zama), next milestone.
- Functional: contracts verified on the testnet explorer.
- Non-functional: no known high-severity issue open at freeze. Every accepted limit is written down.

## Architecture

Evidence layout:

```
evidence/testnet-run-1/
  addresses.json        factory, launcher, cQUOTE, token, pool, cTOKEN
  transactions.json     written by the run tool after every transaction; the source for resume
  transactions.md       step, wallet label, hash, explorer link (generated from the json)
  amounts.private.json  the plain amounts the test wallets used. Git-ignored
                        (`.gitignore:8`) and never committed: the leak check reads it
                        on the machine that ran the run, and only its output is kept
  leak-check.txt        output of check-no-amount-leak.ts
  timings.md            encryption, each decryption, total time from deadline to launch
evidence/testnet-run-2-refund/   same layout
evidence/testnet-run-3-abort/    same layout
```

Review checklist for the contracts. The reviewer should be someone who did not write them. The repository has one author, and on 18 Dec the owner chose to have a subagent do the review steps: an agent started with a fresh context, given the checklist and the source, not the author's notes. Every document calls this an agent review. It is not an independent human review and no document says or implies that it is. The review of the current contracts closes by 26 Dec and feeds the redeploy; the agent reviews the full contract diff again on 2 Jan (Phase 10).<!-- Updated: Validation Session 4 - Review by a subagent, labelled as such --><!-- Updated: Red Team Session 2 - The reviewer is not named --><!-- Updated: Red Team Session 3 - Review dated before the decision it informs -->

| Area | Question |
|---|---|
| Ciphertext access | Can any address other than the owner, the launcher/vault and the auditor decrypt a contribution, share, or dividend? |
| Reveal | Is the total the only value ever made publicly decryptable by our contracts? |
| Inference | Can someone learn an amount from behaviour: a revert, gas used, a balance change in the clear, the order of events? |
| Small sets | What does the total reveal with one, two or three contributors, or when one party controls all wallets but one? Is the warning shown? |
| Crediting | Can anyone but the cQUOTE contract call the contribution callback? Can a refused contribution be both returned and credited? |
| EIP-712 & `claimTo` | Do `claimToWithSig` on both Launcher and `CrowdTaxVault` bind `contributor`, `recipient`, `relayerFeeBps <= 500`, `nonce`, `deadline`, and `block.chainid` + `verifyingContract`? Are address visibility limits stated honestly? |
| Funds | Can funds be stuck in any state other than the wait for an unwrap decryption? Does `abortLaunch` work in every case where `launch` cannot? Can anyone but the Portal trigger the distribution callback? |
| Creator vesting | Does the tranche plus the contributors' reserve equal the reserve received? Can anything be released early, or to anyone but the creator? Is `creatorBps` capped at 2,000 and `vestingDuration` required with it? |
| Share math & Vault | Do the shares ever sum to more than the reserve? Does `CrowdTaxVault` balance-delta `_sync()` resist reentrancy and double-counting? What is lost to rounding in the worst case? |
| Replay | Can a proof, nonce, or claim be used twice? |
| Flap rules | Factory spec version (`lf-v1` / `pl-v1`), beacon, Guardian-only upgrade, salt lock, floor, `vaultUISchema()`, and each Flap pre-audit check once they are listed |
| Authorised parties | What can each party with a decryption right work out beyond what it was given: the relayer from its tip, the contributor from the cap check, the auditor from public figures, the Guardian through a beacon upgrade? |
| Stalls | What happens if Zama's decryption is unavailable after `finalize` (the raise waits in `Unwrapping`, and nothing on chain retries or exits)? |
<!-- Updated: Red Team Session 2 - Two checklist rows added -->
<!-- Updated: Validation Session 1 - Removed parallel-project team reference; added EIP-712/Vault/Flap 9/9 checklist items -->

## Related Code Files

- Create: `scripts/check-no-amount-leak.ts`, `scripts/check-decrypt-denied.ts`
- Modify: `scripts/e2e-testnet.ts` (N wallets, refund and abort modes, per-step save, resume). It is 798 lines today; treat this as the largest task of the phase
- Modify: `apps/web/src/pages/Proof.tsx:5` and `apps/web/tests/proof-ledger.test.ts:7` to pass one map made by merging the record's `evidence` hashes with the existing ones. `buildProofRows` (`apps/web/src/lib/proof-ledger.ts:171-175`) keeps its signature; its six call sites (one in `Proof.tsx`, five in the test) need no other change. Keys must be unique across runs. `PROOF_SPECS` rows are re-pointed to the new keys.<!-- Updated: Validation Session 4 - Merge at the call site; no interface change --> `scripts/keeper.Dockerfile:21` copies the record at image build time, so rebuild the image after the merge
- Create: `evidence/testnet-run-1/*`, `evidence/testnet-run-2-refund/*`, `evidence/testnet-run-3-abort/*`
- Create: `docs/threat-model.md`, `docs/limits.md`
- Modify: `README.md` (first version is created in Phase 9)<!-- Updated: Validation Session 2 - README does not exist yet -->
- Create: `contracts/test/unit/Inference.t.sol` (gas and revert behaviour must not depend on the amount where we control it)
- Create: `.github/workflows/ci.yml` (build, unit tests)

## Implementation Steps

1. **By 26 Dec.** Contract review closed. The two red-team passes of 18 Dec (eight reports in `reports/`) are the review; what remains is to walk the checklist above once against them and write every finding into `docs/limits.md` or the owner's decision list. The owner's contract decision was taken on 18 Dec, so a finding that needs code goes into the Phase 10 redeploy. A subagent with a fresh context does this pass.
2. **22 Dec-3 Jan.** Run tooling: N wallets, recipients with keys, refund and abort modes, each hash written to `evidence/<run>/transactions.json` as it is sent, resume from the last step. Leak-check script, tested first on a fixture transaction log that contains a known amount, so we know it can fail. Decrypt-denied script. Inference tests. The Phase 8 keeper-driven raise that names an auditor doubles as the rehearsal for run 1: one raise, not two.
3. **4 Jan.** Contracts frozen. No redeploy after this date. Re-check that every address in the deployment record is still source-verified and that both copies of the record match.
4. **From 4 Jan, on the redeployed contracts.** Run 3 (abort) first, because it waits 24 hours after the reveal. Read `launcherFactoryMultiplier` for the new factory and record it; pick the total from that reading. Nothing recorded before the 3 Jan redeploy counts as evidence for the submission.
5. **By 9 Jan.** Evidence run 1: five wallets, hosted app, screen recording, including the vault's relayed claim and one share converted back. Then the leak check and the decrypt-denied check. Evidence run 2: refund. Run 3 finishes with a refund after the abort. Save `evidence/fork-suite.txt`.
6. **10 Jan.** Threat model and README from the architecture document and the review. Timings table from the run. Merge each run's `transactions.json` once into a new `evidence` section of both copies of the deployment record, and point the `/proof` rows at the new keys; rows that still cite the 18 Dec deployment are labelled as the previous deployment.
7. **11 Jan.** CI green on a fresh clone. A subagent reproduces the quick start in a clean container. Fix what breaks. The app and docs freeze at the end of 12 Jan; after that only fixes for broken submission items.
<!-- Updated: Red Team Session 2 - Steps re-ordered around the 4 Jan contract freeze; the 8 Jan redeploy removed -->
<!-- Updated: Red Team Session 3 - Review closes before the owner's decision; runs may start before 6 Jan; one merge into the record; no keeper-versus-web check (they already agree) -->

## Success Criteria

- [ ] [Hosted run](../../docs/submission/hosted-run.md): launch, five self-claims including an EIP-712 relay, separate `claimTo`, swap tax generation, and `CrowdTaxVault` claim on BSC testnet. Record the hashes and private balance check results separately.
- [x] Dual-chain (56 & 97) fork suite passes, seven tests per chain, output in `evidence/fork-suite.txt`. (20 Dec: the file shows 7 passed on each chain, 14 of 14, finished 19 Dec.)
<!-- Updated: Validation Session 1 - Added Vault, EIP-712, and dual-chain fork success criteria -->
- [ ] (20 Dec: tools done; the recorded run 1 (line 100) has not happened yet. On the scripted three-wallet run in `evidence/testnet-run-1/`, `leak-check.txt` finds no contribution amount in the clear in 23 transactions. It scanned contributions only: that run predates the fix. Since 20 Dec `evidence-run.ts` decrypts each wallet's share balance after the claims and writes it to the git-ignored `amounts.private.json`; on a throwaway three-wallet run (not kept) `check-no-amount-leak.ts` scanned 6 amounts (3 contributions, 3 shares) in 23 transactions, found none in the clear and no amount equal to a public value (exit 0). With one wallet the share equals the public `reservedUnits`, so a one-wallet run is not a valid check. `decrypt-denied.txt`: the owner decrypts, and a stranger is refused for the contribution (user and public decryption) and for the share. The fixture-must-fail and non-refusal cases are covered by `scripts/amount-leak.test.ts` (12 tests, including `classifyDecrypt`; `check-decrypt-denied.ts` exits 1 on any outcome other than a refusal). Not covered: amounts passed between contracts in internal calls, and decimal text in event strings. Tick when the check, with share amounts included, passes on the recorded run 1.) Leak check passes on run 1 and fails on a fixture transaction log that contains a known amount. Decrypt-denied check passes, and fails when the relayer returns an error that is not a refusal.
- [ ] (20 Dec, checked by an agent review and fixed: all three limits are written up and the line references match `v3.0.0`; the page now cites the live refusals over the wallet limit (`run1_aliceOverCap500`; the hard-cap check itself has no live run), gives the auditor limit a mitigation, and the app's auditor note matches it; the run 2 sentence is corrected. It still has no figure from a run that named an auditor (none did) and no live probing run. Earlier note: `docs/limits.md` exists from Phase 9 with the hard-cap oracle unit-tested and the auditor limit written up, but its figures are not yet checked against the 18 Dec runs, so this stays unticked.) `docs/limits.md` works through the three authorised-party limits (relayer tip, hard-cap probe, auditor arithmetic) with the figures of the 18 Dec test runs, each with its mitigation.
- [x] `scripts/evidence-run.ts` supports N wallets, launch, refund and abort modes, with each sent hash saved before waiting for its receipt. Launch/refund ran live; abort timing, simulation and resume decisions tested offline only. A new live abort and balance check are still required.
- [ ] The four paths never run live before are each run once: the vault's relayed claim, `abortLaunch`, a refund after an abort, and a share converted back to plain tokens. (19 Dec: the vault's relayed claim and a share converted back ran live on `v3.0.0`, hashes in "Live path checks" below. `abortLaunch` and the refund after it ran live on 20 Dec (hashes under "Live path checks"); the stalled-close abort opens 26 Dec. Tick when it has run. They ran as a script, not inside the recorded runs this criterion was written for.)
<!-- Updated: Red Team Session 2 - Three criteria added -->
<!-- Updated: Red Team Session 3 - Criteria rewritten: no demonstration scripts, no repository scan, no separate dress rehearsal; live coverage of four paths added -->
- [x] Run 2 complete: refund path, balances restored. (19 Dec 2026, `evidence/testnet-run-2-refund/`: three wallets, total under the minimum, Refunding, three refunds; each wallet decrypted its own balance after the refund and it equals what it wrapped; the tool wrote `balances-restored.txt`. Recorded by script on `v3.0.0`, not through the hosted app and not on video.)
- [ ] Run 3 complete: abort path, balances restored.
- [ ] Review checklist filled, with each finding fixed or listed as a limit.
- [ ] Contracts verified on the explorer; addresses in the README. Done early in Phase 9; tick this when Phase 9 step 1 is complete.<!-- Updated: Validation Session 2 - Verification moved earlier -->
- [x] Fresh clone: README quick start, builds and all tests passed in clean Docker on 20 Dec. See the [agent review](../../docs/submission/checklist.md) for versions and scope.

## Risk Assessment

### Recording a new below-floor abort

Before setup, set `BSC_TESTNET_RPC_URL` to a BSC testnet archive endpoint that retains transactions, receipts and logs for the entire run. Keep it set for resume and `pnpm exec tsx scripts/check-no-amount-leak.ts evidence/flap-abort`. The [default public RPC](../../docs/keeper.md#limits-to-know) can prune the first blocks before the 24-hour delay expires. If history is missing, repeat the check on an archive endpoint; never skip blocks or report a pass from a partial scan.

This is **not** the stalled-close command for raise B. With an approved funded BSC testnet key in `PRIVATE_KEY`, no keeper watching the factory, and a fresh directory, run `pnpm exec tsx scripts/evidence-run.ts abort evidence/flap-abort 5 900`. It records the Portal multiplier in `floor.json`, aims below the estimated floor and above the raise minimum, and simulates `launch` after unwrap. A revert is recorded in `abort.json` with its block; this is not a mined launch transaction or proof of the cause.

Exit 3 means wait until `abortableAt` (chain seconds), then repeat the identical command with the same directory and wallets. It checks the simulation again before `abortLaunch`, refunds each wallet and writes `balances-restored.txt`. If the simulation succeeds, resolve the raise manually; do not claim a failed launch. Keep `*.private.json` local. Run the leak check on the complete record.

### Risks

| Risk | Signal | Response |
|---|---|---|
| The review finds an inference leak (for example gas differs when the limit zeroes a contribution) | Inference test or reviewer | Fix if it is in our code; if it is inside the token or Zama's library, document it as a limit with the size of the leak |
| Zama's testnet or Flap's Portal is down on the evidence day | Run fails for reasons outside our code | The run is recorded, not live: try again on 10 or 11 Jan; keep the Phase 3 script run as backup evidence |
| Testnet funds run out during repeated runs | Wallets empty | Count the raises before starting: three recorded runs and one rehearsal raise shared with Phase 8, four in all. The earlier reserve covered two. Fund for five before 29 Dec; reuse refunded funds |
| Hardening turns into new features | New code after 9 Jan | Only fixes after the evidence run; anything else goes to "next milestone" in the README |
| Zama's decryption is unavailable after `finalize` during a recorded run | The raise sits in `Unwrapping` | Nothing on chain exits this state. Wait and retry `finalizeUnwrap`; if it lasts past 10 Jan, record the stall as evidence of the stated limit and use the rehearsal raise as run 1 |
| A recorded run fails half way and its wallets are spent | A transaction reverts mid-run | The run tool saves each hash as it goes and resumes from the last step. Spare funded wallets; a failed run keeps its folder and is labelled failed, never deleted |
| The agent review is read as an independent audit | A document says "audited" or "independently reviewed" | Every document says "agent review". The mainnet gate still lists an external audit as outstanding |
| The redeploy is late and the evidence window closes | No verified new factory at the end of 3 Jan | Proposed, for the owner to confirm: the 18 Dec deployment stays the submission deployment, with its recorded runs and disclosed limits (see Rollback) |
| Flap changes a live setting for our factory | `launcherFactoryMultiplier(factory)` (`IPortal.sol:235`) returns a different multiplier or enabled flag than on the previous run; or the Portal pauses creation | Read and record it before every run. For the abort run, choose the total from the reading taken that day. If Flap lowers the floor so far that the run would launch, show the abort on the fork suite only and say so. A creation pause during judging is outside our control: the video and the recorded runs carry the proof |
| Zama changes its BSC testnet contracts before judging ends | Encrypted calls on the frozen deployment start to fail | The FHE addresses are fixed in the factory (`ConfidentialCrowdLauncherFactory.sol:62-64`) and only Flap's Guardian can upgrade. There is no way back after 4 Jan. The recorded runs, their explorer links and the video are the evidence; the README says so |
| The keeper acts on an evidence raise while the run tool is driving it | Two senders for one step; one reverts and the run tool stops | Run the keeper in its single-launcher mode on its own raise, or not at all, while a recorded run is in progress (it watches every launcher of the factory otherwise, `scripts/keeper.ts:476-499`) |
<!-- Updated: Red Team Session 2 - Three risk rows added -->
<!-- Updated: Red Team Session 3 - Three more risk rows: Flap's live settings, Zama's testnet, the keeper racing the run tool -->

Rollback: there is no redeploy to roll back. If the frozen deployment cannot complete a run, the 18 Dec recorded runs stay as the evidence, and the README says which commit each run was built from.<!-- Updated: Red Team Session 2 - No 8 Jan redeploy -->


## Live path checks (19 Dec 2026, BSC Testnet)

Script: `scripts/live-path-checks.ts`. Contribution amounts are random per run and are not printed or stored. State for the timed checks: `docs/evidence/live-path-checks-state.json`.

**Proven live, 19 Dec** (raise `0x369d8adb5966e723921FfB6979E05dB0C890dc81`, via `quick`):

- The vault's relayed claim: a separate relayer wallet submitted Alice's signed claim (`0x4e6cd309b2e78ca593047b179d6171973fcbaa7dae5e6f9841a5433a4f5c9ec1`); a submission from any other wallet reverted first. In `v3.0.0` there is no tip, so this is the claim without one.
- A share converted back to the plain token: `unwrap` `0xa0ac745b59774880857ecbbce1211c00f2edef8b95ea2d989844e713ea286a43`, `finalizeUnwrap` `0x0e0a188c6bd13267c513c7225626821d2b8d50907ce236fbc82d9d8140b4477f`; the plain balance rose by exactly the converted share. This published that share's size, which is the limit `docs/limits.md` describes.
- Earlier the same day: the auditor decrypt (see Phase 8).

**Proven live, 20 Dec** (raise `0xdf5C2977cAf65366305aA579b67B533418c1A641`, run at 09:05 UTC, about 11 minutes after the delay opened):

- `abortLaunch`: `0x43f911ec22f87c58a4d46d18e6b1044d6bb05919af8ba4048d0f675990f84b8d` (384,503 gas). The raise moved from Unwrapping to Refunding (state 2, read back on chain).
- Alice's refund after the abort: `0xb8d67f774183f6774030c91172e40d69601aebdf43e944952a60eb303c0ba93b` (507,706 gas).
- Run by script from the deployer's key, no keeper watching the factory. The script printed that the refund went through; the balance Alice got back was not decrypted in this run, so "balances restored" is not claimed here.

**Waiting on the clock** (set up 19 Dec with `timed-setup`, no keeper watching the factory; both guards were checked to revert early):

| Check | Raise | Opens (chain time) | Command |
|---|---|---|---|
| `abortLaunch`, then Alice's refund after the abort (**done 20 Dec**, see above) | `0xdf5C2977cAf65366305aA579b67B533418c1A641` (closed, finalized, unwrapped, never launched) | 2026-12-20 08:54:12 UTC | `tsx scripts/live-path-checks.ts abort-launch docs/evidence/live-path-checks-state.json` |
| `abortStalledClose`, then a refund | `0xC48b130D11f284FF9964A63F238cc8E69f71D446` (closed, never finalized) | 2026-12-26 08:54:00 UTC | `tsx scripts/live-path-checks.ts abort-stalled docs/evidence/live-path-checks-state.json` |

Both commands print `NOT YET` and exit 3 if the delay has not passed. Do not point the keeper at these two raises: it would launch the first and finalize the second.

Correction: an earlier note here said `abortStalledClose` cannot run live in time. A raise closed on 19 Dec reaches its 7-day timeout on 26 Dec, before the 4 Jan freeze, so it can.

## Recorded runs by script (19 Dec 2026, BSC Testnet, `v3.0.0`)

Tool: `scripts/evidence-run.ts`. Folders hold `addresses.json`, `run.json` (mode, wallet count, sale length), transactions (`transactions.json`, `transactions.md`), `leak-check.txt`, `decrypt-denied.txt` and, for the refund run, `balances-restored.txt`. The wallet keys and plain amounts are in git-ignored `*.private.json` files that stay on the machine that ran it. No amount appears in any committed file.

| Run | Raise | Result | Checks |
|---|---|---|---|
| `evidence/testnet-run-1/` (launch) | `0x00C5a8aa64636B49Bf6D079DFa31F1b8145C849a` | Three wallets contributed different amounts (every wallet wrapped the same amount, so a public wrap says nothing about a contribution), closed, finalized, unwrapped, launched `0xE72059835D679906F7484A751703908de14a7777`, and each wallet claimed its share | Leak check: no contribution amount in 23 transactions, their logs, and the first 128 storage slots and per-wallet mapping entries of the launcher and the vault (1,033 pieces of data). Decrypt-denied: the contributor decrypts, a stranger is refused for the contribution (user and public decryption) and the share |
| `evidence/testnet-run-2-refund/` (refund) | `0x83ad0E86d23C55FedD0f44D11980006Bd1B3f023` | Three wallets, total under the minimum, Refunding, three refunds, balances restored | Same two checks, both pass |

These are the second recording of both runs. The first (commit 965b70b) was replaced after an agent review found that the vault's storage had not been scanned, that each wrap was the contribution plus 10 to 200 tokens and so bounded it, and that the balances claim had no output file behind it. The tool was fixed and both runs were repeated; the first runs' wallets were swept back to the creator.

What these runs are not: they were not made through the hosted app, they have no video, and they do not cover the relayed claim, a swap, the tax vault claim, vesting or the abort. The relayed vault claim and the share conversion ran earlier the same day (see above). The abort run is the two timed raises.
