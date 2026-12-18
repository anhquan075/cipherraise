# CipherRaise Phase 2 Security & Spec-to-Code Audit Report

- **Project:** CipherRaise (Confidential Crowd Launcher for Flap Pool Launch + Zama FHE)
- **Target Network:** BNB Smart Chain Testnet (Chain ID `97`)
- **Date:** 2026-12-17
- **Methodology & Installed VAS Skills:**
  - [`agency-solidity-smart-contract-engineer`](../.agents/skills/agency-solidity-smart-contract-engineer/SKILL.md)
  - [`agency-blockchain-security-auditor`](../.agents/skills/agency-blockchain-security-auditor/SKILL.md)
  - [`solidity-security`](../.agents/skills/solidity-security/SKILL.md)
  - [`audit-context-building`](../.agents/skills/audit-context-building/SKILL.md) (line-by-line micro-analysis + external call trace into OZ `ERC7984` & Flap `LauncherBase`/`LauncherFactoryBase`)
  - [`spec-to-code-compliance`](../.agents/skills/spec-to-code-compliance/SKILL.md) (against [phase-02-confidential-raise-contracts.md](../plans/261216-2127-confidential-flap-launcher/phase-02-confidential-raise-contracts.md))
  - [`web3-audit`](../.agents/skills/web3-audit/SKILL.md) (sibling-function check, accounting desync, boundary checks, proxy safety)
  - [`fix-review`](../.agents/skills/fix-review/SKILL.md) (remediation verification checklist)
  - [`blockchain-developer`](../.agents/skills/blockchain-developer/SKILL.md)
- **Tooling Note:** `slither`, `myth`, and `echidna` were not installed in this environment (`which slither myth echidna` returned not found). All findings are grounded in direct line-by-line code inspection, spec-to-code alignment, Foundry unit tests (`15/15 PASS`), and live BSC Testnet Chain 97 transactions.

---

## 1. Audit Scope

| File | Purpose | Notes |
|---|---|---|
| [ConfidentialCrowdLauncher.sol](../contracts/src/ConfidentialCrowdLauncher.sol) | Core FHE raise Beacon implementation | Audited in full |
| [ConfidentialCrowdLauncherFactory.sol](../contracts/src/ConfidentialCrowdLauncherFactory.sol) | Flap `lf-v1` Beacon factory | Audited in full |
| [ConfidentialQuoteToken.sol](../contracts/src/quote/ConfidentialQuoteToken.sol) | OZ `ERC7984ERC20Wrapper` with `FHE.setCoprocessor` | Audited in full + OZ parent `ERC7984.sol` & `ERC7984ERC20Wrapper.sol` |
| [Erc20QuoteAdapter.sol](../contracts/src/quote/Erc20QuoteAdapter.sol) | ERC-20 quote asset adapter (`USD` -> `cUSD`) | Audited in full |
| [NativeQuoteAdapter.sol](../contracts/src/quote/NativeQuoteAdapter.sol) | Native BNB quote adapter (`BNB`/`WBNB` -> `cWBNB`) | Audited in full |
| [IQuoteAdapter.sol](../contracts/src/quote/IQuoteAdapter.sol) | Quote adapter interface | Audited in full |
| [Deploy.s.sol](../contracts/script/Deploy.s.sol) | BSC Testnet deployment script | Audited in full |
| `contracts/src/flap/*` | Immutable Flap upstream bases (`LauncherBase`, `LauncherFactoryBase`, `LauncherHelper`, `IPortal`) | Audited at integration boundaries only (immutable per repo rule) |

---

## 2. Live BSC Testnet (Chain 97) Verification Summary (v1 Deployment)

Before applying fixes, a live end-to-end encrypted raise -> deadline close -> Zama KMS public decryption -> on-chain `KMSVerifier` finalization -> negative privacy check completed on Chain 97:

