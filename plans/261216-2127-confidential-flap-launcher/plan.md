---
title: "Confidential crowd launcher for Flap Pool Launch"
description: "Primary hackathon entry (Flap + Zama tracks): a Flap Launcher & CrowdTaxVault on BSC testnet where contribution, share, and tax-dividend amounts stay encrypted with Zama FHE, only the total is revealed, and the token launches through Flap's live Portal, with dual-chain (BSC 56 & 97) 9/9 Flap pre-audit fork verification. Optional OpenFour adapter for the Four.meme track."
status: pending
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
- Research behind this plan: [Four.meme, Flap and rules research](./reports/researcher-261216-2105-fourmeme-flap-tracks.md) and [Competitive deep research: ShadowFlap, Blind Launch by SealedFlap, and Velumi](./reports/researcher-261217-competitors-shadowflap-sealedflap-velumi.md).

Phase 1 is a four-day spike with a go/no-go gate on 20 Dec. Five things the design rests on are not verified yet (listed in Phase 1 and under Red Team Review). Phases 2-7 are written on the assumption that they pass, and each one names what changes if a spike result differs.

## What we claim

| | ShadowFlap (294 votes) | SealedFlap (221 votes) | Velumi (141 votes) | CipherRaise |
|---|---|---|---|---|
| Amounts hidden during the sale | No (`msg.value` plaintext in `Committed`) | Yes (hash + uniform deposit) | N/A (post-launch trading only) | Yes (Zama FHE `euint64`) |
| Amounts hidden after the sale | No (`Revealed` + `commits` public) | No (`Revealed` emits bid) | N/A (pool edges public; 1% fee) | Yes (only `totalRaised` revealed; shares stay `cTOKEN`) |
| Walk-away / griefing prevention | No (0% penalty refund after deadline) | Partial (10% non-reveal penalty; max 64 bidders) | N/A | Yes (funds move at contribution; O(1) claims) |
| Encrypted per-wallet limit & hard cap | No | No | No | Yes |
| Real Flap `launchTaxTokenV2` integration | Fork tests only (no live testnet launch shown) | No (`withdrawProceeds()` sends BNB to beneficiary) | Post-launch dividend vaults only ("not a launchpad") | Yes (live BSC testnet Portal + dual-chain fork tests) |
| Share & dividend claims | Public amounts; `commitId` links funder to `stealthSigner` | No token distribution | Private post-launch Flap/Pons dividends (closed-source) | Encrypted `cTOKEN` share + encrypted `CrowdTaxVault` dividends |

What stays public, and we say so: who took part, when, the total raised, and any amount a holder later converts back to a normal token. Converting the whole share in one step gives away the share, and with it the contribution. With few contributors, whoever controls all the other wallets can work out the last one's amount from the total. Zama hides amounts, not addresses.

This table reflects verified sources checked on 17 Dec 2026 (`SealedCrowdLauncher.sol`, `StealthClaimVault.sol`, `SealedFlapAuction.sol`, `velumi.xyz`, and HackQuest). Any entry can upgrade before the deadline; we check the track's entries again on 5 Jan.

## What we build

| # | Deliverable | Priority |
|---|------|----------|
| 1 | `ConfidentialCrowdLauncher`: a contribution is one confidential transfer with a callback; encrypted per-wallet limit and hard cap; close; reveal of the total only; refund path | P1 |
| 2 | `ConfidentialCrowdLauncherFactory` on Flap's `LauncherFactoryBase`, so launchers are created through `Portal.newLauncher`. Launchers are proxies, so the FHE setup runs in `initialize` | P1 |
| 3 | Launch through `Portal.launchTaxTokenV2` on BSC testnet with the revealed total as pool liquidity, and `abortLaunch()`: if no launch happens within 24 hours of the reveal, anyone can open refunds | P1 |
| 4 | Confidential claim: each contributor's share (`contribution × reserved / total`) paid as an encrypted `cTOKEN` balance (or encrypted ledger fallback if spike F3 requires), with `claimTo(recipient)` + EIP-712 gasless relayed claim (`0-500 bps` relayer tip) | P1 |
| 5 | Web app + 30s Judge Sandbox: create a raise, contribute, close and launch, claim, convert back; Flap's launch-page component; zero-wallet Judge Sandbox, live dual-chain Portal telemetry, in-browser `0x7777` salt miner, and Plaintext vs Commit-Reveal vs FHE leak comparator | P1 |
| 6 | Evidence + Dual-chain Flap fork suite: three recorded live runs on BSC testnet (launch, refund, abort), leak-check & decrypt-denied scripts, PLUS `10/10` dual-chain (BSC Mainnet 56 & Testnet 97) Foundry fork tests covering all 9 Flap pre-audit checks and Beacon upgrade survival | P1 |
| 7 | Threat model, "what stays visible" page, misuse risks and limits | P1 |
| 8 | `CrowdTaxVault` + `CrowdTaxVaultFactory` (Flap `pl-v1` `DirectLaunchVaultBase` + `vaultUISchema()`): captures trading tax and pays contributors pro-rata encrypted `cQUOTE` dividends via `claimTo(recipient)` & EIP-712 gasless relay | P1 |
<!-- Updated: Validation Session 1 - Promoted CrowdTaxVault to P1, added claimTo/EIP-712, dual-chain 9/9 fork suite, and 30s Judge Sandbox -->
| 9 | Auditor view: the creator can grant one address the right to decrypt contributions | P2 |
| 10 | OpenFour adapter: the same raise buys a launch through a forked OpenFour on BSC testnet (Four.meme track) | P3 |

