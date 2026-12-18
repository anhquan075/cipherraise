# CipherRaise Phase 3 Security, Fix-Review & Spec-to-Code Audit Report

- **Project:** CipherRaise (Confidential Crowd Launcher & Tax Vault for Flap Pool Launch + Zama FHE)
- **Target Version:** `v2.0.0` (Phase 3 contracts + P1 `CrowdTaxVault`)
- **Target Networks:** BNB Smart Chain Testnet (Chain ID `97`) & BNB Smart Chain Mainnet fork verification (Chain ID `56`)
- **Compiler:** Solc `0.8.27` (`optimizer = true`, `optimizer_runs = 200`, `evm_version = "cancun"`)
- **Date:** 2026-12-17
- **Methodology & Applied VAS Skills (`.agents/skills/`):**
  - [`agency-solidity-smart-contract-engineer`](../.agents/skills/agency-solidity-smart-contract-engineer/SKILL.md) (EIP-170 budget discipline, external deployer extraction, storage layout & Beacon proxy upgrade safety)
  - [`agency-blockchain-security-auditor`](../.agents/skills/agency-blockchain-security-auditor/SKILL.md) (invariant analysis, CEI, EIP-712 signature & replay checks, overflow bounds)
  - [`solidity-security`](../.agents/skills/solidity-security/SKILL.md) (reentrancy, external approval resets, precision/remainder accounting, native/ERC-20 edge paths)
  - [`audit-context-building`](../.agents/skills/audit-context-building/SKILL.md) (line-by-line review of `finalize` / `launch` / `abortLaunch` / `claim*` / `CrowdTaxVault._syncRevenue` & Flap `Portal` / OZ `ERC7984` boundaries)
  - [`spec-to-code-compliance`](../.agents/skills/spec-to-code-compliance/SKILL.md) (against [phase-03-flap-launch-and-confidential-claim.md](../plans/261216-2127-confidential-flap-launcher/phase-03-flap-launch-and-confidential-claim.md) and Flap `lf-v1` / `pl-v1` pre-audit requirements)
  - [`web3-audit`](../.agents/skills/web3-audit/SKILL.md) (sibling function symmetry across `claim`/`claimTo`/`claimToWithSig`, accumulator accounting desync, boundary checks)
  - [`fix-review`](../.agents/skills/fix-review/SKILL.md) (post-remediation verification of `[P3-C1]`, `[P3-H1]`, `[P3-H2]`, `[P3-M1]`, `[P3-M3]`, `[P3-L1]`, `[P3-I1]` with regression tests)
  - [`blockchain-developer`](../.agents/skills/blockchain-developer/SKILL.md) (end-to-end EIP-712, wrapper flow, and keeper automation patterns)
- **Tooling Disclosure:** `slither`, `myth`, and `echidna` are NOT installed in this environment. All findings and fix-review attestations below are grounded in manual line-by-line inspection, EIP-170 size checks, `40/40` Foundry unit/fuzz tests, and `10/10` dual-chain Foundry fork tests against live Flap Portal `0x000042108465206185A077Edc3F3fd2b49060000` on BSC Testnet (`97`) and BSC Mainnet (`56`).

---

## 1. Audit Scope & EIP-170 Bytecode Sizes

Verified via `/Users/quannguyen/.foundry/bin/forge build --root contracts --sizes` (Solc `0.8.27`, `optimizer_runs = 200`):

