# HackQuest Submission Copy — CipherRaise

> **Note:** Fix the project title spelling on HackQuest from **`CiperRaise`** → **`CipherRaise`** before submitting. Deadline: **15 Jan 2027 at 23:59 UTC** (Reward announcement: 22 Jan 2027).

## Submission Metadata

- **Project name:** `CipherRaise`
- **Tracks:** **Flap** ($5k), **Four.meme** ($5k — 2 winners: $3k / $2k), **Zama** ($10k cUSDT — up to 5 winners)
- **Live app:** `https://cipherraise.vercel.app`
- **Judge 90-second live verification portal (no wallet required):** `https://cipherraise.vercel.app/judges`
- **OpenFour preview & live sniper-block probe:** `https://cipherraise.vercel.app/openfour-preview`
- **Sandbox tour (no wallet required):** `https://cipherraise.vercel.app/sandbox?tour=1`
- **GitHub:** `https://github.com/anhquan075/cipherraise`
- **One-liner (tagline):** Confidential community raises, uniform-clearing hidden price auctions, and encrypted trading-tax dividends on Flap and OpenFour — powered by Zama FHE on BNB Chain.

## Short Description

Public presales leak who is bidding and how much, invite copy-trading and sniping, and expose exactly how short a failed raise fell. **CipherRaise** encrypts every contribution, optional max-price ceiling, share allocation, and trading-tax dividend using **Zama FHE** (`euint64` / `euint8`), keeping failed raise totals sealed (`0` revealed) and clearing winning bidders at one uniform price (`1.0x` spread). It runs end-to-end on **Flap Pool Launch** (BSC Testnet, **16/16** contracts verified on Sourcify, official **Format-6** `vault-detail` UI package), **Four.meme OpenFour** (native Slot-3 anti-sniper TradeModule, Slot-5 CustomData module, plus `OpenFourPriceLauncher` verified on dual-chain Testnet & Mainnet official Core forks), and **Nym-guarded** app-RPC routing.

## Full Track-by-Track Description

### 1. Zama Track (cUSDT Confidential Launch Infrastructure)
- **Confidentiality is essential:** Our live read-only BSC Mainnet benchmark (blocks `142354766..142358766`, 4,000 blocks, `https://bsc-rpc.publicnode.com`) sampled **805 consecutive launches** (`231` Four.meme `TokenManager2` + `574` Flap Bonding Curve Portal). Across just 5 blocks post-launch, **1,384 early buys** fired publicly, **`23/70` (32.9%)** Four.meme and **`106/292` (36.3%)** Flap early buyers were repeat cross-launch snipers, top-3 buyer concentration hit **`99.73%`** / **`98.16%`**, and early entry price spreads reached **`1.294x`** median (**`1.422x`** max) on Four.meme and **`1.2419x`** median (**`4.7602x`** max) on Flap.
- **Explicit ACL & decrypt model:** Only the contributor (plus an optional creator-named auditor for contributions/refunds only — **never** `maxLevel` — and any temporary viewer delegated via `getUserDecryptionDelegationExpirationDate`) can decrypt private values. Failed raises publish `0` instead of the real total (live Chain 97 Runs 17 & 18).
- **Machine-measured `HCULimit v0.5.0` headroom:** All 5 contract systems (`flap-v3.3.0`, `CrowdTaxVault`, `openfour-v1.5.0`, `price-v0.1.0`, `openfour-price-v0.1.0`) run under Zama's live `HCULimit v0.5.0` (`20,000,000` tx / `5,000,000` depth caps) in `contracts/test/unit/AllSystemsCost.t.sol` with peak **`5,445,224` tx HCU (27.2%)** and **`2,559,064` depth (51.2%)**.
- **Branchless uniformity:** Both `ConfidentialPriceLauncher` and `OpenFourPriceLauncher` assert identical `txHCU`, `maxHandle` depth, log count, emitter, topic count, `topics[0]`, and `data.length` between winning and losing `claim()` calls.
- **Honest limits:** Wallet addresses, tx timing, wrap/unwrap sizes, and successful raise totals are public on chain. Zama's threshold KMS/coprocessor holds decryption capability. No third-party human audit has been performed; testnet only.