Not building: a mainnet deployment (Flap mainnet needs an audit; Zama is on BSC testnet only), hidden participant addresses, an auction with price discovery, a relayer, a new token standard.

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
| 5 | [Phase 5: Testnet evidence and hardening](./phase-05-testnet-evidence-and-hardening.md) | Pending |
| 6 | [Phase 6: Submission package](./phase-06-submission-package.md) | Pending |
| 7 | [Phase 7: OpenFour adapter for Four.meme (optional)](./phase-07-openfour-adapter-for-fourmeme.md) | Pending |
| 8 | [Phase 8: Novelty and production hardening](./phase-08-novelty-and-production-hardening.md) | In progress (items 1-5 built and tested; keeper-on-a-live-raise and a real auditor decrypt still to prove; item 6, the on-chain minimum contributors, is off unless the 5 Jan checkpoint says go) |

### Schedule (Vietnam time)

| Phase | Dates | Lead | Depends on | Gate at the end |
|---|---|---|---|---|
| 1 | 17-20 Dec | X | none | Go/no-go, 20 Dec evening |
| 2 | 21-28 Dec | X | 1 | Raise, close, reveal and refund pass unit tests and one run on live testnet |
| 3 | 29 Dec-4 Jan | X | 2 | One full raise launches a token on BSC testnet and two wallets claim; one aborted raise refunds |
| 4 | 29 Dec-7 Jan | Y | 2 (uses 3 from 4 Jan) | A stranger can complete the flow in the hosted app; scope checkpoint 5 Jan |
| 5 | 6-11 Jan | X, Y | 3, 4 | Three evidence runs recorded; code freeze 12 Jan |
| 6 | 11-15 Jan | Y | 5 | Submitted by 15 Jan 12:00 UTC |
| 7 | 6-11 Jan | X | 3; decision on 5 Jan | Optional. Same days as Phase 5, so it runs only if someone other than X can carry X's part of Phase 5 |
| 8 | 18 Dec-8 Jan | X, Y | 3 | Keeper, privacy-floor meter, Slither and Echidna results, auditor view and mainnet gate done by 8 Jan; item 6 decided on 5 Jan, default no-go |

## Criteria mapping

Flap's criteria are marked preliminary; no weights are published.

| Track | Criterion | What earns it here | Phase |
|---|---|---|---|
| Flap | Pool Launch integration | Launcher & Vault factories on Flap's `LauncherFactoryBase` / `DirectLaunchVaultFactoryBase` (`pl-v1` + `vaultUISchema()`); created by `Portal.newLauncher`; real `launchTaxTokenV2` on testnet; dual-chain (56 & 97) 9/9 pre-audit fork suite; Flap's launch-page component | 3, 4 |
| Flap | Privacy design | The contract never reveals an amount; only the total is revealed; encrypted shares & `CrowdTaxVault` dividends with EIP-712 `claimTo`; written threat model with what stays public | 2, 3, 5 |
| Flap | Originality and utility | Encryption instead of commit-reveal; encrypted per-wallet limit and hard cap; no walk-away problem; gasless `claimTo` to fresh recipient wallets | 2, 3 |
| Flap | Working prototype end to end | Hosted app with 30-second zero-wallet Judge Sandbox + live dual-chain Portal telemetry + three recorded testnet runs with transaction hashes | 4, 5 |
| Zama | Use case and confidentiality design | A launchpad allocation + confidential dividend vault, named in Zama's own idea list; what is encrypted, who can decrypt what | 2, 3, 5 |
| Zama | Function, UX, mainnet readiness | BSC testnet deployment, live demo + Judge Sandbox, dual-chain Flap fork readiness, limits and next steps stated | 3, 4, 5, 6 |
<!-- Updated: Validation Session 1 - Updated criteria mapping for Vault P1, EIP-712 claimTo, dual-chain fork suite, and Judge Sandbox -->

## Success Criteria