| Contract | File | Runtime (B) | Initcode (B) | EIP-170 Margin (B) | Status |
|---|---|---:|---:|---:|---|
| `ConfidentialCrowdLauncher` | [ConfidentialCrowdLauncher.sol](../contracts/src/ConfidentialCrowdLauncher.sol) | 22,905 | 23,119 | 1,671 | Pass (`< 24,576`) |
| `ConfidentialCrowdLauncherFactory` | [ConfidentialCrowdLauncherFactory.sol](../contracts/src/ConfidentialCrowdLauncherFactory.sol) | 6,453 | 31,716 | 18,123 | Pass |
| `CrowdTaxVault` | [CrowdTaxVault.sol](../contracts/src/vault/CrowdTaxVault.sol) | 12,293 | 12,507 | 12,283 | Pass |
| `CrowdTaxVaultFactory` | [CrowdTaxVaultFactory.sol](../contracts/src/vault/CrowdTaxVaultFactory.sol) | 7,057 | 21,729 | 17,519 | Pass |
| `ShareTokenDeployer` | [ShareTokenDeployer.sol](../contracts/src/ShareTokenDeployer.sol) | 13,092 | 13,120 | 11,484 | Pass |
| `ShareMath` (library) | [ShareMath.sol](../contracts/src/ShareMath.sol) | 85 | 135 | 24,491 | Pass |
| `ConfidentialQuoteToken` | [ConfidentialQuoteToken.sol](../contracts/src/quote/ConfidentialQuoteToken.sol) | 10,544 | 12,368 | 14,032 | Pass |
| `Erc20QuoteAdapter` | [Erc20QuoteAdapter.sol](../contracts/src/quote/Erc20QuoteAdapter.sol) | 437 | 1,005 | 24,139 | Pass |
| `NativeQuoteAdapter` | [NativeQuoteAdapter.sol](../contracts/src/quote/NativeQuoteAdapter.sol) | 444 | 1,012 | 24,132 | Pass |
| `contracts/src/flap/*` | Immutable Flap upstream contracts | — | — | — | Preserved verbatim |

---

## 2. Phase 3 Findings & Fix-Review Register

| ID | Severity | Title | Status | Verified Test Coverage |
|---|---|---|---|---|
| `[P3-C1]` | Critical | FHE accumulator `uint64` / `uint128` saturation and overflow risk in `CrowdTaxVault._syncRevenue` | **Fixed & Verified** | `TaxVault.t.sol`, `ShareMath.t.sol` |
| `[P3-H1]` | High | `CrowdTaxVault._syncRevenue` ignoring native BNB vs. direct WBNB ERC-20 deposits on native launches | **Fixed & Verified** | `TaxVault.t.sol::test_nativeVaultSyncsBothEthAndDirectWbnb`, Dual-chain fork suites |
| `[P3-H2]` | High | Missing `nonReentrant` guard on `ConfidentialCrowdLauncher.finalize` around `cQuote.unwrap` | **Fixed & Verified** | `CloseFinalize.t.sol` |
| `[P3-M1]` | Medium | Residual ERC-20 approval to Portal and unverified `vaultFactory` vault creation on `launch()` | **Fixed & Verified** | `Launch.t.sol` |
| `[P3-M2]` | Medium | `CrowdTaxVault` `revealedTotal` caching & `revenueRemainder` dust carryover behavior | **Documented / Acknowledged** | `TaxVault.t.sol::test_twoWaveTaxRevenueProRataClaimToAndEip712Relay` |
| `[P3-M3]` | Medium | `CrowdTaxVault.claimToWithSig` burned contributor nonce before checking `accRevenuePerUnit > 0` | **Fixed & Verified** | `TaxVault.t.sol::test_claimToWithSigRevertsWhenNoRevenueWithoutBurningNonce` |
| `[P3-L1]` | Low | `ConfidentialCrowdLauncher` exceeded EIP-170 `24,576 B` when bundling `ConfidentialQuoteToken` bytecode and `99999` optimizer runs | **Fixed & Verified** | `forge build --root contracts --sizes` |
| `[P3-I1]` | Info | Flap `TaxProcessorV2` holds swapped WBNB/quote until permissionless `dispatch()` is triggered | **Fixed & Verified** | `CrowdTaxVault.sol#_syncRevenue`, `FlapLaunchForkBase.sol` (`10/10` fork PASS) |

### Detailed Findings & Fix-Review Notes

