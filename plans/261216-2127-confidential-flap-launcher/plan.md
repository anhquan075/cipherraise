---
title: "Confidential crowd launcher for Flap Pool Launch"
description: "Primary hackathon entry (Flap + Zama tracks): a Flap Launcher & CrowdTaxVault on BSC testnet where contribution, share, and tax-dividend amounts stay encrypted with Zama FHE, only the total is revealed, and the token launches through Flap's live Portal, with dual-chain (BSC 56 & 97) fork tests, five per chain. Optional OpenFour adapter for the Four.meme track."
status: in-progress
priority: P1
effort: "30d calendar; standalone primary project (X contracts, Y web & evidence)"
tags: [feature, contracts, frontend, experimental]
blockedBy: []
blocks: []
created: 2026-12-16
---
<!-- Updated: Validation Session 1 - Promoted to standalone P1 project; CrowdTaxVault P1 + EIP-712 claimTo; dual-chain 9/9 Flap fork suite + 30s Judge Sandbox; kept Phase 7 as optional P3 -->

# Confidential crowd launcher for Flap Pool Launch

## Overview

Primary entry for the BNB Chain Privacy Hackathon in this standalone `ciperraise` repository. Working title: **CipherRaise**.

In a crowd-funded token launch, every contribution is public. Large contributors are copied, targeted or front-run, and small ones are shown up. Existing privacy entries in the Flap track either emit plaintext deposit amounts and deterministically link funders to stealth addresses (ShadowFlap), or use hash commit-reveal that exposes every bid at reveal without integrating Flap Pool Launch (SealedFlap). Meanwhile, live privacy pools like Velumi only handle post-launch admitted tokens.<!-- Updated: Validation Session 1 - Grounded competitor positioning -->

CipherRaise is a Flap Launcher where each contribution amount is encrypted on chain (Zama FHE) and the contract never reveals it. The contract adds the encrypted amounts, reveals only the total, launches the token through Flap's live Portal with that total as pool liquidity, and pays each contributor their share as an encrypted balance. A holder can still give their own amount away, for example by converting their whole share to a normal token in one step; the app warns before that.

- Deadline: 15 Jan 2027 23:59 UTC. Internal submit target: 15 Jan 12:00 UTC. Times below are Vietnam time.
- Tracks: **Flap** ($5,000, split pending) is the main track. The same build fits **Zama** (10,000 cUSDT; first prize 3,500), whose idea list names "sealed-bid allocations for token sales and launchpads". **Four.meme** ($5,000) only through the optional Phase 7.
- Staffing: standalone primary project (`priority: P1`) — role **X** owns contracts/forks/spikes from 17 Dec, role **Y** owns the web app, Judge Sandbox, evidence, and submission (with optional Phase 7 gated on 5 Jan only if Phase 5 has dedicated cover).<!-- Updated: Validation Session 1 - Standalone P1 staffing -->
- Research behind this plan: [Four.meme, Flap and rules research](./reports/researcher-261216-2105-fourmeme-flap-tracks.md) and [Competitive deep research: ShadowFlap, Blind Launch by SealedFlap, and Velumi](./reports/researcher-261217-competitors-shadowflap-sealedflap-velumi.md) and [Eight rival Flap entries and enhancements](./reports/researcher-261218-eight-flap-entries-and-enhancements.md).

Phase 1 has a 20 Dec go/no-go gate. See the [spike results and outstanding owner decisions](../../docs/decisions/2026-12-20-go-no-go.md). The launch and refund have run; the hosted five-wallet recording has not.

## What we claim

Eight rival Flap entries were reviewed on 18 Dec ([report](./reports/researcher-261218-eight-flap-entries-and-enhancements.md)) and re-read on 20 Dec ([report](../reports/261220-researcher-rival-entries-reread.md)). The number beside each name is the entry's HackQuest like count on 20 Dec.

| Entry | What it hides, and until when | Real Flap launch shown | How we know |
|---|---|---|---|
| Poodfun (581) | The link between the buyer and the claiming wallet, with Groth16 proofs. Not a sealed raise: the V2 launch is public first, and deposits, exits and pool trades are public | A test-portal harness is reported; no official launch established | Own repository read (README), 18 Dec |
| CloakFlap (514) | The amount until reveal, behind a fixed deposit, and the recipient until claim. Depositor, deposit value and timing are public; the reveal publishes the amount, and the claim links ticket to recipient | No: its own mock Portal, self-deployed on BSC testnet | Own repository read, 20 Dec |
| ShadowFlap (295) | Which address receives the payout, until disclosure. The funding amount is public (`msg.value` in `Committed`) and `commitId` links the funder to `stealthSigner` | Fork tests only | Source read, 17 Dec; its repository has since been deleted, and its HackQuest text agrees with this row |
| VeilLaunch for Flap (240) | An amount until reveal. The reveal publishes amount and beneficiary | No: local mock Portal | Research run; its repository has since been deleted, and its HackQuest text agrees with this row |
| Blind Launch by SealedFlap (221) | A bid until reveal. The full bid book is public afterwards | No: `withdrawProceeds()` sends BNB to the beneficiary and no token launches | Source read, 17 Dec |
| Velumi (141) | Post-launch trading and private claims from Flap dividend vaults, through ZK notes. Not a launcher | Not a launcher: a privacy pool deployed on BSC mainnet (`0x52D0…81E1`, unverified); no public source | HackQuest page and chain read, 20 Dec |
| SignalX Private Launch (122) | The amount until reveal, with one fixed ticket per wallet; the reveal publishes it | No: a launcher is deployed on BSC testnet but has never launched (read 20 Dec); the hosted demo is simulated | Own repository read and chain read, 20 Dec |
| SealedLaunch (120) | Bid price and quantity until reveal, with real price discovery. The full book is public afterwards | Partial: launchers created and commit and reveal run through the real Portal; the token launch reverted in simulation and was not broadcast | Own repository read (README), 18 Dec |
| CipherRaise | Every amount on chain, for the whole raise, from everyone except a named auditor and with the limits listed below. Only the total raised is revealed; claims and tax dividends stay encrypted | Yes: run 1 launched a token through the live Portal on BSC testnet and run 2 refunded; fork tests on chains 56 and 97 with the FHE layer mocked | Our code and recorded transactions |

Beyond hidden amounts, CipherRaise adds the following. None of the eight checks a cap under encryption or keeps shares and dividends encrypted. Some offer a public per-wallet ticket (SignalX, SealedLaunch), claims to another address (VeilLaunch, ShadowFlap, CloakFlap, Poodfun) or private dividend claims through ZK notes (Velumi, Poodfun). All eight were re-read on 20 Dec; two repositories have since been deleted.