### 2. Flap Track (Pool Launch + Format-6 Vault UI)
- **Live on BSC Testnet (97):** `ConfidentialCrowdLauncher` (`v3.3.0`), `CrowdTaxVault`, and all 4 `price-v0.1.0` contracts are deployed and **16/16 verified (`match`) on Sourcify**.
- **Real Flap pool + encrypted dividends:** Run 23 launched CRDIV (`0x7eedc7d0Ff112Fe2D076FF1D00d59cE127F67777`) on Flap's testnet Portal, traded through the real Flap pool, synced trading tax via `syncRevenue()`, and distributed encrypted dividends (direct and EIP-712 relayed `claimToWithSig`).
- **Official Format-6 `vault-detail` UI package:** Built with `flap-sh/flap-vault-component-template` (`1665d136`), passing `vault:check` (`0/0/0`), `vault:e2e` (`blocking: 0, warning: 0`, PC/iPad/H5 across all phases), `vault:package` (`packageFormatVersion: 6`, `artifactId: vaultui_cipherraise-crowd-tax-vault_01MB2TJNHJ3BVXT5ZHH9P1VCZX`), and `vault:verify-package`. ZIP committed at `flap-ui/vault-detail/dist/cipherraise-crowd-tax-vault.zip` (SHA-256 `39410c9bce6fa1172f203b9bf563bdbaa4dd8c4ea045ccc9b5b2c09b70630c59`).

### 3. Four.meme / OpenFour Track (Native Modules + Uniform Clearing Auction)
- **Two OpenFour launchers:** `OpenFourCrowdLauncher` (`openfour-v1.5.0`, live on our Chain 97 OpenFour fork) and **`OpenFourPriceLauncher`** (`openfour-price-v0.1.0`, runtime `21,510 B`, 8-level encrypted clearing auction linked to `PriceLevels`).
- **Native Slot-3 & Slot-5 modules:** `CipherRaiseTradeModule` (`module.trade.cipherraise_sealed_v1`) blocks external curve snipers (`OnlyLinkedLauncher`) while keeping sells open; `CipherRaiseCustomData` (`module.data.cipherraise_sealed_v1`) attests provenance, trade counts, and migration totals.
- **Dual-chain official Core fork verification:** `contracts/test/fork/OpenFourPriceOfficialCore.fork.t.sol` runs **10/10 passing** directly against Four.meme's official BSC Testnet Core (`0xd6DAC7815A3B007822E0829bcDB3f193041285Db`) and BNB Mainnet Core (`0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3`) with Slot-3/5 modules attached (using `vm.prank` in tests; Four.meme production governance has **not** registered or endorsed these modules).

## Factual Competitive Differentiation Table

*(Comparison reflects publicly documented capabilities as of late Dec 2026 — adjust only with verified facts.)*

| Capability | Plain Public Presale / Curve (Four.meme, Flap) | Typical Single-Track Privacy Hackathon Entry | CipherRaise |
|---|---|---|---|
| Encrypted individual bid amounts | No (plaintext on chain) | Often commit-reveal or single-venue wrapper | **Yes** (`euint64` via Zama FHE) |
| Encrypted max-price limit + uniform clearing (`1.0x`) | No (`1.24x–4.76x` spread measured in blocks `0..5`) | Rare | **Yes** (`price-v0.1.0` & `openfour-price-v0.1.0`) |
| Failed raise keeps total sealed (`0` published) | No (total public) | Often reveals total on failure | **Yes** (live Runs 17 & 18) |
| Winner vs loser `claim()` HCU/depth/log equality | N/A | Usually unmeasured | **Yes** (asserted in `AllSystemsCost.t.sol`) |
| `HCULimit v0.5.0` measured headroom table | N/A | Rarely measured | **Yes** (all 5 systems, peak 27.2% tx / 51.2% depth) |
| Flap Format-6 `vault-detail` package verified | N/A | Rare | **Yes** (`vault:check`/`e2e`/`package`/`verify-package`) |
| OpenFour Slot-3/5 modules + official Core dual-chain fork | Native curve only | Rare | **Yes** (Testnet + Mainnet official Core forks) |
| Live BSC Mainnet empirical leakage benchmark | N/A | Usually anecdotal | **Yes** (805 real launches measured read-only) |
| Zero-wallet live judge verification portal | N/A | Usually video/slides only | **Yes** (`/judges`, downloadable JSON receipt) |