#### `[P3-C1]` FHE Accumulator `uint64` / `uint128` Overflow & Truncation in `CrowdTaxVault._syncRevenue`
- **Pre-fix Risk:** `CrowdTaxVault` tracks `totalRevenueSynced` in `uint256` and scales `accRevenuePerUnit` with `ACC_PRECISION = 1e9`, while encrypted contributor entitlements use `FHE.mul(FHE.asEuint128(contrib), SafeCast.toUint128(accRevenuePerUnit))` followed by `FHE.div(..., uint128(ACC_PRECISION))` and `FHE.asEuint64(...)`. Unbounded cumulative synced revenue exceeding `type(uint64).max` or an unchecked cast of `accRevenuePerUnit` to `uint128` would silently truncate values under Solidity bitwise narrowing.
- **Remediation ([CrowdTaxVault.sol#L202-L263](../contracts/src/vault/CrowdTaxVault.sol#L202-L263)):**
  - Enforces `if (totalRevenueSynced + addedUnits > type(uint64).max) revert RevenueCapExceeded();` before mutating accumulator state.
  - Uses `SafeCast.toUint128(accRevenuePerUnit)` inside `_computeAndMarkDelta`.
- **Fix-Review Verification:** Confirmed that `addedUnits` uses `SafeCast.toUint64(wrappable / rate)`, the cap check triggers prior to any state update or `wrap()` call, and `claimedTax[contributor]` saturates safely via `hasDelta = entitled > already`.

#### `[P3-H1]` Native BNB vs. Direct WBNB Tax Receipt Desynchronization in `CrowdTaxVault._syncRevenue`
- **Pre-fix Risk:** Depending on how Flap's `TaxProcessorV2` swaps DEX taxes, a native-quote launch can deliver tax proceeds as native BNB (`address(this).balance`), WBNB (`IERC20(wbnb).balanceOf(address(this))`), or both. Wrapping only one source strands the other permanently in the vault.
- **Remediation ([CrowdTaxVault.sol#L199-L216](../contracts/src/vault/CrowdTaxVault.sol#L199-L216)):**
  - When `quoteToken == address(0)`, if `address(this).balance > 0`, `_syncRevenue()` first deposits native BNB into `underlying` (WBNB) via `IWBNBVault(underlying).deposit{value: ethBal}()`, then wraps `bal - (bal % rate)` of `IERC20(underlying).balanceOf(address(this))` into `cQuote`.
- **Fix-Review Verification:** Verified directly by `TaxVault.t.sol::test_nativeVaultSyncsBothEthAndDirectWbnb` and real PancakeSwap V2 sell-tax flows on both BSC Testnet (`97`) and BSC Mainnet (`56`) forks.

#### `[P3-H2]` Missing `nonReentrant` on `ConfidentialCrowdLauncher.finalize`
- **Pre-fix Risk:** `finalize()` checks the KMS threshold signature, mutates `revealedTotal`, `finalizedAt`, and `state`, and calls `IConfidentialWrapper(cQuote).unwrap(...)` externally. Without `nonReentrant`, any cross-function callback from an untrusted or upgraded wrapper during `Closing` could re-enter sibling state transitions.
- **Remediation ([ConfidentialCrowdLauncher.sol#L362-L382](../contracts/src/ConfidentialCrowdLauncher.sol#L362-L382)):** Added `nonReentrant` modifier alongside strict CEI ordering (`state = RaiseState.Unwrapping` prior to `unwrap`).
- **Fix-Review Verification:** Inspected all state-changing entry points (`onConfidentialTransferReceived`, `finalize`, `launch`, `abortLaunch`, `claim`, `claimTo`, `claimToWithSig`, `refund`, and `CrowdTaxVault` `syncRevenue`, `claim`, `claimTo`, `claimToWithSig`); all external-call paths share `nonReentrant`.

#### `[P3-M1]` Residual ERC-20 Allowance on Portal & Unchecked Vault Creation on `launch()`
- **Pre-fix Risk:** When launching an ERC-20 quote pair (e.g., `USD`), `safeApproveWithRetry(underlying, hub, quoteWei)` could leave residual allowance if an upstream Portal branch pulled less than approved; additionally, if `vaultFactory != address(0)` was configured yet Portal omitted vault deployment, `taxVault` would silently become `address(0)`.
- **Remediation ([ConfidentialCrowdLauncher.sol#L402-L412](../contracts/src/ConfidentialCrowdLauncher.sol#L402-L412)):**
  - Resets ERC-20 allowance via `SafeTransferLib.safeApprove(underlying, hub, 0)` immediately after `_launchOnPortal(...)` returns.
  - Enforces `if (vaultFactory != address(0) && resolvedVault == address(0)) revert VaultNotCreated();`.
- **Fix-Review Verification:** Confirmed in `Launch.t.sol` (`test_launchHappyPathDeploysTokenWrapsReservedAndWiresTaxVault` and `test_launchWithoutVaultFactoryUsesLpBpsFeeConfig`) and live Portal forks.

#### `[P3-M2]` `CrowdTaxVault` `revealedTotal` Caching & `revenueRemainder` Dust Carryover
- **Description ([CrowdTaxVault.sol#L210-L227](../contracts/src/vault/CrowdTaxVault.sol#L210-L227)):**
  - `_ensureRevealedTotal()` caches `launcher.revealedTotal()` once non-zero (`> 0`). Because `ConfidentialCrowdLauncher` finalizes `revealedTotal` atomically before `Unwrapping` and never mutates it afterwards, caching avoids repeated cross-contract `STATICCALL`s.
  - Integer division `(addedUnits * ACC_PRECISION + revenueRemainder) / total` carries any sub-precision remainder into `revenueRemainder` so subsequent waves (`test_twoWaveTaxRevenueProRataClaimToAndEip712Relay`) distribute accumulated dust fairly rather than losing it on every sync. Rounding loss per claim remains bounded to `< 1` 6-decimal `cQUOTE` unit.
- **Status:** Documented / Acknowledged.

#### `[P3-M3]` `CrowdTaxVault.claimToWithSig` Nonce Burn When `accRevenuePerUnit == 0`
- **Pre-fix Risk:** A relayer calling `CrowdTaxVault.claimToWithSig` before any tax revenue had been synced would consume `claimNonces[contributor]++`, transferring an encrypted zero and invalidating the user's off-chain signature before tax arrived.
- **Remediation ([CrowdTaxVault.sol#L156-L160](../contracts/src/vault/CrowdTaxVault.sol#L156-L160)):**
  - Executes `_syncRevenue();` and `if (accRevenuePerUnit == 0) revert NoRevenueToClaim();` **before** incrementing `claimNonces[contributor]` and before transferring.
- **Fix-Review Verification:** Explicitly tested in `TaxVault.t.sol::test_claimToWithSigRevertsWhenNoRevenueWithoutBurningNonce`: the pre-revenue relayed tx reverts with `NoRevenueToClaim()`, `claimNonces(alice)` stays `0`, and the exact same signature succeeds once tax revenue is synced.

#### `[P3-L1]` EIP-170 Runtime Bytecode Size Overrun (`29,620 B > 24,576 B`)
- **Pre-fix Risk:** Embedding `new ConfidentialQuoteToken(...)` creation bytecode inside `ConfidentialCrowdLauncher` alongside `optimizer_runs = 99999` pushed runtime size above EIP-170's `24,576 B` ceiling.
- **Remediation ([ShareTokenDeployer.sol](../contracts/src/ShareTokenDeployer.sol), [foundry.toml](../contracts/foundry.toml)):**
  - Extracted `ConfidentialQuoteToken` deployment into `ShareTokenDeployer` (`13,092 B` runtime) and set `optimizer_runs = 200`, bringing `ConfidentialCrowdLauncher` to **`22,905 B`** (`1,671 B` headroom).

#### `[P3-I1]` Flap `TaxProcessorV2` Requires Permissionless `dispatch()` to Flush Swapped Tax
- **Observed Behavior:** During PancakeSwap V2 buy/sell fork tests against live Flap Portal, `TaxProcessorV2` liquidated sell taxes into `~0.247 WBNB` held inside `TaxProcessorV2` until `ITaxProcessor.dispatch()` was invoked. Waiting solely for off-chain Flap bots would delay `_syncRevenue()`.
- **Remediation ([CrowdTaxVault.sol#L186-L192](../contracts/src/vault/CrowdTaxVault.sol#L186-L192)):**
  - Before reading contract balances in `_syncRevenue()`, `CrowdTaxVault` executes a failure-tolerant `try ITaxTokenDispatch(taxToken).taxProcessor()` -> `try ITaxProcessorDispatch(tp).dispatch() {} catch {}` hook.
  - Because `receive() external payable {}` performs no state mutation and `_syncRevenue()` is guarded by `nonReentrant` before reading balances, callers immediately sweep pending tax fees safely.

---

## 3. Spec-to-Code Compliance Matrix (Phase 3 + Flap `lf-v1` / `pl-v1`)

| Requirement / Rule | Spec Source | Implementation Location | Evidence / Status | Confidence |
|---|---|---|---|---|
| Unwrap exact `totalRaised` on `finalize()` when `>= minRaise` | `phase-03` Req 1 | `ConfidentialCrowdLauncher.sol#L374-L380` | `CloseFinalize.t.sol`, Fork #2 | 1.0 |
| Permissionless `launch()` checks unwrapped quote & calls `Portal.launchTaxTokenV2` once | `phase-03` Req 2 | `ConfidentialCrowdLauncher.sol#L386-L438` | `Launch.t.sol`, Fork #2 (`0x7777` token + real V2 pool) | 1.0 |
| Permissionless `abortLaunch()` after `24h` re-wraps quote & opens `Refunding` | `phase-03` Req 3 | `ConfidentialCrowdLauncher.sol#L462-L477` | `AbortLaunch.t.sol`, Fork #4 | 1.0 |
| Launcher acts as `EXPLICIT` `IStrategy` & pulls reserved supply via `initializeDistribution` | `phase-03` Req 4 | `ConfidentialCrowdLauncher.sol#L427-L458` | `Launch.t.sol`, Fork #2 | 1.0 |
| Wrapper path: deploy `cTOKEN`, wrap `reservedTokens`, `claim()`, `claimTo()`, `claimToWithSig()` (`0–500 bps`) | `phase-03` Req 5 | `ConfidentialCrowdLauncher.sol#L440-L554`, `ShareMath.sol#L42-L74` | `Claim.t.sol`, `Eip712Claim.t.sol`, Fork #2 | 1.0 |
| `ShareMath` 128-bit mul/div pro-rata conservation & `< 1` unit loss; zero-contrib returns encrypted `0` | `phase-03` Req 6 | `ShareMath.sol#L42-L52` | `ShareMath.t.sol` (`257` fuzz runs), `Claim.t.sol` | 1.0 |
| `description()` reports `minRaise` target & Flap metadata under 4096 B | `phase-03` Req 7 | `ConfidentialCrowdLauncher.sol#L615-L626` | `Contribute.t.sol`, Fork #1 | 1.0 |
| P1 `CrowdTaxVault` (`pl-v1`, `vaultUISchema()`, Beacon proxy, balance-delta sync, `claim*`) | `phase-03` Req 8 | `CrowdTaxVault.sol`, `CrowdTaxVaultFactory.sol` | `TaxVault.t.sol`, Fork #1–#3, #5 | 1.0 |
| Portal-only `newVault`, `creator == declaredLauncher`, unregistered launcher revert | Flap `pl-v1` | `CrowdTaxVaultFactory.sol#L109-L128` | `TaxVault.t.sol`, Fork #3 | 1.0 |
| Flap Guardian-only Beacon upgrades preserve state for Launcher & Vault | Flap `lf-v1` / `pl-v1` | `ConfidentialCrowdLauncherFactory.sol#L129-L132`, `CrowdTaxVaultFactory.sol#L171-L174` | `Access.t.sol`, Fork #5 | 1.0 |
| Encrypted contribution accessor restricted exclusively to `taxVault` | Privacy boundary | `ConfidentialCrowdLauncher.sol#L559-L565` | `TaxVault.t.sol` | 1.0 |
| No claim amounts in events or plaintext storage; privacy honesty preserved | `phase-03` Non-functional | `Claimed(contributor, recipient)`, `TaxClaimed(contributor, recipient)` | Inspected across `ConfidentialCrowdLauncher.sol` & `CrowdTaxVault.sol` | 1.0 |

---

## 4. Verification Evidence (Post-Fix)

1. **Offline Foundry Unit, Regression, Invariant & Fuzz Tests (`40/40 PASS`):**
   - Command: `/Users/quannguyen/.foundry/bin/forge test --root contracts --match-path "test/unit/*.t.sol" -vv`
   - Suites passed: `Access` (5), `Contribute` (5), `Cap` (4), `CloseFinalize` (5), `Refund` (2), `Launch` (3), `AbortLaunch` (2), `Claim` (2), `Eip712Claim` (2), `TaxVault` (4), `ShareMath` (4 including `2x257` fuzz runs), `FuzzAndInvariant` (2 including `2x256` fuzz runs).
2. **Dual-Chain Live Flap Portal Fork Verification (`10/10 PASS`):**
   - **BSC Testnet (`97`):** `/Users/quannguyen/.foundry/bin/forge test --root contracts --match-path "test/fork/FlapLaunchBSCTestnet.fork.t.sol" -vv` -> **5 passed, 0 failed**
     - `TaxVault native+WBNB balance`: `247490812609775308` wei (`~0.2475 WBNB`)
     - `Alice encrypted cWBNB dividend claimed (units)`: `154681` (exact 62.5% share)
   - **BSC Mainnet (`56`):** `/Users/quannguyen/.foundry/bin/forge test --root contracts --match-path "test/fork/FlapLaunchBSC.fork.t.sol" -vv` -> **5 passed, 0 failed**
     - `TaxVault native+WBNB balance`: `247731826146555513` wei (`~0.2477 WBNB`)
     - `Alice encrypted cWBNB dividend claimed (units)`: `154831` (exact 62.5% share)

---

## 5. Honest Security & Privacy Boundaries

- **Amounts Hidden, Addresses Public:** Zama FHE keeps individual quote contributions, token claims (`cTOKEN`), and tax dividend payouts (`cQUOTE`) encrypted on-chain, while contributor/recipient wallet addresses and aggregate `revealedTotal` remain visible on-chain (privacy honesty invariant).
- **Decryptor Liveness:** progress after `close()` depends on Zama's KMS threshold decryption service, and the escape hatches differ by phase:

  | Phase | If the service stalls | Exit |
  |---|---|---|
  | `Closing` (before `finalize`) | `finalize` cannot be called | `abortStalledClose()` after `CLOSE_TIMEOUT` (7 days), then `refund()` |
  | `Unwrapping` (after `finalize`, before the unwrapped quote arrives) | `finalizeUnwrap` never completes | **None on chain.** `launch()` and `abortLaunch()` both revert `QuoteNotUnwrapped` until the underlying quote is in the launcher, and the OZ `ERC7984ERC20Wrapper` has no cancel path |
  | `Unwrapping` (quote has arrived, launch fails) | `launch()` reverts | `abortLaunch()` after `ABORT_LAUNCH_DELAY` (24 hours), then `refund()` |

  `close`, `finalize`, `launch`, `abortStalledClose` and `abortLaunch` are permissionless, so any wallet can move the raise forward. The `Unwrapping` stall is a disclosed residual risk, not covered by a timeout.
- **Guardian Trust Assumption:** Beacon upgrades and `allowedQuoteAdapters` / `setQuoteAdapter` changes on `ConfidentialCrowdLauncherFactory` and `CrowdTaxVaultFactory` are controlled by Flap's Guardian address (`0x00004d58290854c5E9880F4b5B1993c6Ad8b0000`).