- **Deployer:** `0xb892f92b1d9DC71Bcdca2F9C3342aabEd5e51A50`
- **Deployed v1 Addresses:**
  - `ConfidentialQuoteToken` (`cUSD`): `0x2E5259b391121Be9BCfE3194062c9CcE5de282b4` (tx `0xc6dc43568675dbdc8748786b8c601cbc555a17153a7e4f8490df67431a7d98ff`)
  - `Erc20QuoteAdapter`: `0xA001B03cf43D3fAc18a762e5b94682D34584898d` (tx `0xfafe328e82465a27b7dd9b99e23a80359424e8f3677a79c4e53f4e77a83bde9f`)
  - `ConfidentialCrowdLauncherFactory`: `0x489422E203467F758D94854Cb90797fba9A207E5` (tx `0x894f368ff4a9bc1a505c0fe0a707a542a1f23292e300cb9284dd61684b4eb452`)
  - `LauncherBeacon`: `0xcbD9Be697898A7709A5297b19D8C37e99EdA97EA`
- **Live Launcher Round-Trip (`0x703998b0f19E70F6428E88C7c3A571DE1878fCdA`):**
  1. `Portal.newLauncher` (`0x00990e3e45d2aa8eaaf5999f00afc8d6395a4aa6475e5fbc5308fc631230fd8b`, gas `789,228`) -> predicted `0x7777` token `0xbBfB57da4F4c05F91CCaf1CF1Fabf5AB25D77777`
  2. `USD.mint` + `USD.approve` + `cUSD.wrap(50e18)` (`0x38b89d55f8c17f0bfe34ac0679cce6657e9b3f789d8e3c3af46c3033c058b87d`, gas `358,519`)
  3. Zama `sdk.encrypt(6 cUSD)` (`16,703 ms` cold key download) -> `cUSD.confidentialTransferAndCall` (`0x97fc1461e4496781af068a1de354d4dd3109133897049b58de96c4690c0d68ef`, gas `1,305,324`, `contributorCount = 1`)
  4. `launcher.close()` (`0x912e661bf540cd76e4b0e11ac245c57ab3a6b6fcd07b2c5c991671966727558b`, gas `112,134`)
  5. Live Zama Testnet Relayer `decryptPublicValues([0xb3f7...0500])`: `5,292 ms` on attempt 1 -> `clearTotal = 6000000`
  6. `launcher.finalize(6000000, proof)` (`0xaf241dc85b5bb3c42b6bf79aca5811197e98a0dca66cdb03ebe70f7b57c6c255`, gas `381,931`) -> `state = 3 (Unwrapping)`, `revealedTotal = 6000000`
  7. Live negative privacy check on `contributions[deployer]` (`0x2ad6...0500`): `sdk.decryption.decryptPublicValues` **DENIED** (`Public decryption failed`)

*(Note: step 5 `contributeOverCap8` on that run reverted with `SaleClosed()` because `saleDuration = 45s` elapsed during the `16.7s` cold SDK key fetch; Part C re-runs with `saleDuration = 120s`.)*

---

## 3. Severity Summary

| Severity | Count | Status (Post-Remediation) |
|---|---:|---|
| **Critical** | 1 | **1 Fixed** (`[C-1]`) |
| **High** | 2 | **2 Fixed** (`[H-1]`, `[H-2]`) |
| **Medium** | 4 | **3 Fixed** (`[M-1]`–`[M-3]`), **1 Acknowledged Invariant** (`[M-4]`) |
| **Low / Gas / QA** | 6 | **4 Fixed** (`[L-1]`–`[L-4]`), **2 Acknowledged / Info** (`[L-5]`, `[L-6]`) |

---

## 4. Findings Register

### [C-1] Modular `uint64` Overflow in `FHE.add` Bypasses `walletCap` / `hardCap` & Desyncs Accounting

