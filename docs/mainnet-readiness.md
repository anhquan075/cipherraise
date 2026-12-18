# CipherRaise Mainnet Readiness

- **Date:** 2026-12-18
- **Verdict:** Not ready for BNB Chain mainnet, and not close to being so by the 15 January 2027 hackathon deadline. CipherRaise runs on BSC Testnet only. This page lists what blocks mainnet, what risk remains after those blockers clear, and what has to be true before anyone puts real money in.

## 1. What blocks mainnet

| Blocker | Why it blocks | Source |
|---|---|---|
| **Zama is not on BNB Chain mainnet.** | Every confidential amount in CipherRaise depends on the Zama Protocol's contracts and key service. They are live on BSC testnet since 15 Dec 2026, with mainnet "planned for Q1 2027". A plan is not a date; nothing can be deployed until Zama publishes mainnet addresses. | [Zama announcement, 15 Dec 2026](https://www.zama.org/post/zama-is-now-multichain-bringing-confidentiality-to-the-bnb-chain-ecosystem). The Block reports the target only as "2027". |
| **No independent audit.** | The contracts have had three internal reviews ([phase 2](./audit-phase2.md), [phase 3](./audit-phase3.md), [static analysis and fuzzing](./audit-phase4.md)). None is independent. The contracts hold pooled user funds between close and launch, so an outside audit is the minimum. | Those three documents. |
| **Flap must enable the launcher factory.** | On BSC testnet `Portal.newLauncher` does not require this; on mainnet it does, and reverts with `LauncherFactoryNotEnabled` until Flap enables the factory. Flap has not been asked for mainnet, and the vendored Flap code under `contracts/src/flap/` (commit `29334f689774f6b3a39720b3fc802ab0d6a61718`) and the launcher's Portal calls (`lockSalt`, `launchTaxTokenV2`) have had no review by Flap. | Plan phase 1, `phase-01-start.md` lines 25-27 (checked 16 Dec); `AGENTS.md`. |
| **The full flow has not run against Zama on mainnet.** | The Flap launch path is fork-tested on both chains: 5 tests pass on a BSC mainnet fork and 5 on testnet. Those tests do not run Zama on mainnet, because its mainnet contracts do not exist yet. | [audit-phase3.md](./audit-phase3.md) section 4. |

## 2. Risk that remains after the blockers clear

| Risk | What happens | Status |
|---|---|---|
| **`Unwrapping` stall has no on-chain exit.** | After `finalize`, if Zama's service never completes the unwrap of the pooled quote, both `launch()` and `abortLaunch()` revert and the funds sit in the launcher. | Disclosed in [audit-phase3.md](./audit-phase3.md) section 5. Not fixed. Fixing it means changing the contract. |
| **Flap's guardian can change the contracts.** | The guardian address controls beacon upgrades and the allowed quote adapters on both factories, so it can replace the implementation that existing launchers run. Contributors trust the guardian as well as the code. | [audit-phase3.md](./audit-phase3.md) section 5 (guardian `0x00004d58290854c5E9880F4b5B1993c6Ad8b0000`); upgrade functions are `onlyGuardian` in both factories. |
| **Zama's key service is a trust point.** | Close and unwrap depend on Zama's threshold decryption. An independent profile reports 13 key operators, a pause of about 84 minutes on 6 Jan 2026, and a Circle freeze that locked a confidential USDC pool in May 2026. | One secondary source, read during research ([report](../plans/reports/261218-0007-researcher-prior-art-and-pros-cons.md)). Not re-verified for this page; treat as a lead to check, not a finding. |
| **The crowd size is not enforced.** | The contract does not require a minimum number of contributors, so a raise with one or two wallets reveals their amounts when the total is published. The app shows a meter that says so; it does not prevent it. | A minimum would need an encrypted non-zero count, a redeploy, and a change to `finalize`. Deliberately not built; see phase 8, item 6. |
| **The wallet count can be inflated.** | `contributorCount` counts every wallet that sent, including refused and zero-value attempts, so anyone can raise it cheaply. It cannot prove a wide crowd. | `ConfidentialCrowdLauncher.sol` lines 313-318; handled in the app by calling it "wallets that tried". |
| **Little room to fix the launcher.** | The launcher is 22,905 bytes against the 24,576-byte limit, 1,671 bytes of headroom. A fix that adds logic may not fit without moving code out. | `forge build --sizes`; [audit-phase3.md](./audit-phase3.md) section 1. |
| **Test coverage has limits.** | Echidna did not cover the `finalize` path or the tax vault, ran against mocks, and no bug was seeded to prove the properties can fail. | [audit-phase4.md](./audit-phase4.md) section 3. |

## 3. What stays public, whatever else changes

Zama hides amounts, not addresses. This does not change on mainnet and must not be described otherwise.

- Which wallets sent to a raise, through the `Contributed` event.
- The pool total once the raise closes, and the final launch amounts.
- The wrap step: turning the quote token into its confidential form is an ordinary token transfer, so the amount wrapped is on the token's `Transfer` event. A wallet that wraps exactly what it contributes lets an observer guess the amount. Verified in the wrapper source (`ERC7984ERC20Wrapper.wrap` calls `safeTransferFrom` for the plain amount), not on a live log: the public RPC keeps only about half a day of history.
- Everything an auditor can read, if the creator named one when creating the raise: the credited amount of each wallet. An auditor cannot read shares or dividends.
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
