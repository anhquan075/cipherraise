# Static Security Analysis Report (Slither)

- **Date:** 30 Dec 2026
- **Commit audited:** `e4d9bd7` (branch `feat/hackathon-sprint`, includes `OpenFourPriceLauncher` and `OpenFourPriceLauncherFactory`)
- **Tool:** Slither `0.11.6` (Solidity compiler via Foundry `v1.11.0`)
- **Command:**
  ```sh
  FOUNDRY_LINT_LINT_ON_BUILD=false slither . --filter-paths 'lib/|node_modules/|test/|script/' --json /tmp/slither-fresh.json
  ```
  (run from `contracts/`; `FOUNDRY_LINT_LINT_ON_BUILD=false` bypasses the Foundry `v1.11.0` `solar` post-build lint bug on OZ `ERC7984.sol`)
- **Scope:** All production contracts under `contracts/src/` (excluding `lib/`, `node_modules/`, `test/`, and `script/`). Note: `contracts/src/testnet/GuestRaise.sol` and `GasFaucet.sol` are testnet-only helpers included in the scan output because they live under `contracts/src/`.

> **Scope disclaimer:** This document records automated static analysis (Slither `0.11.6`) paired with CipherRaise's offline fuzz suite and seeded-bug mutation testing (`scripts/seeded-bugs.py`). It is **not** a third-party human security audit, formal verification, or guarantee against bugs—especially in external partner contracts (Flap Portal, OpenFour Core, Zama coprocessor/KMS) or off-chain relayers.

## Summary

| Impact | Raw Count | Confirmed Exploitable | Status |
|---|---:|---:|---|
| High | 13 | 0 | All triaged as false positives / intentional trusted-call patterns |
| Medium | 109 | 0 | All triaged as false positives / FHE-library return semantics / intentional rounding |
| Low | 107 | 0 | Triaged (reentrancy-guarded / `_nonZero` validated / expected `block.timestamp` checks) |
| Informational | 30 | 0 | Style / compiler / cyclomatic-complexity / event indexing notes |
| Optimization | 4 | 0 | State variables intentionally left mutable or upgrade-gap compatible |
| **Total** | **263** | **0** | **0 unaddressed High/Medium vulnerabilities** |

*(Fresh scan adds **42** raw hits from `OpenFourPriceLauncher.sol` and `OpenFourPriceLauncherFactory.sol`: **0** High, **16** Medium, **25** Low, **1** Informational, **0** Optimization — all matching the same benign patterns triaged below. During compilation, Slither logged AST name-resolution warnings on OpenZeppelin confidential-contracts interfaces `IERC7984.sol` and `IERC7984ERC20Wrapper.sol` due to Solidity 0.8.27/custom types; Foundry compilation and all tests pass without error.)*

## High Findings (13 raw)

| Check | Count | Contract(s) & Lines | Triage | Rationale |
|---|---:|---|---|---|
| `uninitialized-state` | 6 | `NativeQuoteAdapter.{_WBNB,_C_WBNB}` (`src/quote/NativeQuoteAdapter.sol#10-11`), `Erc20QuoteAdapter.{_UNDERLYING,_C_QUOTE}` (`src/quote/Erc20QuoteAdapter.sol#10-11`), `CrowdTaxVault.{totalRevenueSynced,accRevenuePerUnit}` (`src/vault/CrowdTaxVault.sol#58-59`) | False Positive | The adapter fields are initialized in their constructors (`immutable`), which Slither misreports under the AST resolution warning; `CrowdTaxVault.{totalRevenueSynced,accRevenuePerUnit}` intentionally start at `0` on proxy initialization and accumulate monotonically inside `_syncRevenue()`. |
| `arbitrary-send-eth` | 4 | `ConfidentialCrowdLauncher.initialize` (`#351`), `ConfidentialPriceLauncher.initialize` (`#291`), `PortalLaunch.launch` (`#41`), `GasFaucet._send` (`src/testnet/GasFaucet.sol#60`) | Accepted / False Positive | The three launcher paths forward exact `msg.value == IPortal(hub_).SALT_LOCK_FEE()` or `quoteWei` solely to the configured Flap Portal `hub_` validated non-zero on initialization. `GasFaucet` is a testnet-only faucet contract. |
| `reentrancy-eth` | 2 | `ConfidentialCrowdLauncher.launch` (`#471-505`), `ConfidentialPriceLauncher.launch` (`#414-448`) | False Positive (Guarded) | Both `launch()` functions carry Solady `nonReentrant`, preventing same-function and cross-function reentrancy across guarded entrypoints. The only unguarded state-reading functions (`close`, `abortStalledClose`, `initialize`) require `Open`, `Closing`, or uninitialized state respectively, whereas `launch()` requires `Unwrapping`. External calls target only immutable/configured `underlying` (WBNB), `hub`, `shareTokenDeployer`, and the newly deployed `wrappedShare`. |
| `msg-value-in-nonpayable` | 1 | `LauncherBase._launchOnHub` (`src/flap/LauncherBase.sol#84-90`) | False Positive | Inherited Flap upstream helper contract (`LauncherBase.sol`); unused internally by `ConfidentialCrowdLauncher` and `ConfidentialPriceLauncher`, which construct their own `launchTaxTokenV2` calls. |

## Medium Findings (109 raw)

