# Competitive Deep Research: ShadowFlap (294), Blind Launch by SealedFlap (221), and Velumi (141) vs CipherRaise

Conducted: 2026-12-17 (Asia/Saigon) via Exa MCP (`web_search_exa`, `web_fetch_exa`), inspecting HackQuest listings, live web pages, and primary Solidity contract sources on GitHub.

## Executive Summary

Across the three named BNB Privacy Hackathon entries, **none provides end-to-end confidential amounts on a live Flap Pool Launch**:

1. **ShadowFlap (294 votes, Flap Track)** has strong Flap `pl-v1` contract craft, a gasless EIP-712 `StealthClaimVault`, and `10/10` dual-chain Foundry fork tests, **but its privacy is theater**: `commit()` accepts plaintext `msg.value`, emits `Committed(commitId, commitment, msg.value)` with `funder = msg.sender` stored on-chain, and links `funder → commitId → stealthSigner → recipient` deterministically via `Revealed` and `StealthTokensClaimed` events. It also shows fork tests only, with no live testnet deployment or launch transaction hashes.
2. **Blind Launch by SealedFlap (221 votes, Flap Track)** has crisp positioning, an honest privacy table, uniform-price clearing with a 10% non-reveal penalty, and a live BSC Testnet deployment + zero-wallet browser demo, **but zero Flap Pool Launch integration**: `SealedFlapAuction.sol` is a standalone contract with no `LauncherBase`/`LauncherFactoryBase`/`IStrategy`, no Beacon proxy, no `lockSalt`, no `launchTaxTokenV2`, a 64-bidder hard cap, and all bids become public on reveal.
3. **Velumi (141 votes, DeFi)** is a live **BSC Mainnet** (and Robinhood Chain Mainnet) ZK privacy pool for post-launch trading and private Flap/Pons dividend claims with 589 tests and polished UX, **but it is not a launchpad or pre-launch raise** (only admitted post-launch tokens), is closed-source on GitHub, charges ~1.0% round-trip fees (0.25% shield + 0.5% trade + 0.25% unshield), and still reveals deposit/withdraw amounts, addresses, and timing.

**CipherRaise's strategic edge:** CipherRaise is the only entry combining **true on-chain FHE encrypted contribution/share amounts (Zama FHE)** that stay encrypted *after* close and launch with **real Flap Pool Launch `launchTaxTokenV2` execution on BSC Testnet**. To beat all three on both judge rubric and community credibility, CipherRaise should adopt ShadowFlap's strongest engineering practices (`CrowdTaxVault` on `pl-v1` promoted to P1, `claimTo(recipient)` + optional EIP-712 gasless relay, dual-chain 9/9 Flap pre-audit fork suite) and SealedFlap's instant zero-wallet Judge Sandbox UX, while maintaining strict honesty about what stays public (addresses, total raised, and unwraps).

---

## Side-by-Side Comparison Matrix