## 2:45 Live Demo Video Shot List

| Timestamp | Scene | What to Show / Say |
|---|---|---|
| `0:00–0:20` | Hook & Mainnet Proof | Open `/openfour-preview` benchmark card: 805 real BSC Mainnet launches, 23 Four.meme & 106 Flap cross-launch snipers, up to `4.76x` spread in 5 blocks. |
| `0:20–0:55` | 90s Judge Portal | Open `https://cipherraise.vercel.app/judges` (no wallet). Watch live Chain 97 checks turn green (Run 15 auditor ACL, Run 26 revocation, Runs 17/18 `revealedTotal == 0`, Run 22 sniper revert). Click **Download verification receipt (JSON)**. |
| `0:55–1:25` | Interactive Sandbox | Open `/sandbox?tour=1`. Show two transfers where only the under-cap one counts; toggle **Public view** vs **Holder view**. |
| `1:25–1:55` | OpenFour Sniper Block & Price Auction | Back on `/openfour-preview`: click **Simulate sniper buy** (live `eth_call` revert). Highlight `OpenFourPriceLauncher` uniform clearing (`claim` winner == loser HCU `5,445,224` / depth `2,559,064`) and dual-chain official Core fork tests. |
| `1:55–2:20` | Flap Format-6 Vault & Dividends | Show `flap-ui/vault-detail/` QA screenshots (PC/iPad/H5) + Run 23 CRDIV on Flap testnet + `syncRevenue()` and EIP-712 relayed dividend claim on `/proof?run=23`. |
| `2:20–2:45` | Security & Honest Scope | Show Sourcify 16/16 match, Slither report (263 raw findings, 0 confirmed exploitable High/Medium), 66/66 seeded-bug mutation suite, Nym opt-in routing report, and honest limits (public addresses, testnet only, no third-party human audit). |

## User-Only Action Checklist (Not Executed by Agent)

1. **Run `price-v0.1.0` live testnet evidence (Runs 27 & 28)** with your funded Chain 97 key:
   - `pnpm exec tsx scripts/price-evidence-run.ts --scenario success --send`
   - `pnpm exec tsx scripts/price-evidence-run.ts --scenario failed --send`
2. **Deploy `OpenFourPriceLauncher` & run live Chain 97 fork evidence (Run 30):**
   - `forge script script/DeployOpenFourPrice.s.sol:DeployOpenFourPriceBSCTestnet --libraries src/PriceLevels.sol:PriceLevels:0x3994F8bBfCe8AbbBe766c508166fEB7f0f72Ee09 --rpc-url https://bsc-testnet-rpc.publicnode.com --broadcast`
   - `pnpm exec tsx scripts/openfour-price-run.ts --send`
3. **Run one real injected browser wallet flow (Run 29)** using MetaMask or Rabby on `https://cipherraise.vercel.app` and record the 2:45 demo video following the shot list above.
4. **Send Flap UI packages** to Flap's developer group / Artifact Workbench:
   - `flap-ui/vault-detail/dist/cipherraise-crowd-tax-vault.zip` (Format 6, SHA-256 `39410c9bce6fa1172f203b9bf563bdbaa4dd8c4ea045ccc9b5b2c09b70630c59`)
   - `cipherraise-launcher-detail-launcher.zip` (built from `flap-ui/launcher-detail/`)
5. **Submit / update HackQuest form** before **15 Jan 2027 23:59 UTC**, fixing the title typo **`CiperRaise` → `CipherRaise`**, pasting the copy above, and linking the new demo video + live `/judges` URL.