**20 Dec follow-up.** [FogLaunch](https://www.hackquest.io/projects/FogLaunch-aGn4Ec) is listed for Flap, Zama and Nym. It combines a uniform public deposit with encrypted voting. Its [Portal launch](https://testnet.bscscan.com/tx/0x657d8d8d9aebe90dffae2713a16617c8b7044c2ff296a660be49b274b4a48ce8) succeeded in block 149308737. [Spotlesssoul's SealedLaunch](https://www.hackquest.io/projects/SealedLaunch-PcElWh) also [launched](https://testnet.bscscan.com/tx/0x25bb77124791256cb0a7bdb89bc7b2aa17a61319dcfac8dcbd8034d8d350acaf) in block 149194378. It is not [Ardi Ketong's entry](https://www.hackquest.io/projects/SealedLaunch) in the table. Both receipts contain events from the official Portal. Neither proves private payouts. Lead with encrypted caps, shares and tax dividends, not exclusivity. Re-check on 5 Jan.

- A per-wallet limit and a hard cap checked under encryption. The limit values are public (`uint64 public` in `ConfidentialCrowdLauncher.sol:112-114`); what stays hidden from onlookers is whether a contribution was accepted or refused.
- No walk-away problem: funds move at contribution and every claim costs the same, so no non-reveal penalty or bidder cap is needed.
- Encrypted `cTOKEN` shares and encrypted `CrowdTaxVault` dividends, claimable to another address with `claimTo` or an EIP-712 relayed signature.

What stays public, and we say so: who took part, when, the total raised, and any amount a holder later converts back to a normal token. Converting the whole share in one step gives away the share, and with it the contribution. With few contributors, whoever controls all the other wallets can work out the last one's amount from the total. Zama hides amounts, not addresses.

Limits found by the 18 Dec red team, each read in source and none yet stated in the README or the app (tasks in Phase 9):

- **The hard cap is an oracle.** A contributor can decrypt their own result, so they learn whether a contribution fitted under the cap. Within one wallet limit of the cap, refused contributions that cost only gas reveal the running total, and from it a contribution made between two probes (`:328-331`, `:336`).
- **A relayed claim with a tip tells the relayer the share.** The tip is a percentage of the encrypted share and the relayer can decrypt what it receives, so share and contribution follow by arithmetic. The signature does not name the relayer, so whoever submits first learns it (`ShareMath.sol:71-73`; the signed claim is checked at `ConfidentialCrowdLauncher.sol:522-524` and the relayer is paid at `:548-551`). A tip of zero leaks nothing.
- **A failed raise still reveals its total.** `close()` always publishes the total (`:347-355`). Run 2 had one contributor, so its total is that wallet's amount.
- **An auditor learns more than contributions.** Shares and dividends follow from a contribution and public numbers. The creator may name itself, the grant is permanent and can be passed on, and the auditor can be set until the first contribution lands (`:287-291`, `:338`).
- **Our own records named the test amounts.** Transaction keys such as `run1_aliceContribute1250` are in the deployment record that ships in the web app, and the Sandbox shows the same amounts as its worked example (`apps/web/src/lib/sandbox-money.ts:34-36`). The keys stay; the README says the two 18 Dec runs used public demonstration amounts. Later runs publish none.
- **Converting a dividend or a refund back shows its size.** So does converting from the fresh recipient address. The amount leads back to the contribution by public arithmetic (`CrowdTaxVault.sol:276-278`); the app warns only for a whole share today.
- **The hosted app holds decryption material.** The wallet's Zama keypair and signed permit sit in the browser's IndexedDB (`apps/web/src/lib/zama.ts:29`), so the party serving the app is trusted.
- **Two descriptions fixed on chain overclaim** (`ConfidentialCrowdLauncher.sol:28-29`, `ConfidentialCrowdLauncherFactory.sol:142-143`) and cannot be edited on a deployed factory.
- **Four paths have never run on the live network:** the vault's relayed claim with a tip, `abortLaunch`, a refund after an abort, and a share converted back. `abortStalledClose` needs a seven-day wait and stays fork-tested. Phase 5 runs the first four.
<!-- Updated: Red Team Session 3 - Citation corrected; key rename dropped; four limits added from the second pass -->

On 18 Dec the owner chose one redeploy on 3 Jan (Phase 10). It removes the relayer tip and names the submitter in the signed claim, fixes the auditor when the raise is created, and corrects the two descriptions, so those three limits then describe the 18 Dec deployment only. It also adds a creator tranche of up to 20%, vested and public, which contributors fund; the earlier line "the creator takes no tokens" no longer holds for a raise that sets one.
<!-- Updated: Validation Session 4 - Redeploy decided; three limits removed, creator tranche added -->
<!-- Updated: Red Team Session 2 - Qualified the claims and listed five limits found in source -->

Sources: 17 Dec for ShadowFlap, SealedFlap and Velumi (`SealedCrowdLauncher.sol`, `StealthClaimVault.sol`, `SealedFlapAuction.sol`, `velumi.xyz`); 18 Dec for the rest (an Exa Agent run, plus our own reading of the Poodfun and SealedLaunch repositories). Rows marked "not re-read" rest on that run alone. Any entry can change before the deadline; we check the track's entries again on 5 Jan.
<!-- Updated: Validation Session 2 - Replaced the three-rival table with all eight entries -->

## What we build

| # | Deliverable | Priority |
|---|------|----------|
| 1 | `ConfidentialCrowdLauncher`: a contribution is one confidential transfer with a callback; per-wallet limit and hard cap checked under encryption (the limit values are public); close; reveal of the total only; refund path | P1 |
| 2 | `ConfidentialCrowdLauncherFactory` on Flap's `LauncherFactoryBase`, so launchers are created through `Portal.newLauncher`. Launchers are proxies, so the FHE setup runs in `initialize` | P1 |
| 3 | Launch through `Portal.launchTaxTokenV2` on BSC testnet with the revealed total as pool liquidity, and `abortLaunch()`: if no launch happens within 24 hours of the reveal, anyone can open refunds | P1 |
| 4 | Confidential claim: each contributor's share (`contribution × reserved / total`) paid as an encrypted `cTOKEN` balance (or encrypted ledger fallback if spike F3 requires), with `claimTo(recipient)` + EIP-712 gasless relayed claim (no tip; the signature names its submitter, Phase 10) | P1 |
| 5 | Web app + 30s Judge Sandbox: create a raise, contribute, close and launch, claim, convert back; our own launch page in the style of Flap's launcher; zero-wallet Judge Sandbox, live dual-chain Portal telemetry, in-browser `0x7777` salt miner, and Plaintext vs Commit-Reveal vs FHE leak comparator | P1 |
| 6 | Evidence + Dual-chain Flap fork suite: three recorded live runs on BSC testnet (launch, refund, abort), leak-check & decrypt-denied scripts, PLUS `10/10` dual-chain (BSC Mainnet 56 & Testnet 97) Foundry fork tests (seven tests per chain, FHE mocked) including Beacon upgrade survival; the "9/9 Flap pre-audit checks" wording is not used | P1 |
| 7 | Threat model, "what stays visible" page, misuse risks and limits | P1 |
| 8 | `CrowdTaxVault` + `CrowdTaxVaultFactory` (Flap `pl-v1` `DirectLaunchVaultBase` + `vaultUISchema()`): captures trading tax and pays contributors pro-rata encrypted `cQUOTE` dividends via `claimTo(recipient)` & EIP-712 gasless relay | P1 |
<!-- Updated: Validation Session 1 - Promoted CrowdTaxVault to P1, added claimTo/EIP-712, dual-chain 9/9 fork suite, and 30s Judge Sandbox -->
| 9 | Auditor view: the creator can grant one address the right to decrypt contributions | P2 |
| 10 | OpenFour adapter: the same raise buys a launch through a forked OpenFour on BSC testnet (Four.meme track) | P3 |
| 11 | Proof and trust (Phase 9): source-verified contracts, a `/proof` page separating what is proven on testnet from what is only simulated, a trust-assumptions section, a gas table, and a first README | P1 |
| 12 | Creator vesting for the launched token: a public tranche of up to 20% of the reserve, released linearly, built without touching `contracts/src/flap/` (Phase 10). The 18 Dec spike recommended no-go and the owner overruled it. Flap already burns the pool LP to the dead address (`IPortal.sol:24`), so an LP lock is not ours to build | P1 |
<!-- Updated: Validation Session 2 - Added deliverables 11 and 12 -->

Not building: a mainnet deployment (Flap mainnet needs an audit; Zama is on BSC testnet only), hidden participant addresses, an auction with price discovery, a hosted relayer service (anyone can relay a signed claim), a new token standard.<!-- Updated: Validation Session 2 - Clarified relayer wording -->

## What we need

| Need | Detail | By |
|---|---|---|
| Public GitHub repo, MIT licence | Dedicated `ciperraise` repo. Commits from day one | 17 Dec |
| HackQuest project entry | Register CipherRaise; track Flap (plus Zama if multi-track confirmed) | 18 Dec |
| Testnet BNB | Unknown amount until spike F1. Worst case about 2-3 tBNB per launch (the liquidity floor). Faucets give far less per day, so start collecting on 17 Dec with every team wallet and ask in the BNB Hack Telegram | 17 Dec |
| Flap contact | Ask Flap (Telegram or the hackathon channel): enable our factory on testnet, enable Zama's `USDCMock` as a quote asset (it has a public mint and an official confidential wrapper, which would remove the testnet BNB problem), confirm the UI template branch, final track requirements | 18 Dec |
| Zama workshop | 22 Dec, 10:00 UTC. X attends | 22 Dec |
| Tooling | Foundry, Node 22+, pnpm, Vite, React, viem, `@zama-fhe/sdk` (preset `bscTestnet`, chain 97, hosted testnet relayer, no API key) | 17 Dec |
| Solidity packages (pin exact versions) | `@fhevm/solidity`, `@openzeppelin/confidential-contracts` (ERC-7984 and its ERC-20 wrapper), Flap's base contracts from `flap-sh/FlapPoolLaunchVaultExample` (MIT) | 17 Dec |
| Reference | Flap docs (`docs.flap.sh`, Pool Launch pages); Flap's `CrowdLauncher.sol`, the closest starting point; Zama docs (public decryption, Foundry template); Flap UI template `flap-sh/flap-vault-component-template` | 17 Dec |
| Hosting | Static hosting for the app (e.g., Cloudflare Pages / Vercel) | 5 Jan |
| X account, screen recorder | X thread (Zama asks for a thread) and a 3-minute video | 11 Jan |

Budget: zero real funds. Testnet only.

## Phases

| # | Phase | Status |
|---|-------|--------|
| 1 | [Phase 1: Spike and go/no-go](./phase-01-start.md) | Done |
| 2 | [Phase 2: Confidential raise contracts](./phase-02-confidential-raise-contracts.md) | Done (Hardened v2.0.0 + `40/40` unit/fuzz PASS + live `scripts/e2e-testnet.ts` verified) |
| 3 | [Phase 3: Flap launch and confidential claim](./phase-03-flap-launch-and-confidential-claim.md) | Done (`10/10` BSC 97+56 fork PASS + `docs/audit-phase3.md` + live `0x7777` launch, claims, V2 swap tax & `CrowdTaxVault` dividends on Chain 97) |
| 4 | [Phase 4: Web app](./phase-04-web-app.md) | In progress (six routes built and redesigned; the hosted "stranger completes the flow" gate is not yet verified) |
| 5 | [Phase 5: Testnet evidence and hardening](./phase-05-testnet-evidence-and-hardening.md) | In progress (19 Dec: two of the four never-run-live paths proven on testnet and two waiting on the clock, 20 and 26 Dec; no success box ticked yet: the five-wallet run tooling, three recorded runs, leak and decrypt-denied checks, fork-suite output and fresh-clone check are not started) |
| 6 | [Phase 6: Submission package](./phase-06-submission-package.md) | Pending |
| 7 | [Phase 7: OpenFour adapter for Four.meme (optional)](./phase-07-openfour-adapter-for-fourmeme.md) | Pending |
| 8 | [Phase 8: Novelty and production hardening](./phase-08-novelty-and-production-hardening.md) | In progress (items 1-5 built and tested; the keeper's launch and abort path was repaired on 19 Dec and a raise went from Open to Launched under the keeper in Docker on testnet, and a real auditor wallet decrypted on testnet; still unproven live: `abortLaunch`, `abortStalledClose` and a reverted launch reaching the abort branch on chain; item 6, the on-chain minimum contributors, is off: the owner's redeploy does not include it) |
| 9 | [Phase 9: Proof and trust](./phase-09-proof-and-trust.md) | In progress (seven of the eight original boxes ticked on 18 Dec; the vesting no-go was overruled by the owner and the build moved to Phase 10; red-team disclosure tasks added; links, gas table and proof rows to be retaken after the 3 Jan redeploy) |
| 10 | [Phase 10: Contract changes and redeploy](./phase-10-contract-changes-and-redeploy.md) | Pending (decided 18 Dec: no relayer tip and a bound submitter, auditor fixed at creation, descriptions corrected, creator vesting; one redeploy on 3 Jan) |

### Schedule (Vietnam time)

| Phase | Dates | Lead | Depends on | Gate at the end |
|---|---|---|---|---|
| 1 | 17-20 Dec | X | none | Go/no-go, 20 Dec evening |
| 2 | 21-28 Dec | X | 1 | Raise, close, reveal and refund pass unit tests and one run on live testnet |
| 3 | 29 Dec-4 Jan | X | 2 | One full raise launches a token on BSC testnet and two wallets claim; one aborted raise refunds |
| 4 | 29 Dec-7 Jan | Y | 2 (uses 3 from 4 Jan) | A stranger can complete the flow in the hosted app; scope checkpoint 5 Jan |
| 5 | 22 Dec-11 Jan | X, Y | 3, 4, 9, 10 | Contract review closed by 26 Dec, before the owner's contract decision; run tooling done by 3 Jan; three evidence runs recorded 4-9 Jan on the contracts redeployed on 3 Jan; app and docs freeze 12 Jan |
| 6 | 11-15 Jan | Y | 5 | Submitted by 15 Jan 12:00 UTC |
| 7 | 6-11 Jan | X | 3; decision on 5 Jan | Optional. Same days as Phase 5, so it runs only if someone other than X can carry X's part of Phase 5 |
| 8 | 18 Dec-8 Jan | X, Y | 3 | Keeper, privacy-floor meter, Slither and Echidna results, auditor view and mainnet gate done by 8 Jan; keeper launch and abort fixed by 30 Dec and proven on one live raise on the redeployed contracts, 3-5 Jan, from a hosted container; item 6 off |
| 9 | 18 Dec-5 Jan | X, Y | 3, 8, 10 | Contracts verified and linked, gas table, `/proof` page, trust section and first README done; vesting no-go recorded 18 Dec and overruled the same day; red-team disclosures and wording fixes done by 2 Jan; links, gas table and proof rows retaken on 3-4 Jan; contracts frozen 4 Jan |
| 10 | 19 Dec-3 Jan | X | 3 | New launcher factory and vault factory deployed and source-verified on 3 Jan with all four changes, size check and both fork suites green |

**One contract freeze.** Contracts freeze on 4 Jan and the deployment that exists then is the final one. There is no redeploy on 8 Jan. 12 Jan is the freeze for the app and the docs.

**Contract-change decision, taken 18 Dec (Validation Session 4).** The owner chose one redeploy before the freeze, carrying four changes: the relayer tip removed and the submitter bound in the signed claim (launcher and vault), the auditor fixed when the raise is created, the two on-chain descriptions corrected, and creator vesting built with no decision gate. The work is Phase 10: tests and build 19 Dec-1 Jan, an agent review of the diff on 2 Jan, redeploy and verification on 3 Jan. Hiding a failed raise's total, the on-chain minimum of contributors and the pro-rata hard cap are not taken and stay disclosed limits. The 18 Dec deployment becomes the previous deployment, and every piece of evidence is recorded again on the new one in 4-9 Jan. Proposed fallback, for the owner to confirm: if no verified new factory exists at the end of 3 Jan, the 18 Dec deployment stays the submission deployment.<!-- Updated: Validation Session 4 - Decision taken; replaces the 27-28 Dec proposal and the no-change default -->
**Work before 4 Jan was overbooked.** The scope reviewer of the second pass counted about 13 person-days of tasks in 29 Dec-3 Jan and about 22.5 days of work in about 21; the plan's author did not re-derive the figures. The second pass therefore cut five tasks the first pass had added: three adversary-demonstration scripts, a repository scan, a stricter `problems()` check, a separate dress rehearsal and a pre-audit-checks document. The owner then added Phase 10 to the same window, with vesting ungated; this is the plan's largest schedule risk and has a row under Top risks.
<!-- Updated: Red Team Session 2 - Single freeze date, Phase 5 window widened, contract-change decision added -->
<!-- Updated: Red Team Session 3 - Decision moved after the review; five duplicate tasks cut; Phase 5 starts 22 Dec -->

## Criteria mapping

Flap's criteria are marked preliminary; no weights are published.

| Track | Criterion | What earns it here | Phase |
|---|---|---|---|
| Flap | Pool Launch integration | Launcher & Vault factories on Flap's `LauncherFactoryBase` / `DirectLaunchVaultFactoryBase` (`pl-v1` + `vaultUISchema()`); created by `Portal.newLauncher`; real `launchTaxTokenV2` on testnet; dual-chain (56 & 97) fork suite, seven tests per chain with FHE mocked; Flap's launch-page component; contracts source-verified and linked from a proof page | 3, 4, 9 |
| Flap | Privacy design | The contract never reveals an amount; only the total is revealed; encrypted shares & `CrowdTaxVault` dividends with EIP-712 `claimTo`; written threat model with what stays public; a trust-assumptions section naming who can do what | 2, 3, 5, 9 |
| Flap | Originality and utility | Encryption instead of commit-reveal; limits checked under encryption so a refusal is not visible to onlookers; no walk-away problem; gasless `claimTo` to fresh recipient wallets; tax revenue paid as encrypted dividends | 2, 3 |
| Flap | Working prototype end to end | Hosted app with 30-second zero-wallet Judge Sandbox + live dual-chain Portal telemetry + three recorded testnet runs with transaction hashes; a proof page separating what is proven on testnet from what is only simulated; published gas figures | 4, 5, 9 |
| Zama | Use case and confidentiality design | A confidential raise that ends in a real launch on a third-party protocol, with trading-tax dividends that stay encrypted afterwards. Zama's idea list names "sealed-bid allocations", which is an auction with price discovery; we do not build one, and "encrypted contributions, public total" already won in Season 2 (Covalent, SealPad), so the write-up leads with the launch, the dividends and the proof page. It must answer Zama's question "would the application break if the data were public?"; what is encrypted, who can decrypt what | 2, 3, 5, 6 |
| Zama | Function, UX, mainnet readiness | BSC testnet deployment, live demo + Judge Sandbox, fork tests against Flap's Portal on both chains (FHE mocked, since Zama is not on BSC mainnet), limits and next steps stated | 3, 4, 5, 6 |
<!-- Updated: Red Team Session 2 - Zama rows reframed after the 18 Dec all-tracks research; cap wording corrected -->
<!-- Updated: Validation Session 1 - Updated criteria mapping for Vault P1, EIP-712 claimTo, dual-chain fork suite, and Judge Sandbox -->

## Success Criteria

- [x] On BSC testnet, at least three wallets contribute different amounts (Phase 5 aims for five), the raise closes, a token launches through Flap's Portal, and each wallet claims. All transaction hashes recorded; runs recorded after 18 Dec use names that do not state an amount. See `evidence/testnet-run-1/transactions.md` (three wallets, scripted).
- [ ] No contribution amount and no claim amount appears in any transaction input, event or storage slot of that run. A script in the repo checks this. Run 1 scanned contributions only, not shares; a new run is needed.
- [x] The total raised is revealed with a proof checked on chain, and equals the liquidity sent to the pool. See `contracts/test/unit/Launch.t.sol` (pool balance) and run 1 (finalize and launch).
- [x] [Cap tests](../../contracts/test/unit/Cap.t.sol) check same-call returns over either limit and demonstrate the hard-cap inference risk described in the README and Visibility page. [Inference tests](../../contracts/test/unit/Inference.t.sol) compare event signatures and FHE operation order for accepted and refused deposits. Mocked FHE only, not proof of equal live gas or privacy against all observers.
- [x] A raise below its minimum refunds every contributor without revealing any individual amount. The total is revealed even when the raise fails, and the README and the app say so. See `evidence/testnet-run-2-refund/` (three balances restored; small pools remain inferable).
- [ ] A raise that reveals its total but cannot launch is aborted after 24 hours and refunds every contributor. Recorded on testnet. The 20 Dec abort was deliberate, not a failed launch. The refund succeeded but the restored balance was not checked.
- [x] Each claim equals `contribution × reserved / total`, rounded down. A test shows the claims never add up to more than the reserve and states the worst-case rounding loss. See `contracts/test/unit/ShareMath.t.sol` (two claimants).
- [x] An unrelated wallet is denied decryption of a contribution and a share (`scripts/check-decrypt-denied.ts`, `evidence/testnet-run-1/decrypt-denied.txt`). A named auditor is authorised to read contributions.
- [x] Seven Flap fork tests per chain passed on BSC 56 and 97, including beacon upgrade state and DEX tax dispatch. FHE mocked. No Flap audit claim.
- [x] `claimTo` and relayer-bound EIP-712 claims for shares and vault dividends: `Eip712Claim.t.sol`, `TaxVault.t.sol`, `evidence/testnet-run-4-full-flow/`. v3.0.0 removed tips. Addresses remain public.
<!-- Updated: Red Team Session 2 - Four criteria reworded to what the contracts deliver -->
- [ ] The hosted app includes a 30-second zero-wallet Judge Sandbox, live dual-chain Portal telemetry, and a Plaintext vs Commit-Reveal vs FHE leak comparator, and completes the full flow from a clean browser profile.
<!-- Updated: Validation Session 1 - Added Vault P1, EIP-712 claimTo, dual-chain 9/9 fork suite, and Judge Sandbox criteria -->
- [x] README states what stays public, the trust placed in Zama's key holders, misuse risks and limits.
- [ ] Every deployed contract is source-verified on an explorer, or labelled not verified, with a link from the proof page.
- [x] A gas table for contribute, close, finalize, launch, claim and `claimTo` at 1, 10, 50 and 100 wallets is published, with the environment each figure came from. See `docs/gas-table.md`; redirected claim is N/A for a single wallet.
- [x] The `/proof` page labels every claim as proven on testnet, fork or unit test only, or not yet proven, and no row says proven without a transaction hash or test name. Checked by `apps/web/tests/proof-ledger.test.ts` and `apps/web/e2e/proof-and-trust.spec.ts`.
<!-- Updated: Validation Session 2 - Added proof, verification and gas criteria -->
- [ ] All submission links live 12 hours before the deadline.

## Top risks

| Risk | Signal that it happened | Pre-decided response |
|---|---|---|
| `CrowdTaxVault` encrypted accumulator or EIP-712 claim hits FHE compute limit | Spike F2 or Phase 3: `claim` / tax sync reverts on compute limit | Keep `claimTo(recipient)` + EIP-712 relay on Launcher; fall back on Vault to simplified plain-multiplier accumulator or tax burn while keeping Launcher FHE intact |
| A launcher from a factory Flap has not enabled cannot launch on testnet | Spike F1: `launchTaxTokenV2` reverts with an enabled-check error | Ask Flap to enable the factory (they did for a team in November). No answer by 24 Dec: no-go for the Flap track; keep the Zama track with a mock launch, or stop |
| Not enough testnet BNB for the liquidity floor | Spike F1: floor above what the team can collect | Use an enabled test ERC-20 as the quote asset (a November entry did); first choice is Zama's `USDCMock` if Flap enables it. Otherwise put a larger share of supply in the pool, or ask Flap and BNB Chain for test funds |
| Zama on BSC testnet is one day old and unstable | Spike F2: decryption fails or takes minutes | Retry logic and a "waiting for decryption" state; if decryption is unusable on 20 Dec, no-go |
| Encrypted calls fail inside a proxy launcher. Zama's config contract sets up the FHE library in a constructor, which a proxy never runs, and Zama's docs list no BSC config | Spike F2: the first encrypted operation through a proxy reverts | Call `FHE.setCoprocessor` in `initialize` with the BSC testnet addresses from the SDK preset. If that fails on 20 Dec, no-go |
| The confidential wrapper cannot hold Flap's tax token. Flap's tax exemption is temporary, and the wrapper does not support tokens that take a fee on transfer | Spike F3, run after the exemption window ends: a plain transfer or a wrap loses tokens to tax | Ledger path: no wrapper. The launcher keeps each share encrypted and pays out normal tokens on request, so withdrawals are public and the share stays hidden until then |
| The launch becomes impossible after the total is revealed (the dollar floor moved, the Portal is paused, the quote pair is disabled) | `launch()` reverts in a test or a live run | `abortLaunch()` opens refunds 24 hours after the reveal. Nothing checks the minimum raise against Flap's floor today (`ConfidentialCrowdLauncher.sol:230` checks order only, and the Create form does the same), so the Create page must read the floor and refuse a minimum below floor plus 30% (Phase 4 task). Funds still wait on Zama's decryption for the unwrap, which we state as a limit |
| The keeper cannot launch and never aborts | `scripts/keeper.ts:275` sends `launch()` with 6,000,000 gas; the live launch used 7,867,633. `send()` (`:155-159`) does not check the receipt status, so the abort branch is never reached | Fix and prove on one live raise before 4 Jan (Phase 8). Until then every evidence run is driven by the script or the app, and `/proof` keeps its keeper row open |
| A contract leak is found after the freeze | The contract review ran on 7-8 Jan in the old schedule, three days after the freeze | The two red-team passes of 18 Dec are the review; a checklist pass closes it by 26 Dec (Phase 5), before the owner's decision. After 4 Jan a finding becomes a stated limit, never a redeploy |
| Our own evidence gives the amounts away | Transaction keys, file names or a committed fixture state an amount beside a hash | The 18 Dec amounts are declared public demonstration values, in the README and `docs/limits.md`. For later runs: the amounts file is git-ignored and never committed, keys and file names carry no amount, and the recording shows none (Phase 5, Phase 9) |
| One person, one machine, work not pushed | `git shortlog` shows one author and one commit; about fifty paths are uncommitted, among them the README, the proof page and the gas table | Owner commits and pushes. Review steps are done by a subagent with a fresh context and called an agent review, never independent (decided 18 Dec). The keeper runs in a hosted container; the owner still has to name the host |
| A prior-season Zama builder enters the Flap track with FHE | Zama's bonus pool pays past participants who win any track with a Zama project; the 5 Jan search finds such an entry | Our claim rests on the real launch, the dividends and the recorded runs, not on being the only FHE entry |
| The web app reports a reverted transaction as done | 23 receipt waits in `apps/web/src`, none reads the status (`apps/web/src/pages/Raise.tsx:211-212`) | One wait helper that throws on a revert, used everywhere, before the first recorded run (Phase 4) |
| Flap changes the floor multiplier, the enabled flag or the creation pause for our factory | `launcherFactoryMultiplier(factory)` returns a new value; a run launches when it was meant to abort, or a create reverts | Read and record the setting before every run; choose the abort run's total from that reading; fork evidence if the abort cannot be forced live (Phase 5) |
| Zama changes its BSC testnet contracts before judging ends | Encrypted calls on the frozen deployment fail | No way back: the FHE addresses are fixed in the factory (`ConfidentialCrowdLauncherFactory.sol:62-64`). Recorded runs, explorer links and the video carry the proof; the README says so |
| A recorded run stops half way and cannot continue | A revert or a relayer timeout; hashes were only in memory | The run tool saves each hash as it is sent and resumes; the keeper stays off the evidence raises (Phase 5) |
| The "real launch through the live Portal" edge is copied | A rival adds a testnet launch from its own factory; a factory Flap has not enabled can launch and the test quote token is free to mint (`spike/f1-flap-launch/NOTES.md:21-23`) | Claim the combination (encrypted raise, real launch, encrypted dividends, recorded limits), never the launch alone; re-read rivals on 5 Jan |
| Disclosing limits is marked down | A judge's comment, or a lower placing than a rival that disclosed less | An assumption, not a finding: we have no evidence either way. Keep the limits in one linked document, out of the opening of each write-up |
<!-- Updated: Red Team Session 2 - Five risk rows added; the floor row corrected -->
<!-- Updated: Red Team Session 3 - Six risk rows added; two reworded -->
<!-- Updated: Validation Session 4 - Redeploy, vesting and evidence-window rows; reviewer row reworded -->
| FHE work per transaction exceeds Zama's compute limit (the token's transfer and our callback share one transaction; the share math uses 128-bit values) | Spike F2 or Phase 2: a contribution or a claim reverts on the limit | Contribution: drop the per-wallet limit first. Claim: fall back to a plain multiplier with a tight hard cap |
| Another Flap entry switches to encryption before the deadline | The 5 Jan search of the track's entries finds one | Our claim rests on the real launch and the three recorded runs, not on being the only one. Reword the comparison table |
| Flap publishes final requirements that we do not meet | Flap's track page changes | Check the page every Monday; the 5 Jan checkpoint re-reads it |
| One project cannot enter two tracks | Organisers' answer | Enter Flap only, or Zama only if Flap fails its spike; decide on 5 Jan |
| The 3 Jan redeploy is late | A change in Phase 10 is unfinished on 2 Jan, the launcher exceeds 24,576 B, or a fork suite fails | Vesting has no gate by the owner's choice, so a late change delays all four. Proposed fallback, for the owner to confirm: with no verified new factory at the end of 3 Jan, submit on the 18 Dec deployment with its limits disclosed |
| Creator vesting reads as a hidden allocation | A judge or contributor finds the tranche without having been told | Percentage, period and who pays are shown on the Create and Raise pages before the contribute step and in the README; the tranche is public on chain |
| Evidence window is five days for three runs and a keeper raise | Redeploy on 3 Jan, run 1 due 9 Jan, the abort run waits 24 hours | Run tooling finished and tested against the old deployment before 3 Jan; abort run first on 4 Jan; Phase 7 starts only if the 5 Jan gate finds cover for this work |
| A rival with more votes shows more features (Poodfun: vesting, more quote assets, shielded claims) | The 5 Jan search of the track's entries | Our claim rests on the real launch and the recorded runs, not on feature count. State each rival's limits only from what its own repository says |

