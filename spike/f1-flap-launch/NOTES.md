# Spike F1: Flap Pool Launch on BSC Testnet (Chain 97)

- **Date:** 2026-12-17
- **Verdict:** **PASS**
- **Test Harness:** `contracts/test/spike/SpikeF1F3_BSCTestnet.fork.t.sol` (`--fork-url https://bsc-testnet-rpc.publicnode.com`)

## Live Portal & Quote Probe (`cast call`, Chain 97)
- **Portal (`0x000042108465206185A077Edc3F3fd2b49060000`):**
  - `version()`: `"v1.3.0"`
  - `SALT_LOCK_FEE()`: `5000000000000000` (`0.005 BNB`)
  - `featureFlags()`: `0` (creation NOT paused on BSC Testnet)
- **Enabled Quote Pairs (`launchQuoteConfig(0, quote)`):**
  - Native BNB (`address(0)`): `enabled = true`, `quotePriceUsd = 600e18` (`$600/BNB`)
  - Zama `USDCMock` (`0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`, 6 dec): `enabled = false`, `quotePriceUsd = 0`
  - Testnet `USD` (`0x190C989D5665a0e404B444b53CAE9AbCfb600157`, 18 dec): `enabled = true`, `quotePriceUsd = 1e18` (`$1`)
- **Spec Versions (`src/flap/`):**
  - `LauncherFactoryBase.factorySpecVersion()` = `"lf-v1"`
  - `DirectLaunchVaultFactoryBase.factorySpecVersion()` = `"pl-v1"`

## Measured Fork Results
1. **Unopened Factory Test (`test_F1_unopenedFactoryBehaviorOnTestnet`, gas `45,389,138`):**
   - `Portal.newLauncher` **ALLOWED** an unopened `SpikeLauncherFactory` -> deployed `0x4AfBB55800F3325bd643FAfC8583A8926Ccf34ac`.
   - `Portal.launchTaxTokenV2` **ALSO SUCCEEDED** from the unopened factory on BSC Testnet -> launched `0x2feB0C77F8FE8441E3Df57c83659D5B51d4B7777`.
2. **Creation Liquidity Floor (`test_F1_measureCreationFloor_50pct_and_80pct`, gas `256,492,852`):**
   - **50% pool share (`500,000` tokens):** `2.49 BNB` reverted (`LaunchLiquidityTooLow(1494e18, 1500e18)`, selector `0xa32ef056`); **`2.50 BNB` (`$1,500`) PASSED**.
   - **80% pool share (`800,000` tokens):** `1.50 BNB` reverted (`LaunchLiquidityTooLow(900e18, 937.5e18)`); **`1.5625 BNB` (`$937.50`) PASSED**.
3. **Vanity Salt Independence:**
   - Token address depends only on `Clones.predictDeterministicAddress(0x7777c57ff7dc441c1715b2e36fa581c48B782222, salt, PORTAL)`, **not** on the Launcher's address. Salts can be mined cleanly before launcher creation.
4. **Gotcha Discovered:**
   - Passing non-zero `exemptWindow` (`60`) with an empty `exemptAddrs` array reverts inside `launchTaxTokenV2` with `0x01be7b35`. Always set `exemptWindow = 0` when `exemptAddrs.length == 0`.
