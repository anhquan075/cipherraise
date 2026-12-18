# CipherRaise Static Analysis and Fuzzing Report

- **Project:** CipherRaise (confidential crowd raise on Flap Pool Launch with Zama FHE)
- **Date:** 2026-12-18
- **Scope:** `contracts/src/` excluding `contracts/src/flap/` (vendored from `flap-sh/FlapPoolLaunchVaultExample`, never modified)
- **Compiler:** Solc `0.8.27`, `optimizer_runs = 200`, `evm_version = "cancun"`
- **Tools run:** Slither `0.11.6`, Echidna `2.4.0`
- **Contract source changed by this work:** none. The only new files are the fuzzing harness and its config under `contracts/test/echidna/`.

This report adds to [audit-phase2.md](./audit-phase2.md) and [audit-phase3.md](./audit-phase3.md). Those two ended with a disclosure that Slither and Echidna were not installed; this is the first run of both.

## 1. Slither

Command, from the `contracts/` directory:

```bash
slither . --filter-paths "src/flap|node_modules|lib/|test/|script/" --exclude-informational --json slither.json
```

Slither analysed 69 contracts with 81 detectors and reported 70 findings. None is a vulnerability. The table gives the reason for each class; the source lines named were read, not only the tool output.

| Detector (impact, count) | Where | Disposition and evidence |
|---|---|---|
| `arbitrary-send-eth` (High, 1) | `ConfidentialCrowdLauncher.initialize` sends the salt-lock fee to `hub_` | **False positive.** `hub_` is the Flap Portal fixed when the factory was constructed, and `initialize` requires `msg.value == SALT_LOCK_FEE()` (`ConfidentialCrowdLauncher.sol:242-243`). The destination is not caller-controlled. |
| `reentrancy-eth` (High, 1) | `ConfidentialCrowdLauncher.launch` writes `state = Launched` after calling the Portal | **Not exploitable.** `launch` is `nonReentrant`. While it runs, `state` is `Unwrapping`, and the only functions that accept that state are `launch` and `abortLaunch`, which is also `nonReentrant` (`:387`, `:463`). Every other entry point reverts on the state check. |
| `uninitialized-state` (High, 6) | Immutables in `NativeQuoteAdapter` and `Erc20QuoteAdapter`; `CrowdTaxVault.accRevenuePerUnit` and `totalRevenueSynced` | **False positive.** The adapter immutables are assigned in their constructors (`Erc20QuoteAdapter.sol:24-25`, `NativeQuoteAdapter.sol:24-25`). The vault counters start at zero by design and are written in `_syncRevenue` (`CrowdTaxVault.sol:229-230`). |
| `reentrancy-no-eth` (Medium, 5) | `finalize`, `refund`, `_applyEncryptedContribution`, `CrowdTaxVault._computeAndMarkDelta` | **Accepted.** The "external calls" are FHE coprocessor operations on an address fixed at deployment. Each public entry point involved is `nonReentrant` (`finalize :362`, `refund :577`, `onConfidentialTransferReceived :303`; vault `claim`, `claimTo`, `claimToWithSig`, `syncRevenue`). |
| `uninitialized-local` (Medium, 2) | `launchValue` in `launch`, `creatorBuy` in `_launchOnPortal` | **Intended.** Zero is the correct value when the quote token is not native BNB and when the creator buys nothing. |
| `unused-return` (Medium, 28) | `FHE.allow*` handles, `confidentialTransfer` and `wrap` amounts | **Accepted.** The `FHE.allow*` calls return the handle they were given. The ignored transfer amounts are covered by the conservation properties in section 2: a transfer that silently moved less than expected would break `echidna_wallet_funds_conserved` or `echidna_launcher_balance_equals_open_contributions`. |
| `missing-zero-check` (Low, 3) | `setAuditor`, factory `allowedVaultFactory_`, `CrowdTaxVault.initialize` `quoteToken_` | **Intended.** The NatSpec defines `address(0)` as "no auditor" (`setAuditor`), "vaults disabled" (factory) and "native BNB" (vault). |
| `timestamp` (Low, 6) | Sale deadline, abort delay, close timeout, signature expiry | **Intended.** The windows are hours to days, far larger than the seconds a validator can shift a timestamp. |
| `reentrancy-benign`, `reentrancy-events` (Low, 14) | Guarded launcher functions, plus event ordering in factories | **Accepted.** The launcher functions are `nonReentrant`. The factory findings are event-after-call ordering in `newLauncher`, `newVault` and the guardian-only `upgradeVaultImplementation`. They change no state. |
| `calls-loop` (Low, 1) | `CrowdTaxVaultFactory` constructor | **Accepted.** Bounded loop over the initial adapter list, run once at deployment. |
| `constable-states` (Optimization, 3) | `CrowdTaxVault` counters | **False positive.** The variables are written in `_syncRevenue`, so they cannot be constant. |

