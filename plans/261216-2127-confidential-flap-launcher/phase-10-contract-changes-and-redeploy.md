---
phase: 10
title: "Contract changes and redeploy"
status: done
priority: P1
effort: "18-19 Dec: Flap v3.0.0 deployment and review"
dependencies: [3]
---

# Phase 10: Contract changes and redeploy

**Release decision, 20 Dec UTC:** retain the existing Flap v3.0.0 deployment. The four changes shipped early. The [completed checklist](#todo) records the review timing and source coverage limits. The schedule and fallback below describe the original plan, not instructions to deploy again.

## Original scope

On 18 Dec the owner decided, in Validation Session 4, to change the contracts and redeploy once before the 4 Jan freeze. Four changes go into that one redeploy: the relayer tip is removed and the submitter is bound in the signed claim, the auditor is fixed at `initialize`, two on-chain descriptions are corrected, and creator vesting is built. Vesting was recorded as no-go earlier the same day; the owner reopened it and chose to build it with no decision gate.

This replaces three earlier positions: "no contract change by default", the 0 to 500 bps relayer tip from Validation Session 1, and the vesting no-go. The 18 Dec deployment and its two recorded runs become the previous deployment. Every piece of evidence the submission cites is recorded again on the new factory from 4 Jan (Phase 5).

Not in this phase: hiding a failed raise's total, an on-chain minimum number of contributors (Phase 8 item 6 stays off), and a pro-rata redesign of the hard cap. Each stays a disclosed limit.

`contracts/src/flap/` is not touched.

## Requirements

1. **No relayer tip, and the submitter is named.** In `ConfidentialCrowdLauncher` and in `CrowdTaxVault`:
   - `relayerFeeBps` leaves `claimToWithSig` and the signed struct (`ConfidentialCrowdLauncher.sol:88-90`, `:511-517`; `CrowdTaxVault.sol:47`, `:153`). The split in `ShareMath.sol:71-73` and the relayer transfer (`ConfidentialCrowdLauncher.sol:548-551`) are removed.
   - The signed struct gains the address allowed to submit it. The call reverts unless `msg.sender` is that address. The zero address is rejected, so there is no "anyone may submit" form.
   - Result: a relayed claim moves no amount to the relayer, so the relayer can decrypt nothing, and a copied signature is useless to anyone else.
   - Consequence to state in the README and the app: nothing on chain pays a relayer any more. In the demo, the relaying wallet pays the gas itself.
2. **Auditor fixed at `initialize`.** The `auditor` field of `RaiseConfig` (`ConfidentialCrowdLauncher.sol:47-59`) is final. `setAuditor` and its errors are removed. The `AuditorSet` event stays and is emitted from `initialize` only when an auditor is named.
3. **Descriptions corrected.** `CIPHER_SUMMARY_EN`, `CIPHER_SUMMARY_ZH`, the factory's schema description, the vault's `description()` relayer-fee text and the contract NatSpec must not say that only the total is revealed or that a relayer is paid. The new wording says amounts are encrypted, the total is revealed at the close, and addresses are public. The Chinese string says the same as the English one.
4. **Creator vesting.** The design is section 6 of the [feasibility report](./reports/researcher-261218-creator-vesting-feasibility.md):
   - Two public fields in `RaiseConfig`: `creatorBps`, at most 2,000 (20%), and `vestingDuration`, required whenever `creatorBps` is not zero. With `creatorBps` at zero a raise behaves as it does today.
   - In `launch()`, the tranche is cut from the reserved tokens and sent as plain tokens to an OpenZeppelin `VestingWallet` (5.6.1) created by `ShareTokenDeployer`, which now has a `deployVestingWallet` function. The wallet's owner is the creator, meaning the wallet that called `Portal.newLauncher`. `vestingDuration` must be between 30 days and 4 years, a limit added on advice and easy to change. The rest is wrapped and split by contribution as now. `ShareMath.computeShare` is unchanged; `reservedUnits` is computed from the smaller wrapped amount, while `reservedTokens` still holds the full reserve.
   - The tranche is public by design and is not part of the privacy claim.
   - The app and the README say, before anyone contributes, that contributors fund the tranche and what the percentage is.
5. **One redeploy.** New launcher factory and beacon, new `CrowdTaxVaultFactory`, the deployers, all source-verified. Both copies of the deployment record carry the new addresses; the 18 Dec addresses and transaction hashes stay in the record under a section named as the previous deployment.

## Files

Consumers found by search on 18 Dec. The list is what must change together; none may be left on the old interface.

- Contracts: `contracts/src/ConfidentialCrowdLauncher.sol`, `contracts/src/ShareMath.sol`, `contracts/src/vault/CrowdTaxVault.sol`, `contracts/src/ConfidentialCrowdLauncherFactory.sol`, `contracts/src/vault/CrowdTaxVaultFactory.sol`, `contracts/script/Deploy.s.sol`
- `contracts/src/ShareTokenDeployer.sol` (gains `deployVestingWallet`; no separate vesting contract is written) and the new unit test file `contracts/test/unit/CreatorVesting.t.sol`
- Tests that name the tip: `contracts/test/unit/Eip712Claim.t.sol`, `ShareMath.t.sol`, `TaxVault.t.sol`
- Test that names `setAuditor`: `contracts/test/unit/Access.t.sol`
- Tests and harnesses that build a `RaiseConfig`: `contracts/test/unit/BaseUnitTest.sol`, `Cap.t.sol`, `FuzzAndInvariant.t.sol`, `contracts/test/fork/FlapLaunchForkBase.sol`, `contracts/test/echidna/EchidnaLauncherHarness.sol`. `contracts/test/spike/SpikeF2_BeaconFHE.fork.t.sol` also builds one and is throwaway code: update it only if it stops the build
- Web app, tip and signing: `apps/web/src/components/ClaimPanel.tsx`, `apps/web/src/components/VaultPanel.tsx`, `apps/web/src/lib/contracts.ts` (ABI and typed data)
- Web app, raise configuration: `apps/web/src/pages/Create.tsx`, `apps/web/src/lib/raise-form-validation.ts`, `apps/web/src/components/RaiseStatus.tsx`, `apps/web/src/components/MyAmount.tsx`, `apps/web/src/pages/Raise.tsx`
- Scripts: `scripts/e2e-testnet.ts` (claim signing, the version check `v3.0.0`, the launch gas limit and the configuration), `scripts/keeper.ts` and `scripts/keeper-decision.ts` (launch gas limit), `apps/web/src/lib/post-deadline-steps.ts` and `apps/web/src/lib/sandbox-contract-flow.ts`
- Records: `contracts/deployments/bsc-testnet.json` and `apps/web/src/data/bsc-testnet.json`, kept identical
- Docs: `docs/audit-phase2.md` and `docs/audit-phase4.md` (both name `setAuditor`), `docs/audit-phase3.md`, `docs/gas-table.md`, `README.md`

## Original schedule (superseded, Vietnam time)

- 19 to 24 Dec: tests first. Relayed claim without a tip and with a bound submitter, in the launcher and the vault: a submitter other than the named one reverts, the zero address reverts, replay and tamper still revert. Auditor cannot be changed after `initialize`. Vesting: the split conserves the reserve, nothing is released early, claims are unchanged, and the sum of claims never exceeds `reservedUnits`.
- By 26 Dec: the checklist review of the current contracts (Phase 5 step 1). Any finding that needs code goes into this redeploy.
- 25 Dec to 1 Jan: the four changes, with the size check after each one. Dual-chain fork suite. Slither and Echidna run again on the changed contracts (Phase 8 item 3). Web app and script moved to the new interface.
- 2 Jan: an agent with a fresh context reviews the whole contract diff against the Phase 5 checklist. Fixes the same day.
- 3 Jan: deploy, verify, update both copies of the record, retake the gas table, point the web app at the new addresses.
- 4 Jan: contracts frozen. Phase 5 evidence runs start.

## Implementation steps

1. Write the failing tests listed in the schedule.
2. Remove the tip and bind the submitter in the launcher, then in the vault. Keep the two signed structs identical in shape.
3. Remove `setAuditor`.
4. Replace the three description strings.
5. Add the vesting fields, the vesting contract and its deployer; carve the tranche in `launch()`.
6. Run the size check, the unit tests, both fork suites, Slither and Echidna. Use `ak host gate --` for each.
7. Move `apps/web` and `scripts/e2e-testnet.ts` to the new interface in the same change set, so no signature is built for the old struct.
8. Agent review of the diff; fix; redeploy; verify; update the records and the gas table.

## Verification

- `forge build --root contracts --sizes --skip Echidna` shows the launcher under 24,576 B. Today it is 22,905 B; the vesting probe alone added 578 B. The size after all four changes has not been measured.
- `forge test --root contracts` passes, with the new tests included. Both fork suites pass.
- A relayed claim sent by an address other than the one signed for reverts, in the launcher and in the vault.
- `pnpm typecheck`, the unit tests and `pnpm run build` pass in `apps/web`.
- `cmp contracts/deployments/bsc-testnet.json apps/web/src/data/bsc-testnet.json` reports no difference.
- Every new address is source-verified, and `/proof` links to the new verification, not the old.

## Todo

- [x] Tests first for all four changes
- [x] Tip removed and submitter bound, launcher and vault
- [x] `setAuditor` removed
- [x] Three description strings corrected
- [x] Vesting contract, deployer, config fields and the split in `launch()`
- [x] Size check, unit tests, both fork suites, Slither and Echidna
- [x] Web app and script on the new interface
- [x] Agent review of the diff on 2 Jan (done 19 Dec, after the redeploy and not before it, by an Opus subagent with a fresh context; labelled an agent review, not an audit. The repo has no separate v2-to-v3 commit, so it read the current source against the checklist. No high or medium finding; 80 of 80 forge tests pass. One low and two informational findings, written into `docs/limits.md` and not fixed in code, because the contracts are deployed: a vault signed claim cannot be withdrawn before its deadline, the vault still reports `v2.0.0`, and the auditor guarantee depends on the Guardian)
- [x] Redeploy, verify, both record copies, gas table (done 19 Dec; reused the live quote tokens and adapters; the two beacons were not submitted to Sourcify)
- [x] README and app state the creator tranche and who pays for it, and that relayed claims pay no relayer

## Risks

- The window was already overbooked before this phase was added (second red-team pass, finding 3), and vesting was chosen with no decision gate. If any one change is late, the whole redeploy is late.
- If the new factory is not deployed and verified by the end of 3 Jan, there is no time to record evidence on it. Proposed fallback, for the owner to confirm: the 18 Dec deployment stays the submission deployment with its limits disclosed, as Phase 5's rollback line already says.
- Launcher size. Headroom today is 1,671 B. Removing the tip and `setAuditor` should free some of it, and vesting uses some; neither figure for the combined change exists yet.
- Vesting ends the claim "the creator takes no tokens and no fees". Contributors fund the tranche: with a 10% tranche they hold 90% of the tokens their money bought at the launch price. Said plainly before they contribute, or it reads as a hidden allocation.
- The signed struct changes. A signature made for the old struct fails on the new contracts, so the app, the script and the contracts must move together.
- With no tip, nothing pays a relayer. "Gasless claim" then depends on someone relaying at their own cost; the documents say who does it in the demo.
- All 18 Dec evidence is on the old factory. Until Phase 5 records new runs, `/proof` has no testnet row for the new deployment.

## Resolved questions

- Resolved: submit on Flap v3.0.0. The 4 Jan freeze stays in place.
- The Portal accepted a 10% creator tranche with 30-day vesting in [Run 4](../../evidence/testnet-run-4-full-flow/).
- [Both fork suites](../../evidence/fork-suite.txt) passed `test_fork_creatorTrancheSplitsVestsAndIsTaxedLikeAnyHolder`. This tests the creator sale on forks with mocked FHE, not a live creator sale.