| Dimension | ShadowFlap (294 votes) | Blind Launch by SealedFlap (221 votes) | Velumi (141 votes) | CipherRaise (Proposed) |
|---|---|---|---|---|
| **Builder / HackQuest** | 이주한 / `webinstudio-plugins/shadow-flap-bnb` | `hq_1797338358` / `azkaanugrah30-debug/blind-launch-sealedflap` | `hq_1797348101` / `Velumi-8pqfvT` | Our team (Flap + Zama tracks) |
| **Category / Track** | DeFi Infra · Flap Track | DeFi · Flap Track | DeFi (live trading + Flap/Pons dividends) | Flap Track + Zama Track |
| **Core Privacy Tech** | `keccak256` commit-reveal + EIP-712 stealth signature | `keccak256` commit-reveal + uniform deposit | Local browser ZK proofs + broadcaster + private notes | **Zama FHE (`euint64` / `euint128`) via `ERC7984` callback** |
| **Amounts hidden during sale?** | **No** — `msg.value` is plaintext (`Committed(..., msg.value)`) | **Yes** — bid amount hashed; uniform `deposit` public | N/A (post-launch trading only; deposit/withdraw amounts public) | **Yes** — encrypted `euint64` ciphertext |
| **Amounts hidden after sale?** | **No** — `amount` stored & emitted in `Revealed` | **No** — `Revealed(bidder, bid)` emitted on-chain | N/A (notes hide balance/trades; pool edges public) | **Yes** — only `totalRaised` decrypted; shares stay `cTOKEN` |
| **Wallet-to-claim unlinkability?** | **Broken** — `commits[commitId].funder` + `Revealed(commitId, stealthSigner, ...)` + `StealthTokensClaimed` links full chain | **None** — `bids[msg.sender]` public; no token claim | **Yes (post-launch)** — ZK proof + broadcaster decouples funding wallet from trade sender | **Partial (honest)** — FHE hides amounts, not addresses; `claimTo(recipient)` / EIP-712 relay decouples claim destination without claiming full anonymity |
| **Flap Pool Launch integration** | **Strong (`pl-v1`)** — `LauncherBase`, `LauncherFactoryBase`, `DirectLaunchVaultBase`, `IStrategy`, `lockSalt`, `launchTaxTokenV2` | **None** — standalone `SealedFlapAuction.sol`, `withdrawProceeds()` sends BNB to `beneficiary` | **Post-launch only** — private Flap & Pons dividend vaults; explicitly "not a launchpad" | **Full (`LauncherBase`, `LauncherFactoryBase`, `lockSalt`, `launchTaxTokenV2`, `CrowdTaxVault`)** |
| **Live Deployment / Proof** | **Fork tests only** (`10/10` BSC 56 & 97 forks; live Portal telemetry in web app) | **BSC Testnet deployed** (`0x907D...B8dA`, `0x98f8...5BF1`) + browser simulator | **BSC Mainnet & Robinhood Mainnet live** (`velumi.xyz`, 30 releases) | **Live BSC Testnet** (3 recorded runs: launch, refund, abort) + dual-chain fork tests |
| **Testing & Open Source** | MIT open-source; 10 Foundry fork tests + 4 Vitest + CI | MIT open-source; `node test/auction.test.js` | **Closed-source** (GitHub link -> `velumi.xyz`); 589 internal tests + fork E2E; unaudited | MIT open-source; Foundry FHE mock + dual-chain 9/9 Flap fork tests + leak/decrypt-denied scripts |
| **Anti-griefing / Caps** | 0% non-reveal penalty; fixed exact `targetRaise`; no per-wallet cap | 10% non-reveal penalty; bounded to `MAX_BIDDERS = 64` ($O(n^2)$ sort) | Gas caps, rate limits, 48h timelock, admin pause; 1% round-trip fee | Funds move at contribution (zero walk-away); encrypted `walletCap` & `hardCap`; `abortLaunch()` 24h safety exit; O(1) claim |

---

## Code-Level Deep Dive per Competitor

