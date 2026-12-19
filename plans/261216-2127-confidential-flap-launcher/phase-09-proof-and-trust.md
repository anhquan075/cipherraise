---
phase: 9
title: "Proof and trust"
status: in-progress
priority: P1
effort: "about 8d across 18 Dec-5 Jan: the original six items (built 18 Dec) plus about 2d of red-team disclosure work by 2 Jan"
dependencies: [3, 8, 10]
---

# Phase 9: Proof and trust

## Overview

The 18 Dec review of eight rival Flap entries ([report](./reports/researcher-261218-eight-flap-entries-and-enhancements.md)) found that most rivals show a mock Portal, a fork test or a simulated demo. Our recorded launches go through the live Portal on BSC testnet. Judges can only credit that if they can check it in minutes. This phase makes it checkable, answers the objections FHE invites (cost, who must be trusted), and tests one feature rivals lead with (creator vesting).

Non-goals: wallet anonymity claims, a mainnet deployment, an external audit, price discovery, a new token standard.

Findings that shaped this phase, each checked on 18 Dec:

- Flap's own interface says the only launch kind is a direct V2 pool "LP burned to dead" (`contracts/src/flap/IPortal.sol:24`). So an LP lock is already provided by Flap and is not ours to build. Read first from the interface, then observed once on the live pool of recorded run 1: a read on 18 Dec found all but the pair's minimum liquidity at the dead address (the `/proof` LP-burn row, `apps/web/src/lib/proof-ledger.ts:71-77`).<!-- Updated: Red Team Session 3 - The pool was read; the old sentence contradicted the proof page -->
- `contracts/src/flap/` has no vesting primitive. `Distribution` offers an `EXPLICIT` strategy (`Distribution.sol:11`), which is how our launcher already receives its reserve. A creator tranche would have to be held and released by our own contract.
- `ConfidentialCrowdLauncher` has 1,671 B of runtime headroom (22,905 B of 24,576 B, from `forge build --root contracts --sizes --skip Echidna`). The test-only `EchidnaLauncherHarness` is over the initcode limit, so the plain `--sizes` command exits with an error. Production contracts are not affected.
- Whether our deployed contracts are source-verified on an explorer is not recorded anywhere in the repo. Treat as unknown until step 1.
- The repository has no `README.md`. Phase 1 lists it as created, but it is absent, and Phases 5 and 6 say "modify". Phase 9 creates the first version.
- The deployment record exists as two identical copies with no sync script: `contracts/deployments/bsc-testnet.json` (read by `scripts/e2e-testnet.ts`) and `apps/web/src/data/bsc-testnet.json` (read by the web app, `scripts/keeper.ts`, `scripts/keeper.Dockerfile` and `docs/keeper.md`). Any change must be made to both.
- Single-transaction gas for the recorded live runs is already stored in `apps/web/src/data/bsc-testnet.json` (`cipherraise.livePhase3E2E.gasUsed`). Many-wallet gas is not measured.

## Requirements

1. **Source-verified contracts** (lead X). Check which of the addresses in `apps/web/src/data/bsc-testnet.json` are verified on BscScan testnet and Sourcify, verify the rest, and record each link. Keys for the explorer API stay in the host's secret store and never appear in the repo, logs or output.
2. **Trust-assumptions section** (lead Y). On the Visibility page and in the README: what Zama's key and relayer services can and cannot do, what the keeper and any relayer of a gasless claim can and cannot do, what Flap's Guardian can do (it can set the auditor before the first contribution, `ConfidentialCrowdLauncher.sol:288-289`, and it alone can upgrade the launcher beacon, `ConfidentialCrowdLauncherFactory.sol:128-131`), and what the auditor can and cannot decrypt. Facts come from `docs/audit-phase3.md`, `docs/audit-phase4.md` and `docs/mainnet-readiness.md`. No wallet anonymity claim.
3. **Gas table** (lead X). Gas for contribute, close, finalize, launch, claim and `claimTo`, at 1, 10, 50 and 100 wallets, from a script in the repo. One-wallet rows also quote the recorded live figures. State which environment each number came from; Foundry's FHE test setup is not the live coprocessor, and the table says so. Flag any cliff.
4. **Proof ledger page** (lead Y). A `/proof` route listing each claim, the transaction or file that backs it, and one of three labels: proven on testnet, fork or unit test only, not yet proven. Data comes from `bsc-testnet.json` and the evidence folders; no invented figure. The "not yet proven" rows include the open items from Phase 4 (hosted stranger test), Phase 8 (keeper on a live raise, real auditor decrypt, Docker image) and anything step 1 or 3 turns up.
5. **First README** (lead Y, by 24 Dec). Create `README.md`: what CipherRaise is, how to run it, where the addresses and the proof page are, and the "what stays visible" text from `architecture.md`. Phase 5 completes it on 10 Jan and Phase 6 adds the final links.
6. **Creator vesting spike and decision** (lead X). Decide by 24 Dec whether a creator tranche with vesting can be added. Read Flap's Pool Launch docs, `IPortal.sol` and `Distribution.sol`, and answer: can a strategy contract of ours hold a creator tranche and release it over time without touching `contracts/src/flap/`; does the share math still hold; does it fit the launcher's headroom or a helper contract (as `ShareTokenDeployer` does). Write the result to `reports/` and record go or no-go. On a go, build it with the rest of this phase; on a no-go, record why and stop. Outcome: the spike recommended no-go on 18 Dec; the owner overruled it the same day and vesting is built in [Phase 10](./phase-10-contract-changes-and-redeploy.md), with no gate.<!-- Updated: Validation Session 4 - Vesting overruled to go; built in Phase 10 -->