- **Severity:** Critical
- **Location:** [ConfidentialCrowdLauncher.sol#L188-L195](file:///Users/quannguyen/Documents/coding-stuff/ciperraise/contracts/src/ConfidentialCrowdLauncher.sol#L188-L195)
- **Description:**
  `FHE.add(euint64, euint64)` delegates to `Impl.add` and executes **unchecked arithmetic modulo $2^{64}$** (unlike Solidity 0.8 checked math). Computing `next = FHE.add(prev, amount)` and `nextTotal = FHE.add(totalRaised, amount)` before comparing `FHE.le(next, eWalletCap)` and `FHE.le(nextTotal, eHardCap)` allows any sum $\ge 2^{64}$ to wrap around below the cap.
- **Concrete Exploit / Impact:**
  If `hardCap` / `walletCap` is configured in the upper range of `uint64` (e.g., meme-denominated or $18$-to-$6$ wrapped supply $\ge 10^{19}$ raw units), or if an attacker splits two transfers `a + b >= 2^64`, `next` wraps to `(a + b) mod 2^64 <= walletCap`. `ok` evaluates to `true`, so:
  1. Cap enforcement fails silently.
  2. `totalRaised` wraps below `cQuote.balanceOf(launcher)` — causing accounting desync that either traps `cQuote`, forces a valid raise into `Refunding`, or renders Phase 3 `ShareMath` insolvent (`sum(contributions) > revealedTotal`).
- **Recommendation:**
  Since `prev <= eWalletCap` and `totalRaised <= eHardCap` are maintained as invariants from `initialize()`, compute remaining headroom with non-underflowing subtraction instead of overflowing addition:
  ```solidity
  euint64 prev = contributions[from];
  bool hasPrev = FHE.isInitialized(prev);
  euint64 remWallet = hasPrev ? FHE.sub(eWalletCap, prev) : eWalletCap;
  euint64 remHard = FHE.sub(eHardCap, totalRaised);
  ok = FHE.and(FHE.le(amount, remWallet), FHE.le(amount, remHard));

  euint64 next = hasPrev ? FHE.add(prev, amount) : amount;
  euint64 nextTotal = FHE.add(totalRaised, amount);
  euint64 updatedContrib = FHE.select(ok, next, prev);
  euint64 updatedTotal = FHE.select(ok, nextTotal, totalRaised);
  ```

---

### [H-1] Unvalidated `quoteAdapter` in Factory & Unverified `underlying()` Pairing in Adapters

- **Severity:** High
- **Locations:**
  - [ConfidentialCrowdLauncherFactory.sol#L66-L85](file:///Users/quannguyen/Documents/coding-stuff/ciperraise/contracts/src/ConfidentialCrowdLauncherFactory.sol#L66-L85)
  - [Erc20QuoteAdapter.sol#L15-L19](file:///Users/quannguyen/Documents/coding-stuff/ciperraise/contracts/src/quote/Erc20QuoteAdapter.sol#L15-L19)
  - [NativeQuoteAdapter.sol#L15-L19](file:///Users/quannguyen/Documents/coding-stuff/ciperraise/contracts/src/quote/NativeQuoteAdapter.sol#L15-L19)
- **Description:**
  1. `_newLauncher` checks `c.vaultFactory`, but accepts **any arbitrary `c.quoteAdapter` address**. A creator can deploy a malicious `IQuoteAdapter` that reports trusted `portalQuoteToken()`/`rate()` metadata in `description()`, or points `confidentialQuoteToken()` to a fee-on-transfer wrapper / fake ERC-7984 token (violating OZ `ERC7984ERC20Wrapper` invariant and causing Phase 3 unwrap shortfalls), or changes `rate()` after the raise closes.
  2. `Erc20QuoteAdapter` and `NativeQuoteAdapter` never verify `IERC7984ERC20Wrapper(cQuote_).underlying() == underlying_` (or `wbnb_`) and `rate() > 0` in their constructors.
- **Recommendation:**
  1. Validate `underlying()` and `rate() > 0` in both adapter constructors (`UnderlyingMismatch`, `InvalidRate`).
  2. Add a Guardian-managed `allowedQuoteAdapters` allowlist on `ConfidentialCrowdLauncherFactory` seeded in the constructor and enforced inside `_newLauncher` (`UnsupportedQuoteAdapter`).

---

### [H-2] Permanent Fund Lock in `Closing` Without KMS Timeout Escape & Missing `receive()` for Native Unwrap

- **Severity:** High
- **Location:** [ConfidentialCrowdLauncher.sol#L216-L257](file:///Users/quannguyen/Documents/coding-stuff/ciperraise/contracts/src/ConfidentialCrowdLauncher.sol#L216-L257)
- **Description:**
  1. Once `close()` transitions `state` to `RaiseState.Closing`, funds can only move forward via `finalize()`, which requires a live Zama KMS threshold signature proof. If KMS keys rotate/stall or a testnet relayer drops a handle permanently, `refund()` reverts forever (`RefundUnavailable`), even though `refund()` requires no total decryption.
  2. No `receive() external payable` exists. When Phase 3 calls `WBNB.withdraw()` via `NativeQuoteAdapter` to receive native BNB for `Portal.launchTaxTokenV2{value: ...}`, the unwrap call will revert.
- **Recommendation:**
  - Store `closedAt = uint64(block.timestamp)` in `close()` and add a permissionless `abortStalledClose()` callable when `state == RaiseState.Closing && block.timestamp >= closedAt + CLOSE_TIMEOUT` (`7 days`) to transition cleanly to `RaiseState.Refunding`.
  - Add `receive() external payable` restricted to `msg.sender == IQuoteAdapter(quoteAdapter).underlyingToken()` (`UnauthorizedNativeSender()`).

---

### [M-1] `setAuditor()` Vulnerable to Zero-Balance Front-Running DoS

- **Severity:** Medium
- **Location:** [ConfidentialCrowdLauncher.sol#L168-L173](file:///Users/quannguyen/Documents/coding-stuff/ciperraise/contracts/src/ConfidentialCrowdLauncher.sol#L168-L173), [L206-L212](file:///Users/quannguyen/Documents/coding-stuff/ciperraise/contracts/src/ConfidentialCrowdLauncher.sol#L206-L212)
- **Description:**
  Because `auditor` is absent from `RaiseConfig`, the creator must call `setAuditor()` in a second transaction after `Portal.newLauncher`. Any unprivileged attacker holding **0 `cQuote`** can front-run `setAuditor()` with `cQuote.confidentialTransferAndCall(launcher, enc(0), proof, "")`. `ERC7984` succeeds on a 0 transfer and invokes `onConfidentialTransferReceived`, incrementing `contributorCount` to `1` and permanently locking `setAuditor()` (`AuditorLocked`).
- **Recommendation:**
  Add `address auditor` directly into `RaiseConfig` so it is initialized atomically inside `initialize()` with zero front-run window (keeping `setAuditor()` available only while `contributorCount == 0`).

---

### [M-2] Unbounded `saleDuration` (Up to 136 Years) & Unchecked Metadata Lengths

- **Severity:** Medium
- **Location:** [ConfidentialCrowdLauncher.sol#L121-L126](file:///Users/quannguyen/Documents/coding-stuff/ciperraise/contracts/src/ConfidentialCrowdLauncher.sol#L121-L126), [L275-L286](file:///Users/quannguyen/Documents/coding-stuff/ciperraise/contracts/src/ConfidentialCrowdLauncher.sol#L275-L286)
- **Description:**
  `c.saleDuration` only checks `!= 0`. Setting `type(uint32).max` locks funds until `2162` (136 years) because `close()` cannot be called before `saleDeadline`. Additionally, empty or multi-kilobyte `name`/`symbol` can violate token metadata assumptions or exceed Flap Portal's `4096`-byte `description()` cap.
- **Recommendation:**
  Enforce `MIN_SALE_DURATION` (`60 seconds`) `<= c.saleDuration <= MAX_SALE_DURATION` (`30 days`), `1 <= bytes(c.name).length <= 64`, and `1 <= bytes(c.symbol).length <= 32`.

---

### [M-3] Beacon Proxy CREATE2 Salt Not Bound to `creator`

- **Severity:** Medium
- **Location:** [ConfidentialCrowdLauncherFactory.sol#L72](file:///Users/quannguyen/Documents/coding-stuff/ciperraise/contracts/src/ConfidentialCrowdLauncherFactory.sol#L72)
- **Description:**
  `LibClone.deployDeterministicERC1967BeaconProxy(beacon, c.salt)` passes `c.salt` directly without mixing `creator`. While `c.salt` ends up locked on `Portal`, binding proxy creation to `keccak256(abi.encode(creator, c.salt))` prevents cross-creator deterministic proxy collisions if a salt lock is ever released or reused.
- **Recommendation:**
  Derive `bytes32 proxySalt = keccak256(abi.encode(creator, c.salt));` before calling `LibClone.deployDeterministicERC1967BeaconProxy`.

---

### [M-4] `ERC7984._transferAndCall` Best-Effort Refund Invariant & Operational Dependency

- **Severity:** Medium (Design / Upgradeability Invariant)
- **Location:** `ConfidentialCrowdLauncher.sol#L178-L213` <-> `@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol#L260-L284`
- **Description:**
  Auditing the external call chain (`audit-context-building` rule) reveals OZ `ERC7984._transferAndCall` performs a **best-effort** refund (`_update(to, from, FHE.select(ok, 0, sent))`). If a receiver ever transfers, unwraps, or burns `cQuote` *inside* `onConfidentialTransferReceived`, `ERC7984` silently refunds `0` even when returning `ok = false`. Current `ConfidentialCrowdLauncher` does not call `cQuote` inside the hook (safe today), **however** any future Beacon upgrade must treat "no `cQuote` outbound movement during `onConfidentialTransferReceived`" as an unbreakable invariant, and only verified OZ `ERC7984` implementations (`allowedQuoteAdapters`) may be used.

---

### [L-1] Storage Layout Packing Opportunity (`-4,200` to `-24,200 gas` on Hot Path)

- **Severity:** Low / Gas
- **Location:** [ConfidentialCrowdLauncher.sol#L54-L70](file:///Users/quannguyen/Documents/coding-stuff/ciperraise/contracts/src/ConfidentialCrowdLauncher.sol#L54-L70)
- **Description:**
  `onConfidentialTransferReceived` currently reads 5 separate storage slots (`cQuote`, `state`, `saleDeadline`, `auditor`, `contributorCount`). Packing `cQuote` (20B) + `state` (1B) + `saleDeadline` (8B) into 1 slot and `auditor` (20B) + `contributorCount` (8B) into 1 slot (plus packing `minRaise`/`hardCap`/`walletCap`/`closedAt` into 1 slot) eliminates 3 cold `SLOAD`s and 1 cold `SSTORE` (apply on fresh deployment only, never via Beacon upgrade of live proxies).

### [L-2] Monolithic `InvalidConfig()` Error & Missing Constructor/View NatSpec

- **Severity:** Low / QA
- **Locations:** [ConfidentialCrowdLauncher.sol#L91](file:///Users/quannguyen/Documents/coding-stuff/ciperraise/contracts/src/ConfidentialCrowdLauncher.sol#L91), `ConfidentialCrowdLauncherFactory.sol`, `Erc20QuoteAdapter.sol`, `NativeQuoteAdapter.sol`
- **Description:**
  `InvalidConfig()` is reused for 7 distinct failures. Split into `ZeroSalt()`, `InvalidCaps()`, `InvalidDuration(uint32)`, `InvalidMetadata()`, and `InvalidFee(uint256 sent, uint256 expected)`, and add full `@param`/`@return` NatSpec tags on constructors and public views.

### [L-3] Forge Lint Notes on Private Immutable Naming

- **Severity:** Low / Style
- **Locations:** [Erc20QuoteAdapter.sol#L10-L11](file:///Users/quannguyen/Documents/coding-stuff/ciperraise/contracts/src/quote/Erc20QuoteAdapter.sol#L10-L11), [NativeQuoteAdapter.sol#L10-L11](file:///Users/quannguyen/Documents/coding-stuff/ciperraise/contracts/src/quote/NativeQuoteAdapter.sol#L10-L11)
- **Description:** Rename private immutables to `SCREAMING_SNAKE_CASE` (`_UNDERLYING`, `_C_QUOTE`, `_WBNB`, `_C_WBNB`).

### [L-4] Missing Fuzz, Invariant, and Multi-Wallet Refund Coverage

- **Severity:** Low / Verification Gap
- **Location:** `contracts/test/unit/`
- **Description:**
  Only deterministic unit tests existed (`15/15 PASS`), without Foundry `testFuzz_*` tests over `uint64` arithmetic boundaries or solvency invariants (`cQuote.balanceOf(launcher) == totalRaised == sum(contributions)`).

### [L-5] `Contributed` & `contributorCount` Increment on Silently Rejected Over-Cap Attempts

- **Severity:** Low / Informational (Intentional Privacy Trade-Off)
- **Location:** [ConfidentialCrowdLauncher.sol#L206-L212](file:///Users/quannguyen/Documents/coding-stuff/ciperraise/contracts/src/ConfidentialCrowdLauncher.sol#L206-L212)
- **Description:**
  Because `ok` is an encrypted `ebool`, branching on `ok` to increment `contributorCount` or emit `Contributed` would leak cap rejection in plaintext. Therefore `contributorCount` counts *unique callback callers*, not necessarily nonzero depositors. **Invariant:** `contributorCount` must NEVER be used for token/reward division, and `refund()` already safely guards `!FHE.isInitialized(contributions[msg.sender])`.

### [L-6] Direct `confidentialTransfer` Bypass & Standalone Beacon Proxy Note

- **Severity:** Informational
- **Description:**
  1. Sending `cQuote` via `confidentialTransfer(launcher, amt)` (without `AndCall`) does not invoke `onConfidentialTransferReceived`; those unsolicited tokens remain uncredited (recoverable only if a future Phase 3 sweep exists or ignored like raw ERC-20 donations). UI/SDK always uses `confidentialTransferAndCall`.
  2. Anyone can deploy a custom `ERC1967Proxy` pointing to `factory.beacon()` directly without calling `Portal.newLauncher`, because `Portal` is not forced inside `Launcher.initialize()`. However, Flap `Portal.getLauncher(proxy)` returns zero for any bypass proxy, so Flap rejects it and `Portal.lockSalt` protects legitimate salts.

---

## 5. Spec-to-Code Compliance Matrix (`spec-to-code-compliance`)

Comparing [phase-02-confidential-raise-contracts.md](../plans/261216-2127-confidential-flap-launcher/phase-02-confidential-raise-contracts.md) against current contracts:

| Spec Requirement | Code Location & Status | Confidence | Notes / Divergences |
|---|---|---:|---|
| Extends Flap `LauncherBase`; created via factory (`LauncherFactoryBase`, `"lf-v1"`) | `ConfidentialCrowdLauncher.sol#L41`, `ConfidentialCrowdLauncherFactory.sol#L14` — **Full Match** | 0.98 | `onlyHub` enforced on `newLauncher`; Guardian-only `upgradeVaultImplementation` |
| `initialize()` sets `FHE.setCoprocessor` and locks salt with `DIRECT_V2_POOL_TAX` | `ConfidentialCrowdLauncher.sol#L137,L164` — **Full Match** | 1.00 | Proven live on BSC Testnet Chain 97 |
| Single `confidentialTransferAndCall`; credits actual transferred amount; `onlyQuoteToken` | `ConfidentialCrowdLauncher.sol#L178-L186` — **Full Match** | 0.98 | Non-`cQuote` caller reverts `OnlyQuoteToken()` |
| Per-wallet limit & hard cap evaluated over ciphertexts; silent over-cap refund | `ConfidentialCrowdLauncher.sol#L188-L205` — **Code Weaker Than Spec (`[C-1]`)** | 0.95 | `FHE.add` before compare allows modular `2^64` wrap-around |
| Permissionless `close()` after deadline -> `makePubliclyDecryptable(totalRaised)` | `ConfidentialCrowdLauncher.sol#L216-L223` — **Code Weaker Than Spec (`[H-2]`)** | 0.95 | Missing KMS stall escape hatch (`abortStalledClose()`) |
| `finalize(total, proof)` via `FHE.checkSignatures` once -> `Refunding`/`Unwrapping` | `ConfidentialCrowdLauncher.sol#L226-L237` — **Full Match** | 1.00 | Proven live on BSC Testnet KMSVerifier |
| Pull `refund()` once per contributor | `ConfidentialCrowdLauncher.sol#L240-L257` — **Full Match** | 0.98 | Strict CEI + `nonReentrant` |
| `setAuditor()` before first contribution | `ConfidentialCrowdLauncher.sol#L168-L173` — **Code Weaker Than Spec (`[M-1]`)** | 0.95 | Front-run DoS possible via 0-value transfer; add `auditor` to `RaiseConfig` |
| No contributor amount in events/reverts/plain storage; no loops over contributors | All `contracts/src/` — **Full Match** | 0.99 | Verified via grep + negative privacy test |
| Live testnet: 3 wallets contribute + refund run (`scripts/e2e-testnet.ts`) | `spike/f2-zama-round-trip/run-live.ts` — **Partial Match (Pending)** | 0.95 | Single-wallet live `cUSD` happy path passed; dedicated multi-wallet + refund `scripts/e2e-testnet.ts` pending |

---

## 6. `fix-review` Remediation Verification Record

Applied in `v1.1.0` and verified via Foundry unit + regression + 256-run fuzz suites (`23/23 PASS`) and live BSC Testnet Chain 97 redeployment & full 9-step round-trip:

| Finding | Fix Summary & Target | Verification Evidence | Status |
|---|---|---|---|
| **[C-1]** | Headroom check `FHE.sub(eWalletCap, prev)` / `FHE.sub(eHardCap, totalRaised)` in `ConfidentialCrowdLauncher._applyEncryptedContribution` | `CapTest::test_uint64OverflowWrapAroundRejectedSilently` (boundary + direct `2^64` wrap PoC) & `FuzzAndInvariantTest::testFuzz_contributionsNeverExceedCapsOrOverflow` (256 runs PASS) | **Fixed** |
| **[H-1]** | Constructor `underlying()` & `rate() > 0` assertions in `Erc20QuoteAdapter` & `NativeQuoteAdapter`; Guardian `allowedQuoteAdapters` allowlist in `ConfidentialCrowdLauncherFactory` | `AccessTest::test_unapprovedQuoteAdapterRevertsAndGuardianCanAllow` PASS; non-Guardian update reverts `NotGuardian` | **Fixed** |
| **[H-2]** | `closedAt` timestamp + permissionless `abortStalledClose()` (`CLOSE_TIMEOUT = 7 days`) + `receive()` restricted to `underlyingToken()` | `CloseFinalizeTest::test_abortStalledCloseAfterTimeoutAllowsRefund` & `test_invalidDurationMetadataFeeAndDirectNativeRevert` PASS | **Fixed** |
| **[M-1]** | Added `address auditor` to `RaiseConfig` (11th field) initialized atomically in `initialize()` | `AccessTest::test_atomicAuditorInRaiseConfigPreventsFrontRun` PASS | **Fixed** |
| **[M-2]** | Enforced `MIN_SALE_DURATION = 60`, `MAX_SALE_DURATION = 30 days`, `MAX_NAME_LENGTH = 64`, `MAX_SYMBOL_LENGTH = 32` | `CloseFinalizeTest::test_invalidDurationMetadataFeeAndDirectNativeRevert` PASS | **Fixed** |
| **[M-3]** | Derived `proxySalt = keccak256(abi.encode(creator, c.salt))` in `ConfidentialCrowdLauncherFactory._newLauncher` | `AccessTest::test_creatorBoundProxySaltAvoidsCrossCreatorCollision` PASS | **Fixed** |
| **[M-4]** | Documented OZ `ERC7984._transferAndCall` callback invariance on `onConfidentialTransferReceived` | Code inspection + live `contributeOverCap8` silent refund PASS (`0x4f4e...52f3`) | **Acknowledged** |
| **[L-1..L-4]** | Packed hot storage slots (`cQuote`/`state`/`saleDeadline`, `auditor`/`contributorCount`, caps/`closedAt`), split custom errors, `SCREAMING_SNAKE_CASE` immutables, NatSpec tags, added `FuzzAndInvariant.t.sol` | `forge test --match-path "test/unit/*.t.sol"`: `23/23 PASS` (including `2x256` fuzz runs); live gas dropped on `contribute` (`1,305,324` -> `1,291,348`) and `close` (`112,134` -> `98,068`) | **Fixed** |
| **[L-5], [L-6]** | Documented `contributorCount` caller-count privacy trade-off + direct `confidentialTransfer` / `Portal.getLauncher` expectations | Verified safe guard in `refund()` (`NothingToRefund`) & NatSpec comments | **Acknowledged** |

### Live Hardened `v1.1.0` BSC Testnet Deployment & Round-Trip
- **Redeploy Block:** `148927153` (`0.0008989298 tBNB`)
  - `ConfidentialQuoteToken` (`cUSD`): `0x25AD4c29504B35cb8B9659340E3C2b8b254747E5` (`tx 0x2b9b422f5fbe2a5ac03176f0b0e44bc8654f3b15da83c1a42840db409f4330d4`)
  - `Erc20QuoteAdapter`: `0x77Ef000D7Ae8C033E4Ea6B042E9eea95f5963c9C` (`tx 0x4401f10684d7548e394fe9e9bb159c62d21fb8b811d7451d38d39663bd02da3a`)
  - `ConfidentialCrowdLauncherFactory`: `0x74431F926711a484CA4B2eC98c2a6966A779dE9c` (`tx 0x0cf6fc28ddf147cdae5010bbf2a14210cd2a734007517734d3838fd715f5efb6`)
  - `LauncherBeacon`: `0xF10754C71B8999185e1c160D602e30778Ad82249`
- **Live Launcher (`v1.1.0`):** `0xDC2a6ED492C3FC296d4357B134fB48bA6dA7c95a` (`saleDuration = 120s`, predicted `0x7777` token `0x58E9924970B2f70a6607304745D59D49aef67777`):
  - `newLauncher`: `0xb6a7bcdab530e3477e0a1d22d1e463ac0e9033d90dc0f2d328eec2bdc70292fb` (`790,625` gas)
  - `contributeValid6`: `0xd80ecd3fc7d10906ed431b1a5052ede3753032af85d9808377c14294799a7b7b` (`1,291,348` gas)
  - `contributeOverCap8` (silent encrypted refund, zero revert): `0x4f4e883c1944f639d3d2a2a007f859059ae35d6ea327da74478d8222136052f3` (`1,216,717` gas)
  - `close`: `0xeeeb9cb648160d5bf3426af77dd72333ec3980935c5944fd61b4c1fe9987db82` (`98,068` gas)
  - `decryptPublicValues([0x7e6c...0500])`: `5,926 ms` (attempt 1) -> `6000000`
  - `finalize`: `0xe8ff19d7e4328bf82a8786ec5a6db955955775254bdcbcd53d0445d310308692` (`403,801` gas, `state = 3 Unwrapping`, `revealedTotal = 6000000`)
  - Negative privacy check (`0xe155...0500`): **DENIED** (`Public decryption failed`)