### 1. ShadowFlap (`webinstudio-plugins/shadow-flap-bnb`, 294 votes)
- **URLs:** [GitHub](https://github.com/webinstudio-plugins/shadow-flap-bnb) · [HackQuest](https://www.hackquest.io/projects/ShadowFlap) · [Live Studio](https://shadow-flap-bnb.pages.dev)
- **Verified Strengths:**
  - Inherits Flap's `LauncherBase`, `LauncherFactoryBase`, `DirectLaunchVaultBase`, `DirectLaunchVaultFactoryBase`, and `IStrategy` cleanly without touching `src/flap/`.
  - `StealthClaimVault.sol` receives 80% (`8000 bps`) of PancakeSwap V2 trading tax in native BNB with balance-delta accounting (`_sync()`) and gasless relayed EIP-712 `claimToStealth()` (`0–500 bps` relayer tip) + full `vaultUISchema()`.
  - `10/10 PASS` Foundry fork tests (`5/5` BSC Mainnet `56` + `5/5` BSC Testnet `97`) against deployed Portal `0x000042108465206185A077Edc3F3fd2b49060000`, covering all 9 Flap pre-audit checks and Beacon upgrade state survival.
  - Interactive Web Workbench featuring an in-browser Web Worker `0x7777` CREATE2 salt miner, EIP-712 front-run rejection lab, and live dual-chain Portal `eth_call` telemetry.
- **Verified Flaws (from `SealedCrowdLauncher.sol` & `StealthClaimVault.sol`):**
  1. **Zero amount confidentiality:** `commit(bytes32)` (line 201) takes `msg.value`, stores `amount: uint96(msg.value)` in `commits[commitId]`, and emits `Committed(commitId, commitment, msg.value)` (line 219). Every deposit amount is plaintext on-chain from block 1.
  2. **Broken unlinkability (deterministic graph link):** `commits[commitId]` records `funder: msg.sender` (line 211). In Phase 2, `reveal(uint256 commitId, address stealthSigner, bytes32 salt)` (line 233) emits `Revealed(commitId, stealthSigner, uint256(rec.amount))` (line 250). In Phase 3, `claimToStealth(address stealthSigner, address recipient, ...)` emits `StealthTokensClaimed(stealthSigner, recipient, amount)` (line 99) and `StealthClaimVault.claimToStealth` emits `StealthRevenueClaimed(stealthSigner, recipient, ...)` (line 375). Any block explorer script links `funder → commitId → stealthSigner → recipient` in seconds.
  3. **No live deployment or launch tx hashes:** All verification is Foundry fork tests; the web UI demonstrates builders/telemetry rather than a live raised & launched token on testnet.
  4. **Zero-penalty griefing & rigid raise mechanics:** After `revealDeadline`, unrevealed commits can call `refund()` for 100% back with zero penalty (`SealedCrowdLauncher.sol` lines 270–289), allowing free option-like walk-away; `totalCommitted + msg.value > targetRaise` reverts; no per-wallet limit prevents whale domination.

### 2. Blind Launch by SealedFlap (`azkaanugrah30-debug/blind-launch-sealedflap`, 221 votes)
- **URLs:** [GitHub](https://github.com/azkaanugrah30-debug/blind-launch-sealedflap) · [HackQuest](https://www.hackquest.io/projects/Blind-Launch-by-SealedFlap) · [Live Demo](https://azkaanugrah30-debug.github.io/blind-launch-sealedflap/)
- **Deployed Testnet Contracts (BSC Testnet 97):** `SealedFlapFactory` `0x907D34E7B5747847a529fc55717b857099caB8dA`, sample `SealedFlapAuction` `0x98f8574603F99BB4bFf0095250731F4b93915BF1`.
- **Verified Strengths:**
  - Crisp, judge-friendly narrative ("Sealed bids. One fair price. No copy-bidding, no sniping") and honest 4-row privacy table ("bid confidentiality while it matters").
  - Uniform-price clearing auction (top `slots` win, all winners pay lowest winning bid) with 10% non-reveal penalty (`NON_REVEAL_PENALTY_BPS = 1000`) and pull-payment refunds.
  - Live BSC Testnet contracts + zero-friction browser simulation demo that works without connecting a wallet.
- **Verified Flaws (from `SealedFlapAuction.sol` & README):**
  1. **Zero Flap Pool Launch integration:** Standalone 190-line contract (`SealedFlapAuction.sol`). Does not extend `LauncherBase`, `LauncherFactoryBase`, or `IStrategy`; no Beacon proxy; no `lockSalt`; no `launchTaxTokenV2`; no `launcherDataSchema()`; no vault. `withdrawProceeds()` (line 752) simply transfers BNB to `beneficiary`. The README explicitly lists "Flap Pool Launch integration on testnet" as an unchecked future milestone.
  2. **Post-reveal transparency + capital lock inefficiency:** `reveal(bid, salt)` emits `Revealed(msg.sender, bid)` (line 700), making every bid public. Every bidder must also lock the full uniform `deposit` upfront regardless of bid size.
  3. **Hard `MAX_BIDDERS = 64` cap & no token distribution:** `finalize()` runs $O(n^2)$ insertion sort on-chain (lines 717–725), capping participation at 64 addresses, and only flips `bids[valid[i]].winner = true` without minting or distributing tokens.

### 3. Velumi (`velumi.xyz`, 141 votes)
- **URLs:** [App](https://velumi.xyz) · [HackQuest](https://www.hackquest.io/projects/Velumi-8pqfvT)
- **Verified Strengths:**
  - Live on **BSC Mainnet** and **Robinhood Chain Mainnet** with 30 reproducible frontend releases and 589 tests (272 web + 172 broadcaster + 145 gateway) plus mainnet-fork E2E runs.
  - Real browser-side ZK proof generation + broadcaster + read-only gateway for post-launch trading of admitted assets (WBNB, USDT, BNB, verified Flap/Pons dividend tokens).
  - Supports **private Flap & Pons dividend vaults**: converts private trading shares into private dividend positions and claims rewards as private note balances.
  - Polished, honest UX ("Privacy, without the fine print", explicit fee breakdown, funding-wallet picker).
- **Verified Weaknesses / Gaps:**
  1. **Closed-source & unaudited:** HackQuest GitHub link points to `https://velumi.xyz/?network=bsc`; contracts are unaudited, upgradeable behind a 48h timelock, and admin-pausable.
  2. **Not a launchpad / pre-launch raise:** `velumi.xyz` explicitly states *"Is this a launchpad? No."* Tokens must already be launched and individually admitted/verified before private trading.
  3. **High fees:** 0.25% shield + 0.5% platform fee + 0.25% unshield = 1.0% total round-trip fee plus broadcast gas and token taxes.
  4. **Pool-edge & metadata visibility:** Deposit/withdrawal addresses, amounts, and timing stay public; small early anonymity set; centralized broadcaster & gateway see user requests.

---

## CipherRaise: Pros, Cons, and Enhancements to Beat All Three

### CipherRaise Pros (Existing Strengths)
1. **Only true post-sale amount privacy in the Flap track:** Uses Zama FHE (`euint64` / `euint128`) so individual contributions and allocations are never decrypted on-chain — only `totalRaised` is revealed for Flap's `poolQuote`.
2. **Real Flap `LauncherBase` + `LauncherFactoryBase` + live testnet `launchTaxTokenV2`:** Bridges the gap neither SealedFlap (no Portal wiring) nor ShadowFlap (fork tests only) nor Velumi (post-launch only) solves.
3. **Zero walk-away / griefing & O(1) claims:** Funds move at contribution via `ERC7984` `confidentialTransferAndCall` (no unrevealed-bid griefing, no 64-bidder sort cap), with encrypted `walletCap`, encrypted `hardCap`, and a 24h `abortLaunch()` safety exit.
4. **Fits BOTH Flap ($5,000) and Zama ($10,000 cUSDT) tracks** with verifiable leak-check & decrypt-denied scripts.

### CipherRaise Cons (Gaps Identified by Competitive Comparison)
1. **No stealth/unlinkable destination or gasless claim on `claim()`:** Currently `claim()` sends `cTOKEN` only to `msg.sender`, and `CrowdTaxVault` (Flap tax dividends) is relegated to P2 — whereas ShadowFlap (294) and Velumi (141) both headline Flap tax-dividend claims and unlinkable claiming.
2. **Testnet-only FHE vs ShadowFlap's Mainnet-fork proof:** Zama FHE is testnet-only until Q1 2027, and CipherRaise's fork tests currently cover testnet only rather than proving all 9 Flap pre-audit checks & Beacon upgrades on a BSC Mainnet fork too.
3. **Wrap-first UX friction vs SealedFlap's instant demo:** Requiring wallet connection + wrap + encrypt + wait for Zama decryption is slower for a hackathon judge than SealedFlap's 30-second zero-wallet browser demo.
4. **Optional Phase 7 (Four.meme) splits focus** when Four.meme already has 7+ entries for 2 prizes and closed mainnet registration.

### Ranked Enhancements to Beat ShadowFlap, SealedFlap, and Velumi
1. **Promote `CrowdTaxVault` to P1 (Flap `pl-v1` + `vaultUISchema()`)**: Pay pro-rata trading-tax BNB (via `cQUOTE`) using encrypted contributions (`contribution × revenuePerUnit - alreadyPaid`), beating ShadowFlap's plaintext `stealthAllocations` and complementing Velumi's post-launch-only dividend vault.
2. **Add `claimTo(recipient)` + EIP-712 gasless relayed claim** on both `ConfidentialCrowdLauncher` and `CrowdTaxVault` (with a bounded relayer tip, e.g., 0–500 bps), while stating honestly that FHE hides *amounts*, not *addresses* in a single-tx claim.
3. **Add Dual-Chain (BSC Mainnet 56 + Testnet 97) Flap Fork & 9/9 Pre-Audit Suite**: Prove Flap `pl-v1` / `lf-v1` factory, `launchTaxTokenV2`, real PancakeSwap V2 tax dispatch, Guardian Beacon upgrade state survival, and replay/front-run reverts on both chains alongside live BSC Testnet FHE runs.
4. **Add a 30-second Judge Sandbox + Live Portal Telemetry + Privacy Leak Comparator in `apps/web`**: Let judges inspect live BSC Mainnet/Testnet Flap Portal telemetry, test the `0x7777` CREATE2 salt miner without a wallet, and run a side-by-side "Plaintext vs Commit-Reveal (ShadowFlap/SealedFlap) vs FHE (CipherRaise)" calldata/event leak inspector.
5. **Drop Phase 7 (`OpenFourRaiseAdapter`)** to dedicate 100% of engineering time to winning Flap + Zama.