7. **Red-team disclosures** (added 18 Dec, done by 2 Jan). The 18 Dec red team ([security](./reports/red-team-261218-security-adversary.md), [failure modes](./reports/red-team-261218-failure-mode-analyst.md), [assumptions](./reports/red-team-261218-assumption-destroyer.md), [scope](./reports/red-team-261218-scope-and-complexity.md)) found places where our own pages claim more than the contracts do, and where our records give amounts away. None of these needs a contract change. Each is a wording, data or test task in the todo list below. Where the owner chooses a contract change instead, the matching disclosure is reworded to describe the new behaviour. The owner did so on 18 Dec for the relayer tip, the auditor and the two descriptions (`plan.md`, Validation Log, Session 4).<!-- Updated: Red Team Session 2 - Disclosure work added -->
   A second pass the same evening ([security](./reports/red-team-261218-pass2-security-adversary.md), [failure modes](./reports/red-team-261218-pass2-failure-mode-analyst.md), [assumptions](./reports/red-team-261218-pass2-assumption-destroyer.md), [scope](./reports/red-team-261218-pass2-scope-and-complexity.md)) added four disclosures and cut four tasks. Each limit is written once, in `docs/limits.md`; the README, the Visibility page, `/proof` and the judge guide link to it and do not restate it.<!-- Updated: Red Team Session 3 - Four disclosures added, four tasks cut, one home for limits -->

## Files

- Create: `README.md`, `docs/gas-table.md`, a gas script under `scripts/`, `apps/web/src/pages/Proof.tsx` (and its route and a footer link)
- Modify: `apps/web/src/pages/Visible.tsx`, `apps/web/src/data/bsc-testnet.json` and its identical copy `contracts/deployments/bsc-testnet.json` (verification links only; edit both)
- Create: `reports/researcher-<date>-creator-vesting-feasibility.md`
- Red-team disclosures: `apps/web/src/pages/Visible.tsx`, `apps/web/src/components/TrustAssumptions.tsx`, `apps/web/src/lib/proof-ledger.ts` and `apps/web/tests/proof-ledger.test.ts`, both copies of `bsc-testnet.json`, `scripts/e2e-testnet.ts`, `README.md`, `docs/gas-table.md`, `docs/keeper.md`, `architecture.md`, and a new unit test under `contracts/test/unit/`
- Vesting go only: a new helper contract under `contracts/src/` (not `flap/`), its unit and fork tests under `contracts/test/`, updates to `docs/audit-phase3.md`, and a new factory deployment

## Schedule (Vietnam time)

- 18 to 24 Dec: step 1 on the current deployment, step 5 first README, step 6 spike and decision on 24 Dec, step 2 first draft.
- 25 Dec to 2 Jan: step 4 page with the rows known so far. Red-team disclosures (requirement 7) finished by 2 Jan.
- 18 Dec: the owner decided the contract changes (Validation Session 4). They are built in Phase 10 and redeployed on 3 Jan.
- 3 to 4 Jan: redeploy on 3 Jan; re-verify (step 1) and retake the gas table (step 3) on the new contracts; contracts frozen on 4 Jan.
- 5 Jan: ledger final. Phase 5 evidence links to this phase's outputs; its runs start on 4 Jan, on the new deployment.
- A redeploy after 4 Jan would invalidate recorded evidence runs, so there is no later window.

## Implementation steps

1. Check the explorers for each address first, then verify what is missing. Record the links in `bsc-testnet.json`.
2. Run `forge build --root contracts --sizes --skip Echidna` before and after any contract change; the launcher must stay under 24,576 B.
3. Write the gas script against the existing unit test setup; run it once per wallet count; save raw output next to `docs/gas-table.md`.
4. Build the ledger page from data only. Add a test that every row has a link or a file path, and that no row says "proven" without a transaction hash or test name.
5. Write the trust text last, after steps 1 and 3, so it can cite what was verified.
6. Vesting, on a go: tests first (release schedule, nothing released early, share math unchanged, reserve conservation), then the helper contract, then rerun the unit suites and the dual-chain fork suite.

