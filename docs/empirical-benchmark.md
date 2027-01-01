# BSC Mainnet Empirical Launch Leakage Benchmark

- **Date captured:** 30 Dec 2026 (`2026-12-30T11:21:07.563Z`)
- **Chain / RPC:** BNB Smart Chain Mainnet (`chainId: 56`), `https://bsc-rpc.publicnode.com` (read-only, 0 transactions)
- **Window scanned:** Blocks `142354766` to `142358766` (`4,000` blocks, chunk size `100`, `41` RPC chunks per venue)
- **Early-buy window analyzed:** `[launchBlock, launchBlock + 5]` (`5` blocks post-launch)
- **Reproduce:**
  ```sh
  pnpm exec tsx scripts/measure-launch-leaks.ts --blocks 4000 --chunk 100
  ```
- **Raw artifact:** [`evidence/mainnet-empirical-benchmark.json`](../evidence/mainnet-empirical-benchmark.json) (22 KB; `perLaunch` capped to top 25 active launches while aggregate metrics cover 100% of sampled launches)

## Measured Mainnet Results

| Metric | Four.meme `TokenManager2` (`0x5c952063...0762b`) | Flap Bonding Curve Portal (`0xe2cE6ab8...C9De0`) | CipherRaise (`price-v0.1.0` / `openfour-price-v0.1.0`) |
|---|---:|---:|---|
| RPC status | `ok` (`41` chunks) | `ok` (`41` chunks) | Verified on Chain 97 + dual-chain fork |
| Raw logs in window | `987` | `88,280` | N/A |
| Launches sampled | `231` | `574` | Uniform-clearing auction |
| Early buy txs (blocks `0..5`) | `103` | `1,281` | Sealed until `saleDeadline` |
| Unique early buyers | `70` | `292` | Encrypted bid amounts & max prices |
| Repeat cross-launch snipers (≥2 launches) | `23` | `106` | External curve buys blocked (`OnlyLinkedLauncher`) |
| Mean top-3 buyer concentration | `99.73%` (`0.9973`) | `98.16%` (`0.9816`) | Capped per wallet (`walletCap`) |
| Median entry price spread (blocks `0..5`) | `1.294x` | `1.2419x` | **`1.0x`** (single clearing price for all winners) |
| Max entry price spread (blocks `0..5`) | `1.422x` | `4.7602x` | **`1.0x`** (single clearing price for all winners) |

## Topic Breakdown

### Four.meme `TokenManager2` (`987` logs)

| Topic 0 | Count | Role |
|---|---:|---|
| `0x396d5e902b675b032348d3d2e9517ee8f0c4a926603fbc075d3d282ff00cad20` | 231 | `TokenCreate` |
| `0x7db52723a3b2cdd6164364b3b766e65e540d7be48ffa89582956d8eaebe62942` | 231 | `TokenPurchase` |
| `0x48063b1239b68b5d50123408787a6df1f644d9160f0e5f702fefddb9a855954d` | 231 | Secondary curve event |
| `0x0a5575b3648bae2210cee56bf33254cc1ddfbc7bf637c0af2ac18b14fb1bae19` | 147 | Post-buy / sale event |
| `0x741ffc4605df23259462547defeab4f6e755bdc5fbb6d0820727d6d3400c7e0d` | 147 | Secondary event |

### Flap Bonding Curve Portal (`88,280` logs)

| Topic 0 | Count | Role |
|---|---:|---|
| `0x115c78ad17c4763fb97bca94f3e59dc8cb2e59c9d3862f24a694ec401200f562` | 24,843 | `FlapTokenCirculatingSupplyChanged` |
| `0x4c35e20d1e9bce377c7d9ec1572d934e46d62961f4da8af5beb8002d5906742d` | 24,833 | Companion supply/trade event |
| `0xa800a2038683844fac66747f771bfdfae862eb28b16bcfa387afa9fbacce8ff7` | 15,451 | `TokenBought` |
| `0x03a4693e592f5e75dc7c136acb39b146d2b4966c0e509c34f362dee02b3b861a` | 9,382 | `TokenSold` |
| `0xb4aa5d6b2390b2b8892ff84cb0ef9a64e969e1af22d049fa61cc2cf66c6ab7bd` | 7,437 | Fee/tax dispatch event |
| `0x504e7f360b2e5fe33cbaaae4c593bc55305328341bf79009e43e0e3b7f699603` | 574 | `TokenCreated` |

*(Note: This scan targets Flap's active BSC Mainnet Bonding Curve Portal `0xe2cE6ab80874Fa9Fa2aAE65D277Dd6B8e65C9De0`. The newer Direct Launch Portal at `0x000042108465206185A077Edc3F3fd2b49060000` recorded `0` logs in our earlier 1,500-block slice.)*

## Interpretation & Limitations

- Across **805 consecutive live BSC Mainnet launches** (`231` Four.meme + `574` Flap BCP) inside a single `4,000`-block slice (~30 minutes on BSC), **1,384 early-window buys** fired in blocks `0..5` with every bid size and fill price visible in real time.
- **Repeat cross-launch snipers:** `23` of `70` early Four.meme buyers (**32.9%**) and `106` of `292` early Flap buyers (**36.3%**) bought across ≥2 distinct launches inside that same 4,000-block window.
- **Early price spread:** Buyers arriving within just 5 blocks of launch paid a median **`1.294x`** spread on Four.meme (up to `1.422x`) and **`1.2419x`** on Flap (up to **`4.7602x`**). Mean top-3 buyer concentration was **`99.73%`** on Four.meme and **`98.16%`** on Flap.
- **Limitations:** Entry price spread is computed strictly from emitted curve buy events (`quoteWei / tokenWei`) within `[launchBlock, launchBlock + 5]` and excludes MEV/sandwich swaps on external DEX pools after migration. Buyer address counts count distinct EOAs/contracts directly rather than clustering related sniper wallets (which would raise true repeat-actor concentration further).
- **Note on privacy:** CipherRaise seals bid amounts, wallet max prices, and crowd counts via Zama FHE and clears all winning wallets at one uniform price (`1.0x` spread); wallet addresses themselves remain public on chain.
