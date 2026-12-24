# CipherRaise Mainnet Readiness

- **Date:** 2026-12-22
- **Verdict:** CipherRaise (Flap `v3.3.0`, OpenFour fork `v1.5.0`) runs on BSC Testnet only. This page lists what blocks mainnet, what risk remains after those blockers clear, and what has to be true before anyone puts real money in.

## 1. What blocks mainnet

| Blocker | Why it blocks | Source |
|---|---|---|
| **Zama has not opened its BNB Chain mainnet service.** | Every confidential amount depends on Zama's contracts and key service. On 22 Dec 2026 the contracts were already deployed on BNB mainnet, not paused, and listed in Zama's official Foundry kit (`@fhevm/forge` 0.14.2). Zama has not announced that the network is open, and we have not decrypted anything there. | [Zama announcement, 15 Dec 2026](https://www.zama.org/post/zama-is-now-multichain-bringing-confidentiality-to-the-bnb-chain-ecosystem): testnet live, mainnet planned. The Block reports the target as [2027](https://www.theblock.co/news/ecosystems/2026-12-15-zama-expands-beyond-ethereum-with-confidential-tokens-bnb-chain-targets-2027-mainnet-launch-455300). |
| **No independent audit.** | The contracts have had our own reviews and AI-assisted reviews only. The contracts hold pooled user funds between close and launch, so an outside audit is the minimum. | No external report. |
| **Flap must enable the launcher factory.** | A testnet launch is not mainnet authorization. On mainnet `Portal.newLauncher` reverts with `LauncherFactoryNotEnabled` until Flap enables the factory. The integration has not been reviewed by Flap. | [Flap interfaces](../contracts/src/flap/) and [launcher](../contracts/src/ConfidentialCrowdLauncher.sol). |
| **The full flow has not run on mainnet.** | On a fork of BNB mainnet, whole raises pass against the real Portal and Zama's real mainnet contracts. A fork cannot reach Zama's off-chain services, so the encrypted work and the decryption signatures are simulated by Zama's local kit. | [Fork tests](../contracts/test/fork/) |

## 2. Risk that remains after the blockers clear

| Risk | What happens | Status |
|---|---|---|
| **`Unwrapping` stall on third-party/legacy wrappers.** | On CipherRaise's own `CancellableConfidentialQuoteToken` wrappers, `abortLaunch()` calls `cancelUnwrap()` after 24 h to restore burnt `cQuote` handles. Legacy `v3.0.0`/`v1.3.0` wrappers and immutable third-party ERC-7984 tokens (e.g., Zama `cUSDT`) still have no on-chain cancel. | Fixed for CipherRaise v2 wrappers (`CancellableUnwrap.t.sol`, `AbortLaunch.t.sol`), and [run live](https://testnet.bscscan.com/tx/0x9911c1fd283c12a479a24245e6284b8caaab7731735bfde0b38a22b69fdb3bdc) on BSC Testnet on 24 Dec 2026; mainnet caveat remains. |
| **Flap's guardian can change the contracts.** | The guardian address controls beacon upgrades and the allowed quote adapters on both factories, so it can replace the implementation that existing launchers run. Contributors trust the guardian as well as the code. | Flap guardian `0x00004d58290854c5E9880F4b5B1993c6Ad8b0000`; upgrade functions are `onlyGuardian` in both factories. |
| **Zama's key service is a trust point.** | Close and unwrap depend on Zama's threshold decryption. | Verify the operator set, availability and recovery procedures before mainnet deployment. |
| **The minimum crowd is not Sybil-proof.** | The Create page asks for three wallets by default. One party with enough funds can still use several wallets, and a creator can set the minimum to zero. | Checked under encryption at the close (`MinCrowd.t.sol`, `SealedClose.t.sol`). |
| **A plain transfer to the raise address is lost.** | The wrapped token's plain transfer does not notify the raise, so it is not credited and cannot be returned. | The app warns next to the form. See [limits](limits.md#a-plain-transfer-to-the-raise-address-is-lost). |
| **The wallet count can be inflated.** | `contributorCount` counts every wallet that sent, including refused and zero-value attempts, so anyone can raise it cheaply. It cannot prove a wide crowd. | `ConfidentialCrowdLauncher.sol`; handled in the app by calling it "wallets that tried". |
| **Little room to change the launcher.** | `ConfidentialCrowdLauncher` `v3.3.0` is 24,213 bytes against the 24,576-byte limit, so 363 are left. A further feature needs code moved out first. | `forge build --sizes`, 22 Dec 2026. |
| **Tests are not an audit.** | Random whole raises on both launchers check that every unit is accounted for, and 12 bugs planted on purpose were all caught. That shows the tests can fail. It does not show that no bug is left. | [Random tests](../contracts/test/fuzz/), [`scripts/seeded-bugs.py`](../scripts/seeded-bugs.py) |

## 3. What stays public, whatever else changes

Zama hides amounts, not addresses. This does not change on mainnet and must not be described otherwise.

- Which wallets sent to a raise, through the `Contributed` event.
- The pool total of a raise that met its minimums, and the final launch amounts. A failed raise keeps its total sealed.
- The wrap step: turning the quote token into its confidential form is an ordinary token transfer, so the amount wrapped is on the token's `Transfer` event. A wallet that wraps exactly what it contributes lets an observer guess the amount. The raise page suggests the same wrap, the wallet cap, to every wallet. That is [advice, not a contract rule](limits.md#the-wrap-step-is-public). Verified in the wrapper source (`ERC7984ERC20Wrapper.wrap` calls `safeTransferFrom` for the plain amount), not on a live log: the public RPC keeps only about half a day of history.
- A named auditor can decrypt contributions. It has no direct grant on shares or dividends, but can [calculate them from public figures](limits.md#the-auditor-learns-more-than-contributions).
- The creator share, if the creator set one: its size, its schedule and the vesting wallet that holds it. It is a public transfer, not a confidential one.

## 4. Checklist before real money

Each item is something that can be checked, not a promise.

- [ ] Zama has announced BNB Chain mainnet as open, and the SDK decrypts there. (The contract addresses are already in Zama's Foundry kit.)
- [x] Whole raises pass on a mainnet fork with Zama's real contracts.
- [ ] The full flow, including Zama's decryption service, runs on mainnet itself.
- [ ] An independent audit of `ConfidentialCrowdLauncher`, the factories, `CrowdTaxVault` and the quote adapters is complete, with every high and medium finding fixed or accepted in writing.
- [ ] Flap has enabled the launcher factory on mainnet (without it `Portal.newLauncher` reverts) and has reviewed the Portal calls.
- [x] An OpenFour raise launches on a mainnet fork with Four.meme's official Core, with our two modules listed by the test ([tests](../contracts/test/fork/OpenFourOfficialCore.fork.t.sol)).
- [ ] Four.meme has signed a launch and listed our two modules on its own Core. Only Four.meme can do either.
- [ ] The OpenFour raise settings use a mainnet supply. Four.meme's mainnet Bonding V1 sells at most 1 billion tokens, and our testnet template sells 8 billion.
- [x] The `Unwrapping` stall is fixed in the contract for CipherRaise's own wrappers.
- [ ] A decision is recorded on the guardian's upgrade power: accepted, or constrained (for example a delay or a multisig), and stated to users.
- [x] A minimum crowd is enforced on chain and is on by default in the app.
- [ ] The keeper runs on hosted infrastructure with a dedicated funded wallet, key custody, alerting on `/healthz` and on low balance, and a tested restart. See [keeper.md](./keeper.md).
- [ ] The web app and docs have been reread for any claim of anonymity or of a minimum privacy level.

## 5. What this page is not

It is not an audit, a legal opinion, or a statement that any of these risks is acceptable. It does not cover regulatory questions about running a token launcher, which need a lawyer.