- [ ] On BSC testnet, at least three wallets contribute different amounts, the raise closes, a token launches through Flap's Portal, and each wallet claims. All transaction hashes recorded.
- [ ] No contribution amount and no claim amount appears in any transaction input, event or storage slot of that run. A script in the repo checks this.
- [ ] The total raised is revealed with a proof checked on chain, and equals the liquidity sent to the pool.
- [ ] A contribution over the per-wallet limit or the hard cap is refused and the funds go back in the same transaction, and an observer cannot tell it from an accepted one.
- [ ] A raise below its minimum refunds every contributor without revealing amounts.
- [ ] A raise that reveals its total but cannot launch is aborted after 24 hours and refunds every contributor. Recorded on testnet.
- [ ] Each claim equals `contribution × reserved / total`, rounded down. A test shows the claims never add up to more than the reserve and states the worst-case rounding loss.
- [ ] A wallet that is not the contributor cannot decrypt a contribution or a claim. A script in the repo shows the refusal.
- [ ] Dual-chain (BSC Mainnet 56 & Testnet 97) Foundry fork tests pass 9/9 Flap pre-audit checks including Beacon proxy upgrade state survival and real DEX tax dispatch into `CrowdTaxVault`.
- [ ] Contributors can claim shares and `CrowdTaxVault` BNB tax dividends (wrapped as `cQUOTE`) to a chosen recipient via `claimTo(recipient)` or EIP-712 gasless relay without leaking their allocation or dividend amount.
- [ ] The hosted app includes a 30-second zero-wallet Judge Sandbox, live dual-chain Portal telemetry, and a Plaintext vs Commit-Reveal vs FHE leak comparator, and completes the full flow from a clean browser profile.
<!-- Updated: Validation Session 1 - Added Vault P1, EIP-712 claimTo, dual-chain 9/9 fork suite, and Judge Sandbox criteria -->
- [ ] README states what stays public, the trust placed in Zama's key holders, misuse risks and limits.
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
| The launch becomes impossible after the total is revealed (the dollar floor moved, the Portal is paused, the quote pair is disabled) | `launch()` reverts in a test or a live run | Minimum raise set 30% above the floor; `abortLaunch()` opens refunds 24 hours after the reveal. Funds still wait on Zama's decryption for the unwrap, which we state as a limit |
| FHE work per transaction exceeds Zama's compute limit (the token's transfer and our callback share one transaction; the share math uses 128-bit values) | Spike F2 or Phase 2: a contribution or a claim reverts on the limit | Contribution: drop the per-wallet limit first. Claim: fall back to a plain multiplier with a tight hard cap |
| Another Flap entry switches to encryption before the deadline | The 5 Jan search of the track's entries finds one | Our claim rests on the real launch and the three recorded runs, not on being the only one. Reword the comparison table |
| Flap publishes final requirements that we do not meet | Flap's track page changes | Check the page every Monday; the 5 Jan checkpoint re-reads it |
| One project cannot enter two tracks | Organisers' answer | Enter Flap only, or Zama only if Flap fails its spike; decide on 5 Jan |

**No-go fallback:** if the 20 Dec gate fails, reassess architecture or pivot before committing Phase 2 contract engineering. Four days of one person spent on spikes.<!-- Updated: Validation Session 1 - Standalone project fallback -->

## Open questions

1. May one project enter both Flap and Zama? Asked in the BNB Hack Telegram on 17 Dec.
2. Will Flap enable our factory on testnet, and is that needed to launch? Spike F1 and the message to Flap.
3. Quote asset: native BNB, Zama's `USDCMock`, or another enabled test ERC-20? Decided by spike F1 and Flap's answer.
4. Is Phase 7 (Four.meme) worth doing? Seven entries, two prizes. Decide on 5 Jan, only if Phases 2-4 are green and Phase 5 has dedicated cover.
5. Who are X and Y? Confirm final owner assignments (standalone P1 team).
6. Resolved in Validation Session 1: CipherRaise runs as a standalone P1 project in `ciperraise`.
7. Wrapper path or ledger path for claims? Decided by spike F3 on 19-20 Dec.
8. Exact `factorySpecVersion()` string (`lf-v1` vs `pl-v1`) required by live Flap Portal (`0x000042108465206185A077Edc3F3fd2b49060000`)? Verify in Spike F1 against `flap-sh/FlapPoolLaunchVaultExample` and live `eth_call`. `[UNVERIFIED]`<!-- Updated: Validation Session 1 - Updated staffing/spec questions -->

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
- [ ] Verify `factorySpecVersion()` (`lf-v1` vs `pl-v1`) and FHE compute limits for `CrowdTaxVault` + `claimToWithSig` during Phase 1 spikes (`F1`–`F2`).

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

<!-- slug: confidential-flap-launcher -->