**No-go fallback:** if the 20 Dec gate fails, reassess architecture or pivot before committing Phase 2 contract engineering. Four days of one person spent on spikes.<!-- Updated: Validation Session 1 - Standalone project fallback -->

## Open questions

1. May one project enter both Flap and Zama? Asked in the BNB Hack Telegram on 17 Dec.
2. Resolved 18 Dec: a launch from our factory completed on testnet through the live Portal (run 1 in `apps/web/src/data/bsc-testnet.json`). Phase 1 notes that testnet does not require Flap to enable the factory; mainnet does.
3. Resolved 18 Dec: an ERC-20 test quote wrapped as cUSD (`erc20QuoteAdapter` and `confidentialQuoteToken` in `bsc-testnet.json`); a native BNB adapter is deployed too. The ERC-20 is Flap's testnet `USD` (`0x190C989D5665a0e404B444b53CAE9AbCfb600157`, `contracts/script/Deploy.s.sol`), not Zama's `USDCMock` (20 Dec correction).
4. Is Phase 7 (Four.meme) worth doing? Seven entries, two prizes. Decide on 5 Jan, only if Phases 2-4 are green and Phase 5 has dedicated cover.
5. Who are X and Y? Confirm final owner assignments (standalone P1 team). On 18 Dec the repository had one author, so every "second person" step (contract review, fresh-clone check, submission checklist) has nobody assigned. Answered 18 Dec: a subagent with a fresh context does these steps, and they are labelled agent reviews. The keeper runs in a hosted container; which host, and which key, is still open.
6. Resolved in Validation Session 1: CipherRaise runs as a standalone P1 project in `ciperraise`.
7. Resolved 18 Dec: wrapper path. Run 1 recorded a `shareToken` (cTOKEN) and `ShareTokenDeployer.sol` exists. A plain transfer and a wrap seven days after launch were tested on a BSC testnet fork with no tax taken (`spike/f3-tax-token-wrapper/NOTES.md`, test `test_F3_taxTokenPlainTransfersAndERC7984WrapperAfterExemptWindow`); not repeated on a live pool.<!-- Updated: Red Team Session 2 - Spike F3 notes found -->
8. Resolved 18 Dec: `lf-v1` for the launcher factory (`contracts/src/flap/LauncherFactoryBase.sol:88`) and `pl-v1` for the vault factory (`DirectLaunchVaultFactoryBase.sol:147`), read from source.
9. Extra quote assets such as USDT or USD1: not decided and not in Phase 9. Needs an owner and a check that Zama wrappers exist on testnet.<!-- Updated: Validation Session 2 - Closed questions 2, 3, 7, 8 from evidence; added 9 -->
10. Is there a published Flap pre-audit checklist with nine items, and where? The "9/9" figure came from a rival's entry; our [fork suite](../../evidence/fork-suite.txt) has seven tests per chain.
11. Do HackQuest votes count in judging for any track?
12. Did the owner's GitHub account submit in an earlier Zama season? If so, a win in any track with this project also earns a share of Zama's bonus pool.
13. Does Zama's Season 6 enforce Season 5's "real-person pitch only" video rule? The Season 6 post is silent; Phase 6 assumes yes.<!-- Updated: Red Team Session 2 - Added 10 to 13 -->
14. If Flap enables our factory, with what floor multiplier? At [block 149598412](https://testnet.bscscan.com/block/149598412), the Portal returned `(false, 10000)` for the v3.0.0 factory: no discount. Repeat the read before any new run.
15. [Flap's own listing](../../docs/submission/flap-track.md#screenshots-of-flaps-own-pages) shows our launcher and factory. Its public creation route rendered "page not found" on 20 Dec. Ask for the supported preview host.
16. If the redeploy is not verified by the end of 3 Jan, does the 18 Dec deployment become the submission deployment (proposed), or does the freeze move?
17. The owner writes and posts the three organiser questions (two tracks, factory enabling, votes) by 22 Dec; answers are recorded here.
<!-- Updated: Red Team Session 3 - Added 14 and 15 -->

## Red Team Review

Run inline on 16 Dec, the day the plan was written, by the plan's own author. No second reviewer has read it. Line numbers refer to the files as they stood before the fixes.

15 findings: 1 critical, 5 high, 7 medium, 2 low. 13 accepted and applied, 1 rejected, 1 left for the team.

| # | Severity | Finding | Evidence | Outcome |
|---|---|---|---|---|
| 1 | Critical | Launchers are beacon proxies. Zama's config contract sets up the FHE library in a constructor, which a proxy never runs, and Zama's docs list no BSC config. Every encrypted call would have failed | `architecture.md:32`, `phase-02:35`; Zama's Solidity configuration page | Accepted. Setup moved into `initialize`; spike F2 now runs through a proxy; test and risk row added in Phase 2 |
| 2 | High | The planned fix for tax on the wrapper, Flap's exempt list, is temporary. Anyone can wrap later, after it ends | `architecture.md:110`, `phase-03:49`; Flap `IPortal.sol` (`exemptWindow`, `exemptAddrs`) | Accepted. Spike F3 tests after the window; Phase 3 has a wrapper path and a ledger path; decision D7 rewritten |
| 3 | High | No exit when a launch becomes impossible after the total is revealed. Funds would be stuck | `architecture.md:50` | Accepted. `abortLaunch()` after 24 hours, 30% margin on the minimum, tests, a third evidence run. The wait for an unwrap decryption still has no exit and is stated as a limit |
| 4 | High | The share formula rounded down before multiplying. It could strand tokens or pay everyone zero, and its guard pointed at a value that did not exist | `architecture.md:96`, `phase-03:70` | Accepted. 128-bit multiply then divide, a hard cap, supply raised to 1,000,000,000, fallback kept |
| 5 | High | "Never revealed" was too strong. A holder who converts a whole share shows the share and the contribution | `plan.md:21`, `plan.md:35` | Accepted. Wording changed in the plan, the architecture and the app |
| 6 | High | Staffing & parallel workload. Original draft assumed a split across parallel projects, leaving insufficient engineering coverage | `plan.md:25` | **Resolved in Validation Session 1.** Promoted to standalone P1 project in `ciperraise`; parallel-project staffing dependency removed |
| 7 | Medium | Whoever controls every other wallet learns the last contributor's amount from the total | `architecture.md:119` (D3) | Accepted. Stated in D3, in "What stays visible", as an app warning and in the review checklist. No fix exists |
| 8 | Medium | The operator approval let the launcher move all of a user's confidential tokens, and added a step | `architecture.md:71`, `phase-04:19` | Accepted. Contribution is now one transfer with a callback; only the quote token may call it |
| 9 | Medium | X was on Phase 2 and Phase 3 on the same days, and on Phase 5 and Phase 7 on the same days | `plan.md:95`, `plan.md:99` | Accepted. Phase 3 moved to 29 Dec-4 Jan; Phase 7 needs cover for Phase 5 |
| 10 | Medium | The leak check was weak: a wallet's public wrap amount could equal its contribution, and "no plain number found" proves little | `phase-05:19` | Accepted. Wallets wrap different amounts; a second script shows an outsider's decryption is refused |
| 11 | Medium | A better quote asset was missed: Zama's `USDCMock`, free to mint, with an official confidential wrapper | `plan.md:131`, `phase-01:37` | Accepted. Added to spike F1 and to the message to Flap |
| 12 | Medium | Another entry may switch to encryption. One Four.meme entry already plans to use Zama | Research report, competitor tables | Accepted. Risk row, dated comparison table, entry search on 5 Jan |
| 13 | Medium | Ledger path: a contract cannot pay plain tokens on an encrypted yes or no. The one-step `withdraw` could not work | `phase-03:24` (found in the sweep) | Accepted. Two steps: request, then pay with a decryption proof |
| 14 | Low | Flap's launcher description assumes a fixed target raise | Flap `CrowdLauncher.sol`, `_description` | Accepted. Reports the minimum raise |
| 15 | Low | `lockSalt` is open to anyone, so a mined salt can be taken from the mempool | Flap `IPortal.sol`, `lockSalt` | Rejected for a testnet entry: the cost to us is one more salt. Listed as a limit for mainnet |

**Finding 6 (resolved).** Staffing contention from an earlier parallel-project draft is eliminated: CipherRaise is executed as a standalone P1 project with dedicated X and Y ownership.

**Still unverified until the Phase 1 spikes.** None of these could be checked by reading sources:

- Whether a launcher from a factory Flap has not enabled can launch on testnet, and what the liquidity floor is there.
- Whether Zama's library can be set up for chain 97 from inside `initialize`, and where the addresses come from.
- Zama's decryption time and compute limits on BSC testnet, for the callback and for the 128-bit share calculation.
- Whether Flap's tax token ever taxes or blocks a plain transfer.
- Whether the salt that gives a `7777` address depends on the launcher's own address.

**Effect on the schedule (historical Red Team note, superseded by Validation Session 1).** Phase 3 originally treated the tax vault as P2; Validation Session 1 promoted `CrowdTaxVault` (`pl-v1` + `claimTo` / EIP-712) to P1 and added the dual-chain 9/9 Flap fork suite and 30s Judge Sandbox.

### Whole-Plan Consistency Sweep

- Files reread: plan.md, architecture.md, phase-01-start.md, phase-02-confidential-raise-contracts.md, phase-03-flap-launch-and-confidential-claim.md, phase-04-web-app.md, phase-05-testnet-evidence-and-hardening.md, phase-06-submission-package.md, phase-07-openfour-adapter-for-fourmeme.md
- Decision deltas checked: 11 (contribution by callback; FHE setup in `initialize`; hard cap; 128-bit share formula; supply; `abortLaunch`; wrapper path and ledger path; two-step ledger withdrawal; claim wording; Phase 3 dates; three evidence runs)
- Reconciled stale references: 15 (in plan.md: overview, comparison table, deliverables, needs, schedule, criteria mapping, success criteria, risks, open questions; elsewhere: keeper steps and cTOKEN scope in the architecture, Phase 2 overview, Phase 4 claim screen, Phase 5 evidence layout, Phase 7 share payment)
- Unresolved contradictions: 0

One mention of the operator approval remains on purpose: Phase 2 keeps it as the last fallback if the callback exceeds Zama's compute limit.

### Session — 2026-12-18

Four reviewers, each with a different brief, read the plan, the phase files and the source on 18 Dec: [security adversary](./reports/red-team-261218-security-adversary.md), [failure-mode analyst](./reports/red-team-261218-failure-mode-analyst.md), [assumption destroyer](./reports/red-team-261218-assumption-destroyer.md), [scope and complexity](./reports/red-team-261218-scope-and-complexity.md). The plan's author then checked the key claims in source before accepting them. The owner was away, so accepted findings were applied to plan text only. No code, contract or deployment record was changed, and every remedy that needs a contract change is left as a decision below.

**Findings:** 15 after merging duplicates from 34 raw findings (15 accepted, 0 rejected; 3 accepted with a changed remedy; 4 sub-suggestions rejected or reduced, listed under the table)

**Severity breakdown:** 3 Critical, 9 High, 3 Medium

| # | Finding | Severity | Disposition | Applied To |
|---|---------|----------|-------------|------------|
| 1 | A relayed claim with a non-zero tip tells the relayer the share. The tip is `grossShare × bps / 10000` (`ShareMath.sol:71-73`), paid by confidential transfer to the relayer (`ConfidentialCrowdLauncher.sol:548-551`, `CrowdTaxVault.sol:262-270`), who can decrypt it. The signed claim (`:522-524`) does not name the relayer, so anyone who sees it can submit it. Recorded run 1 used 200 bps | Critical | Accepted. Disclosed; app default tip of zero. Contract remedy left to the owner (decision 1) | plan.md (claims, criteria); architecture.md; Phase 3 criteria; Phase 4; Phase 5 demonstration; Phase 9 todo |
| 2 | The keeper cannot launch and never aborts. `launch` is sent with 6,000,000 gas (`scripts/keeper.ts:275`); the live launch used 7,867,633. `send()` (`:155-159`) does not read the receipt status, so the abort branch (`:277-285`) is never reached. `docs/keeper.md:14` and `docs/gas-table.md:62` say otherwise | Critical | Accepted. Phase 8 item 1 reopened, repair and live proof dated before 4 Jan | plan.md (risks, phases table, schedule); Phase 8; Phase 3 criterion note; Phase 9 todo |
| 3 | Three freeze dates contradicted each other: contracts frozen 4 Jan (Phase 9), final redeploy 8 Jan (Phase 5), code freeze 12 Jan (plan.md). The contract review sat after the freeze, and the abort run relied on a test build | Critical | Accepted. One contract freeze on 4 Jan, no later redeploy; review moved to 29 Dec-2 Jan; 12 Jan is the app and docs freeze; abort run defined on the frozen deployment | plan.md (schedule, risks); Phase 5; Phase 8; Phase 9; Phase 7 |
| 4 | "Encrypted per-wallet limit and hard cap" is wrong as worded: the limits are `uint64 public` (`:112-114`). The cap check is an oracle: a contributor can decrypt whether its own contribution passed (`:328-336`), and `walletCap == hardCap` is allowed (`:230`). The misuse-risk row cited a public creator allocation that does not exist (`creatorBuyQuote = 0`, `:650`) | High | Accepted. Reworded everywhere in the plan; oracle disclosed; Create-page guidance added. Redesign left to the owner (decision 5) | plan.md (claims, deliverables, criteria); architecture.md; Phase 2; Phase 4; Phase 5 demonstration; Phase 9 todo |
| 5 | Our own deployment record names test amounts in four transaction keys, in both copies, and `/proof` cites them. `README.md:22` says no per-wallet amount was published | High | Accepted. Rename and README correction are Phase 9 tasks; the leak check now reads the repository and the built app | plan.md (claims, criteria, risks); Phase 3 criterion note; Phase 5; Phase 9 todo |
| 6 | A failed raise still reveals its total (`close()`, `:347-355`). Recorded run 2 had one contributor, so its total is that wallet's amount. The plan said "without revealing amounts" | High | Accepted. Criterion reworded; disclosed. Contract remedy left to the owner (decision 3) | plan.md (claims, criteria); architecture.md; Phase 9 todo |
| 7 | The auditor can calculate shares and dividends from public figures, the grant is permanent, the creator may name itself, and the auditor can be changed until the first contribution (`:287-291`). Phase 8 and the trust table said the auditor cannot see shares or dividends | High | Accepted. Wording corrected. Contract remedy left to the owner (decision 2) | plan.md (claims); architecture.md; Phase 8 (finding, item 4); Phase 5 demonstration and checklist; Phase 9 todo |
| 8 | Nothing checks the minimum raise against Flap's floor. `initialize` checks order only (`:230`), the Create form the same. Phase 3 and a risk row said a floor-plus-30% check existed | High | Accepted. False statements corrected; check added as a Create-page task, off chain | plan.md (risks); architecture.md; Phase 3; Phase 4 |
| 9 | "9/9 Flap pre-audit checks" has nothing behind it. The fork suite has five tests per chain with FHE mocked; no list of nine checks exists (Validation Session 3 corrected one part of this finding: the fork suite does include the EIP-712 tamper and replay checks, `FlapLaunchForkBase.sol:278-297`) | High | Accepted. Reworded to "five tests per chain, FHE mocked"; "9/9" allowed only once the checks are listed | plan.md (frontmatter, claims, deliverables, criteria mapping, criteria, question 10); architecture.md; Phase 3; Phase 5; Phase 6; Phase 9 todo |
| 10 | One author, one commit, about fifty uncommitted paths, and no named second reviewer, keeper host or key | High | Accepted. Risk row and open question; every "second person" step now has a stated fallback. Committing is the owner's call | plan.md (risks, question 5); Phase 5; Phase 6 |
| 11 | No tool can run the five-wallet or abort runs. `scripts/e2e-testnet.ts` drives two wallets, loses the second wallet's key, claims to addresses without keys (`:186-193`) and never calls `abortLaunch` | High | Accepted. Run tooling is a Phase 5 requirement, due before 4 Jan, with a dress rehearsal | Phase 5 |
| 12 | The deployment record has ten consumers, nothing writes it, and nothing carries Phase 5 evidence to `/proof`. `problems()` tolerates missing keys | High | Accepted. The run tool writes both copies; a Phase 5 step updates `/proof`; stricter `problems()` is a Phase 9 task | Phase 5; Phase 9 todo |
| 13 | The planned evidence cannot see leaks to parties who hold a decryption right, and a Zama outage after `finalize` leaves a raise in `Unwrapping` with no exit | Medium | Accepted. Three adversary demonstrations, two checklist rows and two risk rows added | Phase 5 |
| 14 | The Guardian's upgrade power was understated: one beacon upgrade, no timelock, could grant decryption of every contribution in every raise | Medium | Accepted. Stated as a trust assumption | architecture.md; Phase 5 checklist; Phase 9 todo |
| 15 | Stale statuses: Phase 9 marked pending with seven boxes ticked; vesting no-go ticked before its gate; Phase 1 done with six unticked boxes and no decision record; open question 7 already answered; schedule lines for built items; the keeper and the web app do not share post-deadline logic | Medium | Accepted with one change: the vesting ticks stay and gain an "owner confirmation pending" box | plan.md (phases table, question 7); Phase 1; Phase 4; Phase 8; Phase 9 |

Sub-suggestions rejected or reduced:

- "Decide the pro-rata redesign before 4 Jan" as a plan change: rejected. It is a new allocation mechanism three weeks before the deadline, and the scope reviewer calls it gold plating. It stays in the list below as an option only.
- "Measure HCU with `@fhevm/forge`": reduced to a count on paper. Every FHE transaction type has already succeeded on the live network and the contracts have no loops, so the per-transaction limit is a mainnet-readiness note, not a freeze risk. (Corrected by the second pass: the premise was false. Four transaction types had not run live; see the next session.)
- "Untick the vesting boxes": changed. The work they record (a spike and a written no-go) was done; what is missing is the owner's confirmation.
- "Close Phase 7 now": not applied. The owner chose in Validation Session 1 to keep it as an option decided on 5 Jan. The reviewers' case for closing it is recorded for that decision: at least eight Four.meme entries, several with native modules live, and the phase overlaps Phase 5's dates.

Decisions left for the owner (proposed date 28 Dec). None is applied. The default in each case is no contract change, with the limit disclosed. If any change is chosen, all chosen changes go into one redeploy before 4 Jan, followed by re-verification and new recorded runs.

| # | Subject | Default (no contract change) | Contract option | Trade-off |
|---|---|---|---|---|
| 1 | Relayer tip (0 to 500 bps was a Validation Session 1 decision) | Keep it; app defaults to zero and warns | Remove the percentage tip or make it a flat public fee, and bind the relayer's address in the signed claim | The option closes a real leak in a feature we advertise. Small change; forces the redeploy |
| 2 | Auditor | Disclose what the auditor can work out and that it can be changed before the first contribution | Fix the auditor at `initialize` and drop `setAuditor`, or make the callback revert unless the caller's data names the current auditor | Small change; removes a front-running window |
| 3 | Total of a failed raise | Disclose | At `close`, reveal only whether the minimum was met; reveal the total on the launch path | Medium change: a second public decryption, keeper and app changes |
| 4 | Minimum number of contributors on chain (Phase 8 item 6) | Off, as before | Encrypted count of non-zero contributions revealed at `finalize` | Largest change; 1,671 B of headroom; was to be decided 5 Jan, which is now after the freeze |
| 5 | Hard-cap oracle | Disclose; Create page advises a wallet limit well below the hard cap | Accept everything and scale down pro rata at the close | A redesign of allocation; not recommended before the deadline |

Superseded: the second pass found options 1, 3 and 4 wrong or incomplete as worded and moved the date. Use the table in the next session.

Recommendation if the owner wants any change: take 1 and 2 together and leave 3, 4 and 5 as disclosed limits. Also waiting for the owner: confirm the vesting no-go, decide Phase 7, name the second reviewer and the keeper host, commit and push, and provide an explorer API key for BscScan.

### Whole-Plan Consistency Sweep (Red Team Session — 2026-12-18)

- Files reread: plan.md, architecture.md, phase-01-start.md, phase-02-confidential-raise-contracts.md, phase-03-flap-launch-and-confidential-claim.md, phase-04-web-app.md, phase-05-testnet-evidence-and-hardening.md, phase-06-submission-package.md, phase-07-openfour-adapter-for-fourmeme.md, phase-08-novelty-and-production-hardening.md, phase-09-proof-and-trust.md
- Decision deltas checked: 9 (one contract freeze on 4 Jan and an app and docs freeze on 12 Jan; no 8 Jan redeploy; contract review before the freeze; "limits checked under encryption" wording; "five fork tests per chain, FHE mocked" in place of "9/9"; keeper reopened; auditor wording; floor check moved to the Create page; item 6 decided before the freeze)
- Reconciled stale references: 43 (plan.md 17: frontmatter description, claims table, deliverables 1 and 6, criteria mapping, four success criteria, phases table rows 8 and 9, schedule rows 5, 8 and 9, floor risk row, questions 5 and 7; architecture.md 5: minimum-raise row, hard-cap row, D5, misuse-risk row, repository layout; Phase 1: 1; Phase 2: 1; Phase 3: 4; Phase 4: 1; Phase 5: 4; Phase 6: 3; Phase 7: 1; Phase 8: 3; Phase 9: 2)
- Unresolved contradictions: 1. Phase 7's dates (6-11 Jan) still overlap Phase 5's evidence runs with one person on both. This is the owner's 5 Jan decision and is left as it stands.

Left as written on purpose: the Validation Session 1 and 2 logs and the 16 Dec review keep their original wording, including "9/9", because they record what was decided at the time.

### Session — 2026-12-18 (second pass)

The owner returned on 18 Dec and asked for the red team to be run again. Four fresh reviewers read the plan as the first pass and Validation Session 3 had left it, together with the source: [security adversary](./reports/red-team-261218-pass2-security-adversary.md), [failure-mode analyst](./reports/red-team-261218-pass2-failure-mode-analyst.md), [assumption destroyer](./reports/red-team-261218-pass2-assumption-destroyer.md), [scope and complexity](./reports/red-team-261218-pass2-scope-and-complexity.md). The plan's author checked the key claims in source and merged duplicates. The owner chose to apply all 15. Changes are to plan text only; no code, contract or deployment record was changed.

**Findings:** 15 after merging duplicates from 32 raw findings (15 accepted, 0 rejected)

**Severity breakdown:** 10 High, 5 Medium

| # | Finding | Severity | Disposition | Applied To |
|---|---|---|---|---|
| 1 | Phase 5 still published test amounts: it committed the amounts file, its demonstrations printed amounts, and the Sandbox already uses the 18 Dec amounts, which a browser test also names (`apps/web/src/lib/sandbox-money.ts:34-36`, `apps/web/e2e/flow.spec.ts:49-50`; corrected in Validation Session 4: the test expects 1,250 shown and 750 absent). The key rename missed consumers (`apps/web/src/pages/Sandbox.tsx:22`, the `gasUsed` map) and the repository scan had no workable rule | High | Accepted. The amounts file is never committed; the rename and the scan are dropped; the 18 Dec amounts are declared public demonstration values; later runs use neutral names | Phase 5; Phase 9 todo; Phase 3; plan.md (limits, risk row, criterion); architecture.md |
| 2 | The owner's contract decision (28 Dec) came before the contract review (29 Dec-2 Jan), and a go left about two days to build. Decision 1 also changes the vault and the app's claim-signing code | High | Accepted. The two passes are the review, closed by a checklist pass on 26 Dec; decision 27-28 Dec; a go is built 29 Dec-2 Jan and redeployed 3 Jan | plan.md (schedule, decision paragraph, risk row); Phase 5; Phase 8; Phase 9 |
| 3 | Work before 4 Jan was overbooked (the scope reviewer's count: about 13 person-days in 29 Dec-3 Jan) | High | Accepted. Five tasks added by the first pass are cut: three adversary-demonstration scripts, the repository scan, the stricter `problems()` check, the separate dress rehearsal and the pre-audit-checks document. Each limit is written once, in `docs/limits.md` | plan.md (schedule); Phase 5; Phase 6; Phase 8; Phase 9 |
| 4 | The web app treats a reverted transaction as success: 23 receipt waits in `apps/web/src`, none reads the status (`apps/web/src/pages/Raise.tsx:211-212`) | High | Accepted. One wait helper that throws on a revert, before the first recorded run | Phase 4; plan.md (risk row) |
| 5 | "The keeper and the web app decide the abort case differently" is false. Both wait for the unwrapped funds and allow an abort after the same delay (`scripts/keeper-decision.ts:49-51`, `apps/web/src/lib/post-deadline-steps.ts:83-99`) | High | Accepted. The claim and the task built on it are removed. The keeper's real faults (6,000,000 gas, receipt status not read) stay | Phase 4; Phase 5; Phase 8 |
| 6 | Four limits were not disclosed: converting a dividend or a refund back reveals the contribution; the hosted app keeps decryption material in IndexedDB; two descriptions fixed on chain overclaim; a stalled-then-aborted raise leaves its total public | High | Accepted. Each is added to the disclosures | architecture.md; Phase 9 todo; plan.md (limits) |
| 7 | Three contract options written by the first pass were wrong or incomplete. A flat public fee can underflow or leak one bit (`ShareMath.sol:73`), and the change must cover the vault as well; hiding a failed raise's total also needs a rule on the wallet limit; the contributor count brings back the refusal-count leak | High | Accepted. Options rewritten in the table below; 3 and 4 marked not recommended | plan.md (table below); Phase 8 item 6 |
| 8 | Flap's floor multiplier, enabled flag and creation pause are live settings (`contracts/src/flap/IPortal.sol:225-235`), and the abort run needs the total, not the minimum, under the floor. Zama's FHE addresses are fixed in the factory with no way back | High | Accepted. The abort run reads and records the multiplier; two risk rows; open question 14 | Phase 5; Phase 4; plan.md (risk rows, question 14); architecture.md |
| 9 | "Every FHE transaction type has already succeeded on the live network" is false. The vault's relayed claim with a tip, `abortLaunch`, a refund after an abort and a share converted back have not run live; nor has `abortStalledClose`. Phase 3's live abort run was never done | High | Accepted. The statement is corrected wherever it appeared; Phase 5 runs the four runnable paths; `abortStalledClose` is labelled fork-tested only | plan.md (limits, first-pass note); Phase 3; Phase 5; Phase 9 todo; research report |
| 10 | The run tool cannot resume and keeps hashes in memory; the keeper would race it; nothing defined where evidence is written or how `/proof` reads it; all live runs sat in 6-11 Jan; funds were reserved for two runs | High | Accepted. Per-step save and resume; keeper kept off evidence raises; one merge into a new `evidence` section (Validation Session 4: the maps are merged at the call site, so `buildProofRows` does not change); runs may start when tooling is ready; funds for five raises | Phase 5; Phase 8; plan.md (schedule, risk row) |
| 11 | The Create-page floor check would refuse the page's own preset (1,600 against 1,950), and no Portal view returns the floor | Medium | Accepted. The preset changes with the check; the floor is spike F1's base times the live multiplier, dated | Phase 4 |
| 12 | The decrypt-denied check counts any relayer error as proof and tests only public decryption (`scripts/e2e-testnet.ts:149-160`) | Medium | Accepted. It must see an authorisation refusal and also try user decryption by a non-owner | Phase 5 |
| 13 | "Flap's launch-page component" is our own component (`apps/web/src/components/FlapLauncher.tsx:1-9`); Flap's own creation form is untested and would revert without our exact salt fee | Medium | Accepted. Reworded; the screenshots become an attempt whose result is reported | Phase 4; Phase 6; plan.md (deliverable 5, question 15) |
| 14 | Stale citations in the first pass's edits: the relayer-tip line range, the discarded-key line (`:191`, not `:190`), and a Phase 9 sentence that contradicted the `/proof` LP-burn row | Medium | Accepted. Fixed | plan.md; Phase 9 |
| 15 | Two competitive claims had no support: that the real launch is hard to copy, and that disclosing limits is not marked down | Medium | Accepted. Both are now stated as assumptions with a risk row each | plan.md (risk rows); Phase 6; Phase 9 risks |

Not checked by the author: the scope reviewer's capacity arithmetic; what `launcherFactoryMultiplier` returns for our factory today; Zama's relayer rate limits; the current state of rival entries.

What this pass supersedes in the first pass: the disposition of findings 12 and 13 (run tool writes both copies; stricter `problems()`; three adversary demonstrations), the keeper-and-web clause of finding 15, the "every FHE transaction type" sentence, and the owner-decision table.

Decisions left for the owner, corrected (proposed date 27-28 Dec, after the review closes on 26 Dec). None is applied. The default in each case is no contract change, with the limit disclosed.

| # | Subject | Default (no contract change) | Contract option, corrected | Trade-off |
|---|---|---|---|---|
| 1 | Relayer tip (0 to 500 bps was a Validation Session 1 decision) | Keep it; the app defaults to zero and warns | Remove the tip (the field must be zero, or is deleted) and bind the submitting address in the signed claim, in the launcher and in `CrowdTaxVault` both. A flat public fee is not an option: subtracting it from an encrypted share can underflow, or reveals whether the share exceeds the fee | Closes a real leak in a feature we advertise. Both factories redeploy and the app's claim-signing code changes |
| 2 | Auditor | Disclose what the auditor can work out and that it can be changed before the first contribution | Fix the auditor at `initialize` and drop `setAuditor` | Small change; removes a front-running window |
| 3 | Total of a failed raise | Disclose | At `close`, reveal only whether the minimum was met. Incomplete alone: it also needs the wallet limit to be at most the hard cap less the minimum (not enforced at `ConfidentialCrowdLauncher.sol:230`), or the hard-cap check still tells a contributor the running total of a raise that goes on to fail | Not recommended. Medium change: a second public decryption, keeper and app changes, one more rule on raise settings |
| 4 | Minimum number of contributors on chain (Phase 8 item 6) | Off, as before | Encrypted count of non-zero contributions revealed at `finalize` | Not recommended. Publishing the count brings back the leak of how many contributions were refused, and one person with several small wallets passes it |
| 5 | Hard-cap oracle | Disclose; the Create page advises a wallet limit well below the hard cap | Accept everything and scale down pro rata at the close | A redesign of allocation; not recommended before the deadline |

Decided on 18 Dec in Validation Session 4: options 1 and 2 are taken, with the two description strings and creator vesting, in one redeploy on 3 Jan (Phase 10); 3, 4 and 5 stay disclosed limits.

Recommendation at the time: if the owner wants any change, take 1 and 2 together, correct the two on-chain description strings in the same redeploy, and leave 3, 4 and 5 as disclosed limits. Still waiting for the owner: confirm the vesting no-go, decide Phase 7, name the second reviewer and the keeper host, commit and push, and provide an explorer API key if BscScan verification is wanted. The plan can be checked again with `/ak-plan validate`.

### Whole-Plan Consistency Sweep (Red Team Session — 2026-12-18, second pass)

- Files reread: plan.md, architecture.md, phase-03-flap-launch-and-confidential-claim.md, phase-04-web-app.md, phase-05-testnet-evidence-and-hardening.md, phase-06-submission-package.md, phase-08-novelty-and-production-hardening.md, phase-09-proof-and-trust.md, and the research report, in the sections each finding touches. phase-01, phase-02 and phase-07 were searched for the changed terms and needed no edit.
- Decision deltas checked: 8 (contract decision on 27-28 Dec after a review closed on 26 Dec; no key rename, the 18 Dec amounts declared public; amounts file never committed; five first-pass tasks cut; one home for limits in `docs/limits.md`; keeper and web app agree on abort; four paths not yet run live; contract options 1, 3 and 4 corrected)
- Reconciled stale references: 101 (plan.md 28; architecture.md 6; Phase 3: 2; Phase 4: 9; Phase 5: 30; Phase 6: 3; Phase 8: 5; Phase 9: 15; research report: 3)
- Unresolved contradictions: 1, carried over. Phase 7's dates (6-11 Jan) overlap Phase 5's last evidence days with one person on both. This is the owner's decision and is left as it stands.

Left as written on purpose: the first-pass session above and the three Validation logs keep their wording as records of what was decided at the time, with a pointer to this session where a later item replaced them.

## Validation Log

### Session 1 — 2026-12-17
**Trigger:** Plan transfer into standalone `ciperraise` repo + `/ak-plan validate` + competitive deep-research benchmark against ShadowFlap (294 votes), Blind Launch by SealedFlap (221 votes), and Velumi (141 votes).
**Questions asked:** 4

### Verification Results
- **Tier:** Full (7 phases)
- **Claims checked:** 24
- **Verified:** 18 | **Failed (fixed during validation):** 4 | **Unverified:** 2 (carried forward to Phase 1 spikes)

#### Failures & Fixes Applied
1. [Fact Checker] Broken cross-repo relative links in `plan.md` (`../261216-2009-nym-routed-privacy-pools-client/plan.md` and `.../researcher-261216-2105-fourmeme-flap-tracks.md`) and `assets/build-plan-pdf.sh` — **Fixed** to `./reports/...` and standalone `ciperraise` overview.
2. [Fact Checker] `phase-01-start.md:49` referenced `"not in this workspace"` (`cipherraise/`) — **Fixed** to `"All in this repository root (ciperraise/)."`.
3. [Fact Checker] `plan.md` `## What we claim` table inaccurately grouped ShadowFlap as hiding amounts during the sale via hash — **Fixed** after verifying `SealedCrowdLauncher.sol` (plaintext `msg.value` in `Committed` + deterministic `commitId` linkage across `Revealed` and `StealthTokensClaimed`).
4. [Scope Auditor] `plan.md` & `phase-04`/`05`/`06`/`07` had parallel-project staffing contention and `P2` labels — **Fixed** after Session 1 decisions.

#### Remaining `[UNVERIFIED]` Claims (Gated on Phase 1 Spikes)
1. `architecture.md`: `ConfidentialCrowdLauncherFactory` `factorySpecVersion()` value (`lf-v1` vs `pl-v1`) — verify against `flap-sh/FlapPoolLaunchVaultExample` and live Portal `0x000042108465206185A077Edc3F3fd2b49060000` in Spike F1.
2. Phase 1 Spike unknowns (`F1` testnet launch without pre-enabled factory, `F2` `FHE.setCoprocessor` inside beacon proxy `initialize` on chain 97 & compute limits for `CrowdTaxVault` accumulator + `claimToWithSig`, `F3` tax-on-transfer post-`exemptWindow`).

#### Questions & Answers

1. **[Scope]** Now that CipherRaise lives in its own `ciperraise` repo, how should it be prioritized and staffed?
   - Options: (Recommended) Primary project (P1) — standalone repo & priority, remove parallel-project staffing dependency | Secondary parallel project (P2) — keep 3-person split with another project keeping priority at gates | Spike-first (4 days) — run Phase 1 spikes (17-20 Dec) before locking full staffing
   - **Answer:** (Recommended) Primary project (P1) — standalone repo & priority, remove parallel-project staffing dependency
   - **Rationale:** Unblocks full X + Y engineering focus on CipherRaise and resolves Red Team Finding 6.

2. **[Architecture]** Both ShadowFlap (294 votes) and Velumi (141 votes) headline Flap tax-dividend claims, and ShadowFlap markets stealth claims. Should we promote `CrowdTaxVault` (FHE-encrypted tax dividends on Flap `pl-v1` with `vaultUISchema()`) from P2 -> P1 and add `claimTo(recipient)` + EIP-712 gasless relayed claims?
   - Options: (Recommended) Promote CrowdTaxVault to P1 + add claimTo(recipient) & EIP-712 gasless claim | Add claimTo(recipient) only (keep CrowdTaxVault as P2 stretch goal) | Keep current plan scope (CrowdTaxVault P2, self-claim only)
   - **Answer:** (Recommended) Promote CrowdTaxVault to P1 + add claimTo(recipient) & EIP-712 gasless claim
   - **Rationale:** Directly neutralizes ShadowFlap's strongest Flap integration and Velumi's dividend vault pitch while keeping amounts genuinely encrypted with Zama FHE (and honestly noting address visibility).

3. **[Tradeoffs]** ShadowFlap won credibility with 10/10 dual-chain (BSC Mainnet 56 + Testnet 97) Foundry fork tests + 9/9 Flap pre-audit checklist + Beacon upgrade survival, while SealedFlap won votes with a 30-second zero-wallet browser demo. Which upgrades should we add to Phases 3–5?
   - Options: (Recommended) Add BOTH: dual-chain 9/9 Flap pre-audit fork suite (Ph 3) + 30-sec interactive Judge Sandbox & live Portal telemetry in web app (Ph 4) | Add dual-chain 9/9 Flap pre-audit fork suite only (Ph 3) | Add interactive Judge Sandbox & privacy-leak comparison view only (Ph 4) | Keep current testnet fork + web app scope
   - **Answer:** (Recommended) Add BOTH: dual-chain 9/9 Flap pre-audit fork suite (Ph 3) + 30-sec interactive Judge Sandbox & live Portal telemetry in web app (Ph 4)
   - **Rationale:** Combines ShadowFlap's high-trust engineering verification with SealedFlap's instant judge UX and visual proof of why CipherRaise beats commit-reveal.

4. **[Scope]** Should we drop optional Phase 7 (`OpenFourRaiseAdapter` for Four.meme — 7+ entries, 2 prizes, closed production registry) to put 100% of execution capacity into winning Flap ($5k) + Zama ($10k cUSDT)?
   - Options: (Recommended) Drop Phase 7 (Four.meme) and focus 100% on Flap + Zama | Keep Phase 7 as optional P3 gated at the 5 Jan checkpoint
   - **Answer:** Keep Phase 7 as optional P3 gated at the 5 Jan checkpoint
   - **Rationale:** Preserves low-cost Four.meme optionality if Phases 3–4 and Phase 5 cover are ahead of schedule on 5 Jan.

#### Confirmed Decisions
- **Priority & Staffing:** Standalone P1 project in `ciperraise`; parallel-project dependency and Red Team Finding 6 contention removed.
- **Vault & Claims (P1):** Promote `CrowdTaxVault` + `CrowdTaxVaultFactory` (`DirectLaunchVaultBase`, Flap `pl-v1`, `vaultUISchema()`) to P1; add `claimTo(recipient)` and EIP-712 `claimToWithSig()` (`0-500 bps` relayer tip) to both Launcher and Vault.
- **Verification & Judge UX:** Add dual-chain (BSC Mainnet 56 & Testnet 97) 9/9 Flap pre-audit Foundry fork suite (`FlapLaunchBSC.fork.t.sol`, `FlapLaunchBSCTestnet.fork.t.sol`) + 30-second zero-wallet Judge Sandbox, live dual-chain Portal telemetry, `0x7777` salt miner, and Plaintext vs Commit-Reveal vs FHE leak comparator in `apps/web`.
- **Optional Phase 7:** Retain `phase-07-openfour-adapter-for-fourmeme.md` as optional P3 gated at the 5 Jan checkpoint.

#### Action Items
- [x] Fix broken cross-repo report/plan links and copy `researcher-261216-2105-fourmeme-flap-tracks.md` locally.
- [x] Write competitive deep-research report `reports/researcher-261217-competitors-shadowflap-sealedflap-velumi.md`.
- [x] Propagate all 4 validation decisions across `plan.md`, `architecture.md`, and `phase-01`..`phase-07`.
- [x] Checked 20 Dec: on BSC testnet v3.0.0 the launcher factory returns `lf-v1`, the vault factory `pl-v1`. The `CrowdTaxVault` and `claimToWithSig` counts fit both FHE limits (`docs/gas-table.md`, estimates not measurements).

#### Impact on Phases
- **Phase 1:** Standalone `ciperraise` setup; Spike F1 checks `factorySpecVersion()` (`lf-v1` vs `pl-v1`).
- **Phase 3:** Promoted `CrowdTaxVault` (`pl-v1` + `vaultUISchema()`) to P1; added `claimTo` + EIP-712 `claimToWithSig`; added dual-chain (56 & 97) 9/9 Flap pre-audit fork suite.
- **Phase 4:** Added `CrowdTaxVault` + `claimTo` / EIP-712 UI and 30s Judge Sandbox (`Sandbox.tsx`, `PortalTelemetry.tsx`, `LeakComparator.tsx`, `VaultPanel.tsx`); removed parallel-project contention risk.
- **Phase 5:** Added dual-chain fork suite output (`evidence/fork-suite.txt`), EIP-712 replay/tamper & Vault tax claim evidence, and EIP-712 security review checks.
- **Phase 6:** Updated video outline and Flap/Zama submission write-ups for P1 Vault, `claimTo`, dual-chain fork proof, and Judge Sandbox; removed parallel-project contention risk.
- **Phase 7:** Kept optional P3 gated on 5 Jan checkpoint (parallel-project gate removed).

### Whole-Plan Consistency Sweep
- Files reread: `plan.md`, `architecture.md`, `phase-01-start.md`, `phase-02-confidential-raise-contracts.md`, `phase-03-flap-launch-and-confidential-claim.md`, `phase-04-web-app.md`, `phase-05-testnet-evidence-and-hardening.md`, `phase-06-submission-package.md`, `phase-07-openfour-adapter-for-fourmeme.md`
- Decision deltas checked: 6 (standalone P1 priority & staffing; `CrowdTaxVault` promoted to P1; `claimTo` + EIP-712 `claimToWithSig` added; dual-chain 9/9 Flap pre-audit fork suite added; 30s Judge Sandbox & leak comparator added; Phase 7 retained as optional P3)
- Reconciled stale references: 14 (broken cross-repo links in `plan.md` & `build-plan-pdf.sh`, `cipherraise/` repo path in `phase-01` & `architecture.md`, ShadowFlap claim wording in `plan.md`, P2 vault labels across `plan.md`/`architecture.md`/`phase-03`, parallel-project staffing/checkpoint dependencies across `plan.md`/`phase-01`/`04`/`05`/`06`/`07`)
- Unresolved contradictions: 0

## Validation Log (Session 2)

### Session 2 — 2026-12-18
**Trigger:** `/ak-plan validate` after the 18 Dec review of eight rival Flap entries ([report](./reports/researcher-261218-eight-flap-entries-and-enhancements.md)) and a draft enhancement plan.
**Questions asked:** 5 (four, then one follow-up on a failed claim)

### Verification Results
- **Tier:** Full (9 phases once Phase 9 was added; 8 when read)
- **Claims checked:** 36
- **Verified:** 31 | **Failed (fixed during validation):** 4 | **Unverified:** 1

#### Failures & Fixes Applied
1. [Fact Checker] `plan.md` listed Phase 4 as "In progress" but `phase-04-web-app.md` said `status: pending`. **Fixed** to `in-progress`.
2. [Fact Checker] `plan.md` said `status: pending` although Phases 1 to 3 are done and Phases 4 and 8 are in progress. **Fixed** to `in-progress`.
3. [Fact Checker] Phase 8's check `forge build --sizes` exits with an error because the test-only `EchidnaLauncherHarness` is over the initcode limit (EIP-3860). Production contracts are fine. **Fixed** to `forge build --root contracts --sizes --skip Echidna`, which was run: exit 0, launcher 22,905 B runtime, 1,671 B headroom.
4. [Fact Checker] The repository has no `README.md`; Phase 1 lists it as created and Phases 5 and 6 say "modify". **Fixed**: Phase 9 creates the first version by 24 Dec; Phases 5 and 6 say it extends it.

#### Unverified
1. Whether a plain transfer of the tax token after Flap's exemption window was ever tested (spike F3). Recorded in open question 7; not claimed.

#### Other role findings
- [Flow Tracer] Only the Flap Guardian can upgrade the launcher beacon: `ConfidentialCrowdLauncherFactory.upgradeVaultImplementation` is `onlyGuardian` (`:128-131`); the same Guardian, or the creator, can set the auditor before the first contribution (`ConfidentialCrowdLauncher.sol:288-289`).
- [Scope Auditor] The deployment record exists as two identical copies with no sync script: `contracts/deployments/bsc-testnet.json` and `apps/web/src/data/bsc-testnet.json`. Phase 9 now edits both and checks them with `cmp`.
- [Contract Verifier] `bsc-testnet.json` has five consumers: `apps/web/src/lib/contracts.ts`, `scripts/keeper.ts`, `scripts/keeper.Dockerfile`, `scripts/e2e-testnet.ts` (reads the contracts copy), `docs/keeper.md`. Phase 9 adds link fields only, so no consumer breaks.

#### Questions & Answers

1. **[Scope]** The 18 Dec rival research suggests four cheap proof items: a proof-ledger page of what is verified on chain, source-verified contracts with links, a trust-assumptions section, and a gas table for 1, 10, 50 and 100 wallets. How should they enter the plan, given Phase 5 runs 6-11 Jan and Phase 8 ends 8 Jan?
   - Options: New Phase 9 (Recommended) | Fold into Phase 5 and 6 | Fold into Phase 8 | Do not add
   - **Answer:** New Phase 9 (Recommended)
   - **Rationale:** Keeps the crowded 6-11 Jan window for evidence runs; Phases 5 and 6 link to Phase 9 outputs.

2. **[Assumptions]** Verification found three stale or failing items: (a) Phase 4 and top-level statuses, (b) open questions 2, 3, 7 and 8 already answered by the live run and source, (c) Phase 8's `forge build --sizes` check erroring because of the Echidna harness. What should I fix?
   - Options: Fix all three (Recommended) | Statuses and questions only | Leave all as is
   - **Answer:** Fix all three (Recommended)
   - **Rationale:** Removes stale state so a fresh agent does not act on it.

3. **[Tradeoffs]** `plan.md`'s "What we claim" table compares only ShadowFlap, SealedFlap and Velumi. The field has eight rivals; Poodfun (581) and CloakFlap (500) are not in it. Two of the eight repositories were read by us; the other six rest on the research tool's report. How should the table change?
   - Options: Add a short 'also reviewed' list (Recommended) | Replace with a full eight-rival table | Leave the table unchanged
   - **Answer:** Replace with a full eight-rival table
   - **Rationale:** Complete picture for judges and for us. The recommended option was not taken, so the table labels each row by how we know it ("not re-read by us" on six rows) and states that those rows rest on the research run alone.

4. **[Scope]** The research lists optional extras that rivals show and we lack: creator vesting or LP lock, more quote assets (USDT, USD1), and sealed-bid price discovery. `plan.md` says "Not building: an auction with price discovery". When should these be decided?
   - Options: Decide on 5 Jan, default no-go (Recommended) | Pull creator vesting or LP lock in now | Rule all three out now
   - **Answer:** Pull creator vesting or LP lock in now
   - **Rationale:** Start now. Flap's own interface says the pool LP is already burned to the dead address (`IPortal.sol:24`), so the LP lock needs no work and the remaining item is creator vesting. Phase 9 step 6 is a spike with a decision on 24 Dec. Price discovery stays in "Not building". Extra quote assets were not decided: open question 9.

5. **[Scope]** The repository has no README.md, although Phase 1 lists it as created and Phases 5, 6 and 9 say "modify". Where should the first version be written?
   - Options: Phase 9, now (Recommended) | Phase 5 only (10 Jan) | Other timing
   - **Answer:** Phase 9, now (Recommended)
   - **Rationale:** The README is the submission's front door and the home for the trust text.

#### Confirmed Decisions
- **Proof and trust:** New Phase 9, 18 Dec to 5 Jan: source-verified contracts, `/proof` page, trust-assumptions section, gas table, first README.
- **Vesting:** Spike now with a go or no-go on 24 Dec; contracts frozen on 4 Jan; LP lock is already provided by Flap.
- **Rivals:** Full eight-rival table in `plan.md`, each row labelled by how we know it.
- **Housekeeping:** Statuses synced, open questions 2, 3, 7, 8 closed from evidence, size check command fixed.

#### Action Items
- [x] Add `phase-09-proof-and-trust.md` and link it from `plan.md`.
- [x] Replace the comparison table with all eight entries.
- [x] Sync statuses; close open questions 2, 3, 7, 8; fix the Phase 8 size command; clarify the relayer wording.
- [x] Phase 9 spike on creator vesting; decision on 24 Dec (lead X). Done 18 Dec: no-go recommended; the owner's confirmation is still pending.
- [x] Create `README.md` by 24 Dec (lead Y). Done 18 Dec; `README.md:22` needs the correction listed in Phase 9.
- [ ] Verify contracts on BscScan and Sourcify and record links in both copies of `bsc-testnet.json` (lead X). Sourcify runtime `match` on nine v3 addresses, excluding two beacons. BscScan not submitted, no explorer API key.
- [x] Rival re-read on 20 Dec: `plans/reports/261220-researcher-rival-entries-reread.md`. Two repos were unavailable; their current code is not verified.

#### Impact on Phases
- Phase 1: note that `README.md` was not created.
- Phase 4: status corrected to in-progress.
- Phase 5: depends on Phase 9; README line and the "contracts verified" box point to it.
- Phase 6: README wording; proof page, gas table and trust section come from Phase 9.
- Phase 8: size check command corrected in two places.
- Phase 9: new.

### Whole-Plan Consistency Sweep
- Files searched: `plan.md`, `architecture.md`, `phase-01-start.md` to `phase-09-proof-and-trust.md`
- Decision deltas checked: 8 (Phase 9 added; rival table replaced; Phase 4 and plan statuses; open questions 2, 3, 7, 8; size check command; README ownership; vesting spike; two copies of the deployment record)
- Reconciled stale references: 14 (plan status, Phase 4 status, four open questions, two size commands, three Phase 5 lines, one Phase 6 line, relayer wording, Phase 1 README note)
- Unresolved contradictions: 0

#### Unresolved questions
- Is an explorer API key available for verification, and where is it stored? (never printed or committed)
- Does Foundry's FHE setup give gas figures close enough to the live coprocessor to publish?
- Which test ERC-20 is the live quote asset, and is it Zama's `USDCMock`?
- Extra quote assets (USDT, USD1): who owns them, and do Zama wrappers exist on testnet?
- Were plain transfers of the tax token tested after the exemption window?

## Validation Log (Session 3)

### Session 3 — 2026-12-18
**Trigger:** `/ak-plan validate` straight after the 18 Dec red team (Red Team Review, Session — 2026-12-18) and the all-tracks rival review ([report](./reports/researcher-261218-all-tracks-rivals-novelty-and-first-prize-review.md)). The owner was away and asked not to be questioned.
**Questions asked:** 0 put to the owner. Five decision points are recorded below with the default now in force. Each one stays open until the owner answers.

### Verification Results
- **Tier:** Full (9 phases)
- **Claims checked:** 44 (the file and line citations the red-team edits added, and the two remaining `[UNVERIFIED]` tags)
- **Verified:** 38 | **Failed (corrected, see below):** 3 | **Unverified:** 3

#### Failures & Fixes Applied
The workflow turns a failed claim into a question for the owner. These three are citation errors in text written earlier the same day, with one correct answer each, so they were corrected and are listed here for the owner to check.

1. [Fact Checker] Phase 5 said the EIP-712 recipient-tamper and replay reverts are unit tests and not in the fork suite. They are in the fork suite too: `FlapLaunchForkBase.sol:278-297`, inside `test_fork_fullLaunchClaimEip712AndRealDexTaxIntoVault`. **Fixed** in Phase 5 and noted on red-team finding 9. The rest of finding 9 stands: five tests per chain, FHE mocked (`:22`), no list of nine checks.
2. [Fact Checker] The relayer's tip transfer in the launcher was cited as `ConfidentialCrowdLauncher.sol:543-546`. Those lines pay the recipient; the relayer is paid at `:548-551`. **Fixed** in `plan.md`, Phase 9 and the research report. The finding itself is unchanged.
3. [Contract Verifier] Phase 9 said the amount-named keys also appear in `apps/web/tests/proof-ledger.test.ts`. The test reads the record but does not name the keys. They appear in both copies of `bsc-testnet.json` (8 matches each), `scripts/e2e-testnet.ts` (4) and `proof-ledger.ts` (1). **Fixed** in Phase 9.

#### Resolved `[UNVERIFIED]` tags
- `factorySpecVersion()` in `phase-01-start.md` and `architecture.md`: `lf-v1` (`contracts/src/flap/LauncherFactoryBase.sol:88`) and `pl-v1` (`DirectLaunchVaultFactoryBase.sol:147`). Both tags removed. None remain outside the Session 1 log.

#### Unverified
1. Whether Flap's floor can be read from the Portal for the Create-page check. Spike F1 measured it instead (`spike/f1-flap-launch/NOTES.md:24-26`: $1,500 at a 50% pool share). Phase 4 has a risk row for this.
2. Whether a raise with a minimum below the floor can be driven to `abortLaunch` on the live deployment. The abort path is proven on a fork (`test_fork_abortLaunchAfter24hRefundsContributors`), not live. Phase 5 run 3 is the test.
3. Where the web build writes its output. Phase 5 assumes `apps/web/dist/`; not checked in this session.

#### Verified, worth knowing
- Keeper: `launch` is sent with `gas: 6_000_000n` (`scripts/keeper.ts:275`); recorded live launch gas is 7,867,633 (`bsc-testnet.json`, `run1_launch`); `send()` (`:156-159`) waits for the receipt and never reads its status.
- The two copies of the deployment record are byte-identical today (`cmp`).
- `problems()` (`proof-ledger.ts:201-214`) passes a testnet row that has at least one hash, so a row citing three keys still passes when two are missing. (Second pass: the gap is already closed by a test, `apps/web/tests/proof-ledger.test.ts:13-20`, which requires every cited key to exist in the record.)
- `scripts/e2e-testnet.ts` has no `abortLaunch` call; the second wallet's key is generated and discarded (`:191`).
- `Visible.tsx:61` also says "creator pool allocation fixed publicly at launch", which belongs with the wording task in Phase 9.

#### Questions & Answers

1. **[Risks]** The red team found five places where a contract change would close a leak or a gap (relayer tip, auditor, total of a failed raise, minimum contributors, hard-cap oracle). Contracts freeze on 4 Jan. What should happen?
   - Options: (Recommended) No contract change by default; disclose each limit; the owner decides by 28 Dec, and any change chosen goes into one redeploy before 4 Jan | Redeploy now with the two small changes (relayer tip, auditor fixed at `initialize`) | No contract change at all, question closed
   - **Answer:** Not answered; the owner was away. The recommended default is in force and reversible until 28 Dec.
   - **Rationale:** A redeploy invalidates the recorded runs and the Sourcify links. The relayer-tip change reverses a Validation Session 1 decision (the 0 to 500 bps tip), so it is the owner's to make.

2. **[Scope]** Phase 7 (Four.meme) is optional, decided on 5 Jan. The research and the scope reviewer both say close it now: at least eight entries, several with native modules live, and its dates overlap Phase 5 with one person on both. Close it?
   - Options: (Recommended) Close Phase 7 now | Keep the 5 Jan decision | Keep it, but move the decision to 28 Dec with the others
   - **Answer:** Not answered. The owner's earlier decision (keep, decide 5 Jan) stands unchanged. One constraint was added that does not reverse it: after 4 Jan, Phase 7 may not edit the frozen contracts.
   - **Rationale:** An earlier owner decision is not reversed without the owner.

3. **[Tradeoffs]** The plan assumes a second person for the contract review, the fresh-clone check and the submission checklist. The repository has one author. How should those steps run?
   - Options: (Recommended) Name a reviewer by 29 Dec; otherwise run each as a declared self-check and say so in the documents | Drop the second-person steps | Delay the review until someone is found
   - **Answer:** Not answered. The recommended default is written into Phases 5 and 6.
   - **Rationale:** A review described as independent that was not would be a false claim in the submission.

4. **[Scope]** The vesting spike recommended no-go on 18 Dec, six days before its 24 Dec gate, and the boxes were ticked. Confirm?
   - Options: (Recommended) Confirm no-go | Overrule and build vesting before 4 Jan
   - **Answer:** Not answered. No-go is in force; Phase 9 has an open box for the owner's confirmation.
   - **Rationale:** Vesting changes `contracts/src/` and forces a redeploy.

5. **[Assumptions]** Three questions for the organisers decide how the entry is filed: may one project enter two tracks, does Flap need to enable our factory for judging, do HackQuest votes count. Ask them?
   - Options: (Recommended) Ask all three in the hackathon Telegram by 22 Dec | Ask only the two-track question (asked on 17 Dec, no answer recorded) | Do not ask
   - **Answer:** Not answered. Phase 6 carries the task; nothing was posted, because posting on the owner's behalf was not authorised.
   - **Rationale:** The two-track answer decides whether the Zama write-up is needed at all.

#### Confirmed Decisions
None confirmed by the owner in this session. Defaults in force until the owner answers:
- Contract changes: none; limits disclosed; decision proposed for 28 Dec.
- Phase 7: unchanged (optional, decided 5 Jan), with the frozen-contract constraint.
- Second-person steps: named reviewer by 29 Dec or a declared self-check.
- Vesting: no-go.
- Price discovery: still not building.

#### Action Items
- [x] Owner: answer questions 1 to 5 above. (20 Dec: all five were answered in Validation Session 4; the organiser questions still have to be posted, and the redeploy question is tracked in TODO.md.)
- [x] Owner: commit and push the working tree (one commit, about fifty uncommitted paths on 18 Dec). (20 Dec: the working tree is committed and `main` is pushed.)
- [ ] Owner: provide an explorer API key if BscScan verification is wanted (kept in the secret store, never printed or committed).
- [ ] Repair the keeper's launch and abort path and prove it on one live raise before 4 Jan (Phase 8 item 1).
- [x] Phase 9 disclosures and README corrected; the key rename was dropped as documented in Phase 9.
- [x] Create floor and cap guidance implemented. The tip was removed entirely in v3.0.0 (Phase 4).
- [ ] Contract review 29 Dec-2 Jan and run tooling before 4 Jan (Phase 5).
- [ ] Judge guides, real-person video, Flap-page screenshots (Phase 6).

Three of these items were changed by the second red-team pass later the same day: no key rename, the contract review closes by 26 Dec, and the Flap-page screenshots are an attempt whose result is reported. See "Session — 2026-12-18 (second pass)" under Red Team Review.

#### Impact on Phases
- Phase 1: `[UNVERIFIED]` tag resolved from source.
- Phase 5: fork-suite sentence corrected (the suite does include the tamper and replay checks).
- Phase 9: relayer-tip citation corrected; the key-rename task no longer says the test names the keys.
- `architecture.md`: `[UNVERIFIED]` tag resolved.
- `plan.md`: relayer-tip citation corrected in the red-team table; finding 9 annotated; three Session 2 action items updated.
- Phases 2, 3, 4, 6, 7, 8: no change in this session beyond the red-team edits.

### Whole-Plan Consistency Sweep
- Files reread: `plan.md`, `architecture.md`, `phase-01-start.md` to `phase-09-proof-and-trust.md`
- Decision deltas checked: 4 (fork suite includes the EIP-712 tamper checks; relayer-tip line numbers; where the amount-named keys appear; `factorySpecVersion` resolved)
- Reconciled stale references: 7 (Phase 5: 1; Phase 9: 2; `plan.md`: 2; Phase 1: 1; `architecture.md`: 1)
- Unresolved contradictions: 1, carried from the red-team sweep: Phase 7's dates overlap Phase 5's evidence runs. It waits for the owner's answer to question 2.

**Recommendation:** revise, not ready for an unattended whole-plan run. One contradiction and five owner questions are open, and anything under `contracts/src/` waits for question 1. The app, script, test and documentation tasks listed under Action Items touch no contract and none of the open questions, so the owner can start them one by one.

#### Unresolved questions
- Questions 1 to 5 above.
- Is there a published Flap pre-audit checklist with nine items?
- Did the owner's GitHub account submit in an earlier Zama season (bonus pool)?
- Does Zama's Season 6 keep Season 5's real-person video rule?
- Who hosts the keeper, and with which key?

## Validation Log (Session 4)

### Session 4 — 2026-12-18
**Trigger:** The owner asked for `/ak-plan validate` again after the second red-team pass was applied. The owner was present and answered every question.
**Questions asked:** 8

### Verification Results
- **Tier:** Full (10 phases)
- **Claims checked:** 63 (the file and line citations the second red-team pass added, the consumers of the interfaces Phase 10 changes, and a search for remaining `[UNVERIFIED]` tags)
- **Verified:** 58 | **Failed:** 2 (both corrected in this session with the owner's approval) | **Unverified:** 3

#### Failures
1. [Fact Checker] `apps/web/e2e/flow.spec.ts:49-50`: the plan said the browser test "checks for" both 18 Dec amounts. It expects 1,250 on screen and 750 absent from the same panel. Corrected in Phase 9 and in the second-pass table.
2. [Fact Checker] `ConfidentialCrowdLauncher.sol:26-29` was cited for `CIPHER_SUMMARY_EN`. Lines 26-27 are the Chinese string; the English one is at `:28-29`. Corrected in `plan.md` and Phase 9. Phase 10 cites `:26-29` on purpose, because it changes both strings.

#### Unverified
- Follow-up on 20 Dec: see questions 14 and 15 for the live multiplier, listing and unsupported public creation route.
- The scope reviewer's capacity arithmetic. The figures in the plan match that report (`reports/red-team-261218-pass2-scope-and-complexity.md:153`, `:162`); they were not re-derived.

#### Verified, worth knowing
- [Contract Verifier] `buildProofRows` has six call sites: `apps/web/src/pages/Proof.tsx:5` and `apps/web/tests/proof-ledger.test.ts:10`, `:26`, `:35`, `:49`, `:56`. Merging the two hash maps at the call site reaches `/proof` without changing its signature, so the planned interface change is dropped.
- [Contract Verifier] The relayer tip is named in ten files: `ShareMath.sol`, `ConfidentialCrowdLauncher.sol`, `CrowdTaxVault.sol`, three unit tests, `ClaimPanel.tsx`, `VaultPanel.tsx`, `apps/web/src/lib/contracts.ts` and `scripts/e2e-testnet.ts`. `setAuditor` is named in the launcher, `Access.t.sol` and two audit documents. Fifteen files build or read a `RaiseConfig`. All are listed in Phase 10.
- [Flow Tracer] The keeper and the web app reach the abort case by the same rule: unwrapped funds arrived, then the abort delay after `finalize` (`scripts/keeper-decision.ts:49-51`, `apps/web/src/lib/post-deadline-steps.ts:83-99`).
- [Fact Checker] The live record holds 29 transaction keys and none for `abortLaunch`, a vault relayed claim or a share conversion. `POOL_TOKEN` is half the supply (`ConfidentialCrowdLauncher.sol:74-75`), so spike F1's $1,500 floor at a 50% pool share is the right base for the Create-page check.
- [Scope Auditor] The three address fields beside the hashes in the record (`ephemeralBob`, `aliceDest`, `bobDest`) are 42 characters each: addresses, not keys.
- No `[UNVERIFIED]` tag remains in any plan file.

#### Questions & Answers

1. **[Tradeoffs]** Contract changes for the CipherRaise launcher: the red team found leaks that only a redeploy removes (relayer tip reveals the share, auditor can be swapped before the first contribution). Work before the 4 Jan freeze is already overbooked. What do you want?
   - Options: No change (Recommended) | Tip + auditor redeploy | Decide on 27-28 Dec
   - **Answer:** Tip + auditor redeploy
   - **Rationale:** Removes two real leaks in features the entry advertises. Costs one redeploy on 3 Jan and re-recording all evidence in 4-9 Jan. Replaces the 0 to 500 bps tip decided in Validation Session 1.

2. **[Scope]** Phase 7 is the optional OpenFour adapter for the Four.meme track (at least eight rival entries, two prizes). Its dates, 6-11 Jan, overlap the Phase 5 evidence runs with one person on both. Keep it or close it?
   - Options: Close it now (Recommended) | Keep the 5 Jan gate
   - **Answer:** Keep the 5 Jan gate
   - **Rationale:** The owner's earlier decision stands. Phase 7 starts only if the 5 Jan gate finds cover for Phase 5.

3. **[Risks]** The plan has three second-person steps (contract review checklist by 26 Dec, fresh-clone check on 11 Jan, submission checklist on 14 Jan), but the repository has one author. Who does them?
   - Options: Declared self-review (Recommended) | I will name a reviewer | Drop these steps
   - **Answer:** Other
   - **Custom input:** use a subagent to review
   - **Rationale:** A subagent with a fresh context does all three steps. Documents call it an agent review; none calls it independent or an audit.

4. **[Scope]** Creator vesting was recorded as no-go on 18 Dec, on my recommendation and six days before its planned 24 Dec decision gate (it needs a contract change and a new factory). Do you confirm the no-go?
   - Options: Confirm no-go (Recommended) | Reopen vesting
   - **Answer:** Reopen vesting
   - **Rationale:** The no-go is withdrawn and vesting joins the redeploy.

5. **[Scope]** You reopened creator vesting and chose a 3 Jan redeploy. Vesting adds two config fields, a vesting contract, edits in about 15 files, uses 578 of the launcher's 1,671 spare bytes, and the tranche is paid for by contributors. How should it join the redeploy?
   - Options: Gate on 24 Dec (Recommended) | Build it, no gate | Keep it out after all
   - **Answer:** Build it, no gate
   - **Rationale:** Vesting is committed to the 3 Jan redeploy. A late vesting change delays the tip and auditor changes with it.

6. **[Architecture]** The plan needs one live testnet raise driven end to end by the keeper script before 4 Jan, but nobody is named to host it. Where does the keeper run, and with which key?
   - Options: Your machine, test key (Recommended) | Hosted container | Decide by 30 Dec
   - **Answer:** Hosted container
   - **Rationale:** Makes the "hosted keeper" claim literally true. The host and the key are still to be named by the owner.

7. **[Scope]** Three questions for the hackathon organisers are still unposted (may one project enter two tracks, must Flap enable our factory for judging, do HackQuest votes count). I have posted nothing on your behalf. How do you want to handle them?
   - Options: Draft text for me (Recommended) | I will write and post | Skip them
   - **Answer:** I will write and post
   - **Rationale:** The owner posts by 22 Dec; nothing is drafted or posted for them.

8. **[Assumptions]** This validation found two wrong citations in today's plan edits (a browser test that actually asserts 750 is NOT shown, and a line range off by two) and one simplification (the proof page can merge the two transaction maps at its call site, so buildProofRows needs no interface change). Apply them?
   - Options: Apply all three (Recommended) | Citations only | Leave as written
   - **Answer:** Apply all three (Recommended)
   - **Rationale:** Keeps the plan's citations true and removes an interface change with six call sites.

#### Confirmed Decisions
- Contracts: one redeploy on 3 Jan with no relayer tip and a bound submitter (launcher and vault), the auditor fixed at creation, and the two descriptions corrected. Three other options stay disclosed limits.
- Creator vesting: built, with no gate, in the same redeploy. Up to 20%, linear release, public, funded by contributors and said so before they contribute.
- Phase 7: the 5 Jan gate stays.
- Review steps: done by a subagent with a fresh context and labelled agent reviews.
- Keeper: hosted container, on the redeployed contracts.
- Organiser questions: the owner writes and posts them by 22 Dec.
- Corrections: two citations fixed; `/proof` reads merged maps with no interface change.

#### Action Items
- [ ] Phase 10: tests first from 19 Dec; build by 1 Jan; agent review of the diff on 2 Jan; redeploy and verify on 3 Jan.
- [x] Phase 4: receipt-wait helper that throws on a revert; tip field removed; creator-vesting fields and disclosure; auditor shown as final.
- [ ] Phase 5: agent review of the current contracts by 26 Dec; run tooling by 3 Jan, tested against the old deployment; three runs 4-9 Jan on the new one.
- [ ] Phase 8: keeper repair by 30 Dec; hosted keeper-driven raise 3-5 Jan.
- [ ] Phase 9: links, gas table, proof rows and README retaken on the new contracts; "the creator takes no free allocation" replaced.
- [ ] Owner: name the keeper's host and key; confirm or change the proposed fallback if the redeploy is late; post the organiser questions by 22 Dec; commit and push; provide an explorer API key if BscScan verification is wanted. (Commit and push done 20 Dec, see line 625; the other parts are open.)

#### Impact on Phases
- Phase 10: new. Holds the four contract changes and the redeploy.
- Phase 4: tip-default task replaced by tip removal; two requirements and two criteria added.
- Phase 5: depends on Phase 10; every run is on the new deployment from 4 Jan; reviewer is a subagent; a vesting row in the checklist; one vesting release in run 1; `/proof` merge without an interface change; two risk rows replaced.
- Phase 6: agent check of the checklist; write-ups state the creator tranche; the owner posts the organiser questions.
- Phase 8: keeper proven from a hosted container on the new deployment, 3-5 Jan; item 6 off.
- Phase 9: vesting overruled to go; three disclosures now describe the previous deployment; outputs retaken after the redeploy; two citations corrected.
- `architecture.md`: two bullets under "What stays visible".
- `plan.md`: limits note, deliverables 4 and 12, phases and schedule tables, decision paragraph, three risk rows, questions 5, 16 and 17.
- Phases 1, 2, 3 and 7: no change.

### Whole-Plan Consistency Sweep
- Files reread: `plan.md`, `architecture.md`, `phase-04-web-app.md`, `phase-05-testnet-evidence-and-hardening.md`, `phase-06-submission-package.md`, `phase-08-novelty-and-production-hardening.md`, `phase-09-proof-and-trust.md`, `phase-10-contract-changes-and-redeploy.md`, in the sections each decision touches; all plan files searched for the replaced terms
- Decision deltas checked: 7 (redeploy on 3 Jan in place of no change; relayer tip removed; auditor fixed; vesting go with no gate; agent review in place of a second person or self-review; hosted keeper; `/proof` merge at the call site)
- Reconciled stale references: 68 (`plan.md` 23; `architecture.md` 2; Phase 4: 5; Phase 5: 14; Phase 6: 5; Phase 8: 6; Phase 9: 13), plus one new phase file
- Unresolved contradictions: 0. Phase 7's dates overlap Phase 5's by the owner's decision; its 5 Jan gate lets it start only if Phase 5 has cover.

Left as written on purpose: the red-team sessions and Validation Sessions 1 to 3 keep their wording, including "no contract change by default" and the vesting no-go, as records of what was decided at the time.

**Recommendation:** proceed, with one stated risk. Both failed claims are corrected and no contradiction is open, so the plan can be implemented. The risk is the schedule: the second red-team pass already counted the days before 4 Jan as overbooked, and this session added a redeploy with ungated vesting to them. Start with the Phase 10 tests and the Phase 4 receipt helper, and settle the fallback question before 3 Jan.

#### Unresolved questions
- If the redeploy is not verified by the end of 3 Jan, does the 18 Dec deployment become the submission deployment (proposed), or does the freeze move?
- Which host runs the keeper container, and with which key?
- Does Flap's Portal accept the launch when part of the reserve leaves the launcher as plain tokens before wrapping? The vesting probe compiled; it did not run a launch.
- What does `launcherFactoryMultiplier` return for our factory, and will Flap change it if they enable the factory?
- Who relays claims once nothing on chain pays a relayer?

<!-- slug: confidential-flap-launcher -->