## Verification

- `cmp contracts/deployments/bsc-testnet.json apps/web/src/data/bsc-testnet.json` reports no difference after every edit and after any redeploy.
- Every contract in `bsc-testnet.json` has a working explorer link or an explicit "not verified" label on the proof page.
- `docs/gas-table.md` states its environment per row and the script reproduces it with one command.
- `/proof` renders without scripting for its text, every row links somewhere, and Playwright checks no row is labelled proven without a hash or test name. `pnpm typecheck` and `pnpm run build` stay green.
- The trust section names no capability that is not in a cited file, and makes no anonymity claim.
- `README.md` exists at the repository root and links the proof page, the addresses and the "what stays visible" text.
- Vesting, if taken: `forge test --root contracts` passes, the fork suites pass, the size check passes, and the raise-to-claim run is recorded again on the new factory before 6 Jan.

## Todo

- [x] Check the explorers for each deployed address, then verify the missing ones and record links in both copies of `bsc-testnet.json` (18 Dec: all 9 contracts plus the launcher and vault implementations verified on Sourcify, runtime `match`; links recorded in both copies; BscScan not submitted, no explorer API key was available)
- [x] Create `README.md` (first version)
- [x] Creator vesting spike written up and go or no-go recorded (24 Dec): no-go recommended, see the feasibility report; owner may overrule
- [x] Trust-assumptions section on the Visibility page and in the README
- [x] Gas script and `docs/gas-table.md` at 1, 10, 50 and 100 wallets, environment stated per row
- [x] `/proof` page with a test that no row says proven without a hash or test name
- [x] Vesting recorded as no-go on 18 Dec (later overruled; the build is tracked in Phase 10)
- [ ] Contracts frozen (4 Jan); links and gas table re-taken if redeployed
- [x] Owner confirms or overrules the vesting no-go: overruled on 18 Dec (Validation Session 4). Vesting is built in Phase 10
- [ ] Contract links, gas table, `/proof` rows and the README retaken on the contracts redeployed on 3 Jan
- [x] README and Visibility page: replace "the creator takes no free allocation" with the creator tranche (up to 20%, vested, public, funded by contributors)  (19 Dec: README already states the creator tranche; the Visibility page and trust table say so)
- [x] Reword "encrypted per-wallet cap" wherever it appears (`Visible.tsx:61`, README, `architecture.md`): the limit values are public (`ConfidentialCrowdLauncher.sol:112-114`); what is encrypted is the amount and the check  (19 Dec: `Visible.tsx` and `architecture.md` reworded; the README no longer uses the phrase)
- [x] State the hard-cap oracle in `docs/limits.md`, linked from the Visibility page and the README: a contributor can decrypt whether its own contribution was accepted (`:328-336`), so within one wallet limit of the hard cap, repeated probes reveal the running total. Add a unit test that shows it; that test is the only demonstration (no live script)  (19 Dec: `docs/limits.md`, linked from the README and `/visible`; demonstration test `CapTest.test_hardCapIsAnOracle_refusedProbesRevealTheRunningTotal`)
- [x] Trust table (`TrustAssumptions.tsx`, README): the auditor can work out each wallet's share and dividend from its contribution and public figures, and the grant is permanent; the creator may name itself auditor; the auditor can be changed by the creator or the Guardian until the first contribution (`:287-291`). A relayer paid a non-zero tip can decrypt the tip and so the share (`ShareMath.sol:71-73`, `ConfidentialCrowdLauncher.sol:548-551`), and the signed claim does not name the relayer. The Guardian can, with one beacon upgrade and no timelock (`ConfidentialCrowdLauncherFactory.sol:129-131`), grant itself decryption of every contribution in every raise  (19 Dec: auditor row and Guardian row updated; the relayer-tip and auditor-change parts are listed in `docs/limits.md` as `v2.0.0` only)
- [x] State that a failed raise still reveals its total (`close()`, `:347-355`), and that with one contributor the total is that wallet's amount (recorded run 2). The same holds for a raise that stalls and is aborted: `abortStalledClose` leaves the total handle publicly decryptable (`:353`, `:568-574`)  (19 Dec: `docs/limits.md`, `/visible`, README)
- [x] State that converting a dividend or a refund back to plain tokens shows its size, and from it the contribution; so does converting from the fresh recipient address. The claim panel's warning covers only a whole share today (`ClaimPanel.tsx:242-243`; `CrowdTaxVault.sol:276-278`)  (19 Dec: `docs/limits.md`, `/visible`, claim panel warning widened)
- [x] Add the hosted app to the trust table: it keeps the wallet's Zama decryption keypair and signed permit in the browser's IndexedDB (`apps/web/src/lib/zama.ts:29`), so whoever serves the app's code, or any script running on its origin, can read what that wallet can decrypt  (19 Dec)
- [x] State that two descriptions fixed on chain claim more than the contracts do and cannot be edited after the freeze: `CIPHER_SUMMARY_EN` (`ConfidentialCrowdLauncher.sol:28-29`, used at `:615-626`) and the factory's description (`ConfidentialCrowdLauncherFactory.sol:142-143`). Quote them in `docs/limits.md` beside the accurate wording. The owner chose a redeploy: both strings are corrected in Phase 10, and this entry then describes the previous deployment only  (19 Dec: `docs/limits.md` section 3. The old strings are not quoted: this shallow clone has no copy of the `v2.0.0` source, so only the corrected `v3.0.0` wording is quoted)
- [x] Do not rename the four transaction keys that state an amount. The rename missed consumers (`apps/web/src/pages/Sandbox.tsx:22` reads `run1_aliceOverCap500`; the `gasUsed` map repeats the names) and hid nothing: the Sandbox uses the same amounts as its worked example (`apps/web/src/lib/sandbox-money.ts:34-36`), and the browser test names both: it expects 1,250 on screen and 750 absent from the same panel (`apps/web/e2e/flow.spec.ts:49-50`). State plainly, in the README and `docs/limits.md`, that the two 18 Dec test runs used public demonstration amounts, and correct `README.md:22` ("No per-wallet amount was published"). Keys for runs recorded from now on carry no amount<!-- Updated: Red Team Session 3 - Rename dropped; the 18 Dec amounts are declared public demo values -->  (19 Dec: README and `docs/limits.md` state the 18 Dec amounts are public)
- [ ] Count the FHE cost of each transaction type on paper from Zama's published per-operation table, against the 20,000,000 per-transaction limit, and add it to `docs/gas-table.md` labelled as a count, not a measurement. Not every type has run live: the vault's relayed claim with a tip, `abortLaunch`, a refund after an abort and a share converted back have not, and `abortStalledClose` cannot before the deadline (seven-day wait). Phase 5 runs the first four; until then the count is the only figure for them<!-- Updated: Red Team Session 3 - Premise corrected: four paths had not run live -->
- [x] Replace "9/9" with "ten fork tests, five per chain" everywhere it appears (README, `/proof`, plan). No separate checks document  (19 Dec: no occurrence is left in the README, the app or the docs; the plan files keep it in dated history notes)
- [x] Correct `docs/keeper.md:14` and `docs/gas-table.md:62`, which say the keeper launches and aborts; until Phase 8 item 1 is fixed and proven it does neither  (19 Dec: both docs were already corrected when the keeper repair merged in PR 3)
<!-- Updated: Red Team Session 2 - Ten todo items added; vesting ticks kept, owner confirmation pending -->
<!-- Updated: Validation Session 4 - Vesting overruled to go; three disclosures (relayer tip, auditor change window, on-chain descriptions) now describe the previous deployment, and the documents describe the new behaviour after 3 Jan; two citations corrected -->
<!-- Updated: Red Team Session 3 - Three disclosure items added; key rename, stricter problems() check and checks document dropped. The existing test already fails a testnet row with a missing key (`apps/web/tests/proof-ledger.test.ts:13-20`) -->