| Check | Count | Contract(s) & Lines | Triage | Rationale |
|---|---:|---|---|---|
| `unused-return` | 83 | `ConfidentialCrowdLauncher`, `ConfidentialPriceLauncher`, `OpenFourCrowdLauncher`, `OpenFourPriceLauncher` (12), `PriceLevels`, `CrowdTaxVault`, `GuestRaise` | False Positive / Accepted | Zama `FHE.allow` / `FHE.allowThis` / `FHE.allowTransient` / `FHE.makePubliclyDecryptable` return `euint*`/`ebool` handles (fluent API; caller already holds the handle) and `IERC7984.confidentialTransfer` / `IConfidentialWrapper.wrap` return handles (and revert on failure). `GuestRaise` constructor `usd.approve` targets testnet mock USD. |
| `reentrancy-no-eth` | 14 | `ConfidentialCrowdLauncher`, `OpenFourCrowdLauncher`, `OpenFourPriceLauncher.{finalize,launch}` (2), `CrowdTaxVault`, `ConfidentialPriceLauncher` | False Positive (Guarded) | Slither treats Zama `FHE.*` library calls (`FHE.add`, `FHE.select`, `FHE.asEuint64`, `FHE.checkSignatures`) as arbitrary external calls because they call Zama's coprocessor/verifier contract. All state-mutating user entrypoints carry `nonReentrant` and target only the configured immutable `CoprocessorConfig` contracts, `cQuote`, or `openFourCore`. |
| `uninitialized-local` | 9 | `DirectLaunchVaultFactoryBase._validateLaunch`, `PortalLaunch.launch`, `ConfidentialCrowdLauncher`, `ConfidentialPriceLauncher`, `OpenFourPriceLauncher._claim` (`back`, `#534`), `PriceLevels.add` | False Positive | Every flagged local relies on Solidity's guaranteed zero-initialization (`0`, `false`, empty struct, or zero handle), and each conditional path only reads it when assigned (e.g. `back` in `_claim` is read only when `mayLose` is true; `counted` in `PriceLevels.add` is passed only when `countedUnit != 0`). |
| `incorrect-equality` | 2 | `OpenFourCrowdLauncher._wrapLeftover` (`#511`), `OpenFourPriceLauncher._wrapLeftover` (`#394`) | False Positive | `if (units == 0) return;` skips calling `wrap(this, 0)` when leftover wei is strictly less than `1` wrapper unit (`rate` wei). |
| `divide-before-multiply` | 1 | `CrowdTaxVault._syncRevenue` (`src/vault/CrowdTaxVault.sol#217,226`) | Accepted Design Trade-off | `units = balanceOf(this) / rate; wrappable = units * rate;` intentionally floors down to exact 6-decimal `cQUOTE` wrapper quanta so fractional dust below `rate` (`1e12` wei) stays safely in the vault until enough accumulates to wrap. |

## Low, Informational, and Optimization Findings (141 raw)

| Impact | Check | Count | Triage |
|---|---|---:|---|
| Low | `reentrancy-benign` | 42 | Guarded by `nonReentrant` or targets Zama `FHE` coprocessor / trusted factory helpers (includes `OpenFourPriceLauncher` and `OpenFourPriceLauncherFactory`). |
| Low | `missing-zero-check` | 24 | Constructor/initializer parameters are explicitly validated via `_nonZero(...)` or inline `== address(0)` reverts where needed; `hub`/`guardian`/adapter checks happen in factories and `initialize()`. |
| Low | `timestamp` | 23 | Expected for `saleDeadline`, `CLOSE_TIMEOUT` (7 days), `ABORT_LAUNCH_DELAY` (24 hours), `UNWRAP_TIMEOUT` (24 hours), and EIP-712 `deadline` signatures—all coarse relative to ~15s miner drift. |
| Low | `reentrancy-events` | 15 | Events emitted after trusted `FHE.*` or factory calls within `nonReentrant` or single-use `initializer` contexts. |
| Low | `calls-loop` | 3 | Bounded constructor-only loops in `CrowdTaxVaultFactory` (adapter allowlist array supplied at deploy) and testnet-only `GuestRaise`. |
| Info | `dead-code`, `naming-convention`, `unindexed-event-address`, `cyclomatic-complexity`, `unused-state`, `solc-version`, `low-level-calls` | 30 | Style/upstream-Flap interface conventions; `solc-version` pinned to `^0.8.27` across all contracts. |
| Opt | `constable-states` | 4 | Accepted for storage layout / proxy upgrade compatibility (`__gap`). |

## Follow-Up Verification

Because Slither is limited when tracing `FHE.*` ciphertext flows and cross-contract proxy invariants, all security-critical properties are additionally tested by:
1. Offline randomized fuzz suites in `contracts/test/fuzz/` (including plain-arithmetic auction oracles for both `ConfidentialPriceLauncher` and `OpenFourPriceLauncher`).
2. Seeded-bug mutation testing in `scripts/seeded-bugs.py` (expanded from 22 to 66 mutants across 10 Solidity files, sharded across 6 CI jobs).
3. Live BSC Testnet fork metering against Zama's `HCULimit v0.5.0` in `contracts/test/unit/AllSystemsCost.t.sol` (all 5 systems, including winner-vs-loser `claim()` equality checks on both price-limit launchers).