Result: **0 findings to fix.** The Medium and Low items were reviewed by reading the cited lines; the 14 reentrancy findings in the Low class were reviewed by location and guard, not traced call by call.

## 2. Echidna

### What is fuzzed

`contracts/test/echidna/EchidnaLauncherHarness.sol` deploys the same mocked FHE stack the Foundry tests use (`MockACL`, `MockFHEVMExecutor`, `MockKMSVerifier`, `PortalMock`) and one raise with these limits: wallet cap 2,000 and hard cap 3,000 (6-decimal units), minimum raise 1,000, a 30-day sale. Three wallet contracts (`EchidnaActor`) give each wallet its own `msg.sender`, so no cheatcodes are needed.

The fuzzer chooses among four actions: `contribute`, `close`, `abortStalledClose` and `refund`, plus the time it advances between calls (up to about 4.6 days). A share of contribution amounts is biased to the boundaries: the wallet cap, one over it, a single unit, the exact room left under the hard cap, and one more than that.

Five properties, ported from the two invariants in `contracts/test/unit/FuzzAndInvariant.t.sol`:

| Property | Statement |
|---|---|
| `echidna_wallet_cap_never_exceeded` | No wallet holds more than the per-wallet cap, whatever it sent. |
| `echidna_hard_cap_never_exceeded` | The recorded total never passes the hard cap. |
| `echidna_contributions_sum_to_total_before_refunds` | Until refunds begin, the per-wallet amounts add up to the recorded total. |
| `echidna_launcher_balance_equals_open_contributions` | The launcher's confidential balance always equals what wallets still have in the raise. |
| `echidna_wallet_funds_conserved` | For every wallet, tokens held plus tokens in the raise equal everything it sent in. After a refund the wallet holds its full deposit again. |

### Result

```text
Total calls: 200000   Seed: 8639644141624377453   Unique instructions: 18990
echidna_wallet_cap_never_exceeded: passing
echidna_hard_cap_never_exceeded: passing
echidna_wallet_funds_conserved: passing
echidna_contributions_sum_to_total_before_refunds: passing
echidna_launcher_balance_equals_open_contributions: passing
```

### Evidence that the passes are not vacuous

A property that never meets the interesting state passes for free. To rule that out, a throwaway copy of the harness added one property per state, each asserting that the state is never reached. Echidna broke every one of them, so each state was reached:

- a wallet contribution at exactly the wallet cap;
- an over-cap contribution that was rejected while earlier contributions stayed intact;
- a recorded total exactly at the hard cap;
- refunds opened and a wallet paid back its full deposit.

The first attempt did not reach the hard cap or the refund payout. The sale window was one day and the time jumps were up to 11.5 days, so almost every call landed after the deadline. The harness now uses a 30-day sale and shorter jumps, and the amount bias above was added. This check file was deleted after the run; it is not in the repository.

### Reproduce

```bash
python3 -m venv /tmp/cipherraise-slither && /tmp/cipherraise-slither/bin/pip install slither-analyzer   # also provides crytic-compile
brew install echidna
cd contracts
PATH=/tmp/cipherraise-slither/bin:$PATH echidna test/echidna/EchidnaLauncherHarness.sol \
  --contract EchidnaLauncherHarness --config test/echidna/echidna.yaml --test-limit 200000
```

## 3. What was not covered

- **The `finalize` success path.** Echidna has no `vm.sign`, so it cannot forge the KMS decryption proof. The harness reaches the refund state through `abortStalledClose` (7 days after `close`). Finalize, unwrap and launch remain covered by the Foundry unit tests (40) and fork tests (10) described in [audit-phase3.md](./audit-phase3.md).
- **The real Zama coprocessor.** The properties run against the offline mocks. They show the launcher's own logic keeps the invariants; they say nothing about the production FHE stack or the KMS.
- **`CrowdTaxVault` revenue accounting.** The harness does not launch a token, so the tax dividend path is not fuzzed.
- **The `Unwrapping` stall.** If `finalizeUnwrap` never completes there is no on-chain exit. This is a design boundary already recorded in audit-phase3.md section 5, not something a fuzzer can find.
- **Mythril, symbolic execution, formal verification and mutation testing.** None was run. No mutation was applied to `contracts/src/`, so the only evidence that the properties can fail is the reachability check above, not a seeded bug.
- **`contracts/src/flap/`.** Excluded by design; it is vendored upstream code.
- **An independent external audit.** None. See `docs/mainnet-readiness.md`.