## Risks

- The two deployment-record copies drift apart after a redeploy or a link edit.
- Vesting changes `contracts/src/` and is part of the 3 Jan redeploy (Phase 10). Everything this phase produced on the 18 Dec deployment (verification links, gas table, proof rows) is retaken on the new one.
- The gas table can read as production cost. Label the FHE test setup as such.
- The proof page can overstate. Labels come from evidence, never from intent.
- Flap may not allow a vesting strategy to receive the creator tranche. The spike exists to find out.
- Disclosing limits can read as weakness. We assume it will not be marked down; we have no evidence either way. Rivals that disclose (Quietfill, Disclosure Gate) had no visible penalty when we read their pages, but no judging has happened yet. Zama's criteria ask for honest confidentiality design, and a limit a judge finds unstated costs more.<!-- Updated: Red Team Session 3 - Stated as an assumption -->
- Limits written in several places drift apart. One document holds them (`docs/limits.md`); every other surface links to it.

## Unresolved questions

- Is there an explorer API key available to the team for verification, and where is it stored?
- Are Zama confidential wrappers for USDT or USD1 available on BSC testnet? Extra quote assets are not part of this phase and stay out unless decided separately.
- Does Foundry's FHE setup give gas figures close enough to the live coprocessor to publish, or should only live figures be quoted?
- Is there a published Flap pre-audit checklist with nine items? The figure came from a rival's entry.
<!-- Updated: Validation Session 2 - Two copies of the deployment record -->
