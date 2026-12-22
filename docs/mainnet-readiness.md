# CipherRaise Mainnet Readiness

- **Date:** 2026-12-21
- **Verdict:** CipherRaise (`v3.2.0` Flap / `openfour-v1.4.0` fork, 13/13 Sourcify `match`) runs on BSC Testnet only. This page lists what blocks mainnet, what risk remains after those blockers clear, and what has to be true before anyone puts real money in.

## 1. What blocks mainnet

| Blocker | Why it blocks | Source |
|---|---|---|
| **Zama is not on BNB Chain mainnet.** | Every confidential amount in CipherRaise depends on the Zama Protocol's contracts and key service. They are live on BSC testnet since 15 Dec 2026, with mainnet "planned for Q1 2027". A plan is not a date; nothing can be deployed until Zama publishes mainnet addresses. | [Zama announcement, 15 Dec 2026](https://www.zama.org/post/zama-is-now-multichain-bringing-confidentiality-to-the-bnb-chain-ecosystem). The Block reports the target only as "2027". |
| **No independent audit.** | The contracts have had internal reviews only. The contracts hold pooled user funds between close and launch, so an outside audit is the minimum. | No external report. |
| **Flap must enable the launcher factory.** | A testnet launch is not mainnet authorization. On mainnet `Portal.newLauncher` reverts with `LauncherFactoryNotEnabled` until Flap enables the factory. The integration has not been reviewed by Flap. | [Flap interfaces](../contracts/src/flap/) and [launcher](../contracts/src/ConfidentialCrowdLauncher.sol). |
| **The full flow has not run against Zama on mainnet.** | The Flap launch path has seven tests on a BSC mainnet fork and nine on a testnet fork. Both use mock FHE. | [Fork tests](../contracts/test/fork/) |

## 2. Risk that remains after the blockers clear

| Risk | What happens | Status |
|---|---|---|
| **`Unwrapping` stall on third-party/legacy wrappers.** | On CipherRaise's own `v3.2.0`/`v1.4.0` `CancellableConfidentialQuoteToken` wrappers, `abortLaunch()` calls `cancelUnwrap()` after 24 h to restore burnt `cQuote` handles. Legacy `v3.0.0`/`v1.3.0` wrappers and immutable third-party ERC-7984 tokens (e.g., Zama `cUSDT`) still have no on-chain cancel. | Fixed for CipherRaise v2 wrappers (`CancellableUnwrap.t.sol`, `AbortLaunch.t.sol`); mainnet caveat remains. |
| **Flap's guardian can change the contracts.** | The guardian address controls beacon upgrades and the allowed quote adapters on both factories, so it can replace the implementation that existing launchers run. Contributors trust the guardian as well as the code. | Flap guardian `0x00004d58290854c5E9880F4b5B1993c6Ad8b0000`; upgrade functions are `onlyGuardian` in both factories. |
| **Zama's key service is a trust point.** | Close, `confirmCrowd`, and unwrap depend on Zama's threshold decryption. | Verify the operator set, availability and recovery procedures before mainnet deployment. |
| **Minimum crowd size is opt-in and not Sybil-proof.** | When `minContributors > 0`, `v3.2.0`/`v1.4.0` enforces a material threshold (`minCountedUnit = max(1, minRaise / (minContributors * 4))`) before revealing `totalRaised`. Setting `minContributors == 0` disables the check, and funded Sybils can still meet it. | Enforced in `v3.2.0`/`v1.4.0` (`MinCrowd.t.sol`); cost floor only. |
| **The wallet count can be inflated.** | `contributorCount` counts every wallet that sent, including refused and zero-value attempts, so anyone can raise it cheaply. It cannot prove a wide crowd. | `ConfidentialCrowdLauncher.sol`; handled in the app by calling it "wallets that tried". |
| **Little room to change the launcher.** | At HEAD (`optimizer_runs = 50`, with restored legacy `_packedFlags` compatibility), `ConfidentialCrowdLauncher` (`v3.2.0`) is **24,425 bytes** against the 24,576-byte EIP-170 limit, leaving **151 bytes** (`openfour-v1.4.0` is 21,846 B / 2,730 B headroom). Further Flap launcher features require refactoring or extracting logic. | `forge build --sizes` (21 Dec 2026); Sourcify `match` at staged `0x86D21a44…3c30` (HEAD) and active factory impl `0x0e565C16…4840` (`24,547 B`, `_packedFlags = true` on new raises). |
| **Test coverage has limits.** | Echidna did not cover the `finalize` path or the tax vault, ran against mocks, and no bug was seeded to prove the properties can fail. | [Properties](../contracts/test/echidna/) |

## 3. What stays public, whatever else changes

Zama hides amounts, not addresses. This does not change on mainnet and must not be described otherwise.

- Which wallets sent to a raise, through the `Contributed` event.
- The pool total once the raise closes, and the final launch amounts.
- The wrap step: turning the quote token into its confidential form is an ordinary token transfer, so the amount wrapped is on the token's `Transfer` event. A wallet that wraps exactly what it contributes lets an observer guess the amount. The raise page suggests the same wrap, the wallet cap, to every wallet. That is [advice, not a contract rule](limits.md#the-wrap-step-is-public). Verified in the wrapper source (`ERC7984ERC20Wrapper.wrap` calls `safeTransferFrom` for the plain amount), not on a live log: the public RPC keeps only about half a day of history.
- A named auditor can decrypt contributions. It has no direct grant on shares or dividends, but can [calculate them from public figures](limits.md#the-auditor-learns-more-than-contributions).
- The creator share, if the creator set one: its size, its schedule and the vesting wallet that holds it. It is a public transfer, not a confidential one.

## 4. Checklist before real money

Each item is something that can be checked, not a promise.

- [ ] Zama has published BNB Chain mainnet contract addresses and the SDK has a mainnet preset.
- [ ] The full flow, including Zama, runs on mainnet or a mainnet fork with Zama's real contracts, not mocks.
- [ ] An independent audit of `ConfidentialCrowdLauncher`, the factories, `CrowdTaxVault` and the quote adapters is complete, with every high and medium finding fixed or accepted in writing.
- [ ] Flap has enabled the launcher factory on mainnet (without it `Portal.newLauncher` reverts) and has reviewed the Portal calls.
- [ ] A decision is recorded on the `Unwrapping` stall: fixed in the contract, or accepted with the limit stated to users.
- [ ] A decision is recorded on the guardian's upgrade power: accepted, or constrained (for example a delay or a multisig), and stated to users.
- [ ] A decision is recorded on a minimum crowd size: enforced on chain, or accepted with the meter as the only warning.
- [ ] The keeper runs on hosted infrastructure with a dedicated funded wallet, key custody, alerting on `/healthz` and on low balance, and a tested restart. See [keeper.md](./keeper.md).
- [ ] The web app and docs have been reread for any claim of anonymity or of a minimum privacy level.

## 5. What this page is not

It is not an audit, a legal opinion, or a statement that any of these risks is acceptable. It does not cover regulatory questions about running a token launcher, which need a lawyer.
