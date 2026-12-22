# CipherRaise gas by wallet count

- **Updated:** 22 Dec 2026 (tables below recorded on 20 Dec 2026 Flap `v3.0.0`; `v3.2.0` adds optional `minContributors` using constant-trace FHE ops on `nonzeroCount` plus `confirmCrowd()`, and at HEAD deploys at `24,425 / 24,576 B` with `optimizer_runs = 50` and restored `_packedFlags` compatibility — standalone factory impl `0x0e56…4840` is `24,547 B`; live `v3.2.0` figures are [below](#live-on-v320-with-a-minimum-crowd))
- **What this answers:** does the cost of a raise grow with the number of wallets that join it?
- **Short answer:** in the test below it does not. The rows for 10, 50 and 100 wallets agree to within 25 gas on every step, and the 1-wallet row differs only in `claim` (about 40,000 gas lower, cause not investigated). The contract never loops over contributors. The one thing that grows with the crowd is the number of contribution transactions, and each of those is paid by the wallet that sends it.
- **What this does not answer:** what 100 wallets cost on the live Zama service. The largest Flap run sampled here has three wallets. See [what the mock leaves out](#what-the-mock-leaves-out).

## The test run

The numbers come from `contracts/test/gas/GasByWalletCount.t.sol`, which runs a whole raise (contribute, close, finalize, unwrap, launch, claim) at 1, 10, 50 and 100 wallets and asserts that each raise reached `Launched`.

```bash
./scripts/gas-table.sh
```

The 20 Dec run used Forge 1.11.0 with `--isolate`, which makes every top-level call its own transaction. Without it all steps share one warm transaction, and storage the setup already touched looks cheaper than it would on chain.

Each figure is the `gasleft()` difference around one call. It is close to the transaction's gas, not exact.

### Foundry mock (not live)

FHE runs on the mock coprocessor in `contracts/test/mocks/FheMocks.sol`. The Portal is also a mock.

| Wallets | contribute (first) | contribute (last) | close | finalize | finalizeUnwrap | launch | claim | claimTo |
|---|---|---|---|---|---|---|---|---|
| 1 | 3,387,305 | 3,387,305 | 86,419 | 1,099,667 | 101,923 | 4,590,146 | 1,612,899 | n/a |
| 10 | 3,387,315 | 3,246,362 | 86,419 | 1,099,668 | 101,937 | 4,590,146 | 1,652,699 | 1,687,399 |
| 50 | 3,387,315 | 3,246,364 | 86,419 | 1,099,685 | 101,942 | 4,590,146 | 1,652,699 | 1,687,399 |
| 100 | 3,387,316 | 3,246,368 | 86,419 | 1,099,690 | 101,949 | 4,590,146 | 1,652,699 | 1,687,399 |

- `claimTo` is `n/a` at one wallet because a single wallet has no second claimant to redirect, so that path is not run.
- The first contribution costs about 141,000 gas more than later ones in the mock, and about 61,000 more in the live run below. Why was not investigated.
- `finalize` rises by 23 gas from 1 to 100 wallets and `finalizeUnwrap` by 26. The revealed total differs between rows (10 to 1,000 in 6-decimal units), and the cause was not investigated.
- `claim` is about 40,000 gas lower at one wallet than at 10 or more. Cause not investigated.

### Live on BSC testnet

Recorded by `scripts/e2e-testnet.ts` against the live Portal and the live Zama service. Source: `cipherraise.livePhase3E2E.gasUsed` in [`apps/web/src/data/bsc-testnet.json`](../apps/web/src/data/bsc-testnet.json). The transactions are in the same file under `txHashes` and on the proof page (`/proof` in the app).

Recorded on 19 Dec 2026 on the `v3.0.0` launcher. The relayer-bound `claimToWithSig` cost 560,889 gas here, against 979,758 for the relayed claim on the 18 Dec `v2.0.0` launcher; the cause of the difference was not investigated. Run 1 had two contributing wallets and launched. Run 2 had one contributing wallet, missed its minimum and refunded.

| Step | Gas |
|---|---|
| Create the raise (`newLauncher`), run 1, with a creator share | 972,819 |
| Contribute, first wallet | 1,298,249 |
| Contribute, second wallet | 1,237,380 |
| Contribute over the wallet cap (refused, nothing credited) | 1,223,871 |
| `close` | 98,275 |
| `finalize` (launch path) | 800,226 |
| `finalizeUnwrap` | 396,664 |
| `launch`, with a 10% creator share | 8,492,335 |
| Creator releases from the vesting wallet | 173,555 |
| `claimTo` | 528,914 |
| `claimToWithSig` (relayer-bound) | 560,889 |
| `syncRevenue` on the tax vault | 622,994 |
| Vault dividend `claimTo` | 738,528 |
| `finalize` (refund path), run 2 | 406,315 |
| `refund` | 507,706 |

#### Live on v3.2.0 with a minimum crowd

Recorded on 22 Dec 2026 by `scripts/evidence-run.ts`. Run 11 had five wallets against a minimum of three and launched. Run 12 had three wallets against a minimum of five and refunded. Run 14 had fifty wallets, all ours, against a minimum of thirty and launched. Transactions: [Run 11](../evidence/testnet-run-11-crowd/transactions.md), [Run 12](../evidence/testnet-run-12-crowd-miss/transactions.md), [Run 14](../evidence/testnet-run-14-large-crowd/transactions.md).

| Step | Run 11 (5 wallets) | Run 12 (missed) | Run 14 (50 wallets) |
|---|---|---|---|
| Create the raise (`newLauncher`) | 1,016,272 | 1,017,010 | 1,017,784 |
| Contribute, highest | 1,369,885 | 1,369,885 | 1,369,873 |
| `close` | 100,438 | 100,438 | 100,438 |
| `confirmCrowd` | 445,937 | 387,123 | 445,937 |
| `finalize` | 845,092 | n/a | 845,068 |
| `launch`, no creator share | 7,824,170 | n/a | 7,923,472 |
| `claimTo`, highest | 511,912 | n/a | 511,912 |
| `refund` | n/a | 461,082 | n/a |

The cost of a contribution, of settlement and of a claim did not grow with the number of wallets.

#### OpenFour v1.4.0 with our modules

Recorded on 22 Dec 2026 on our fork, [Run 13](../evidence/testnet-run-13-openfour-modules/transactions.md): `create` 826,011, `confirmCrowd` 438,805, `finalize` 837,927, `launch` 9,386,969 (includes the move to a PancakeSwap pool), `claimTo` 504,677, `claimLeftoverTo` 478,709. The refused outside buy cost its sender 179,461.

On 20 Dec 2026, [raise A](https://testnet.bscscan.com/tx/0x43f911ec22f87c58a4d46d18e6b1044d6bb05919af8ba4048d0f675990f84b8d) used 384,503 gas for `abortLaunch` and 507,706 gas for the subsequent refund. These are receipt figures, not HCU measurements.

### Three-wallet Flap run

The separate [scripted Run 1](../evidence/testnet-run-1/transactions.md) uses `ev1_*` in the deployment record, not `livePhase3E2E`. All 11 receipts below succeeded at blocks 149362956 through 149363696. Three distinct addresses sent contributions. Gas is `gasUsed` per transaction, not a measurement of private credits or proof that wallet count caused the difference between launches.

| Step | Gas |
|---|---|
| Create | 886,397 |
| Contributions in wallet order | 1,296,261 / 1,235,392 / 1,235,404 |
| Close | 98,275 |
| Finalize | 800,298 |
| Finalize unwrap | 396,712 |
| Launch | 7,822,595 |
| `claimTo`, each of three wallets | 528,914 |

## What the numbers show

- **No step depends on the crowd.** The contract keeps one encrypted total and one encrypted amount per wallet. It never walks a list of wallets, so there is no step whose cost multiplies by the wallet count.
- **The largest single transaction is `launch`.** It cost 8,492,335 gas live on the deployed `v3.0.0` launcher with a 10% creator share; the 18 Dec `v2.0.0` launcher, which had no creator share, used 7,867,633. A fork run of the `v3.0.0` source against the real Portal used 8,160,668 gas without a creator share and 8,752,673 with one, because a vesting wallet is deployed. The keeper and the web app now send `launch` with a 12,000,000 gas limit. Anyone can send it, and the [keeper](./keeper.md) does so when nobody else has.
- **A contributor pays for their own contribution, and for their own claim unless they sign it for a named relayer to send, who then pays the gas and receives nothing from the contract.** Neither the creator nor the keeper pays per wallet.
- **A refused contribution costs about as much as an accepted one** (1,223,871 against 1,237,380 live). This is by design: the contract does not branch on whether a contribution was over the cap, so the cost does not reveal the outcome.

## What the mock leaves out

The mock figures and the live figures differ, in both directions, so the mock is not an estimate of live cost.

| Step | Mock, 1 to 100 wallets | Live | Reading |
|---|---|---|---|
| contribute | 3.2 to 3.4 million | 1.2 to 1.3 million | the mock charges about 2.6 times more |
| `claimTo` | 1.69 million | 0.53 million | the mock uses about 3.2 times as much gas |
| `launch` | 4.59 million | 7.82 to 8.49 million | the mock charges less: `PortalMock` derives the pool address from a hash and never creates a pool or deploys the token (`test/mocks/PortalMock.sol:72,82`) |
| `finalizeUnwrap` | 102,000 | 397,000 | the mock charges less. It checks one signer's signature; the live check and the wrapper's live work were not compared |

Three things are not measured at all:

- **Live cost at more than three wallets.** The five-wallet Flap recording is pending.
- **The live coprocessor's own limits.** The Zama service limits how much encrypted work one transaction or block may carry. The mock does not model this. The count of each transaction type against Zama's published limits is in [the FHE cost count](#fhe-cost-by-transaction-a-count-not-a-measurement); it is a count from a price table, not a measurement.
- **Block space.** Whether many contributions in the same block would crowd each other out was not tested.

Closing these gaps needs live raises with more wallets. The proof page lists that as not yet shown.

## FHE cost by transaction (a count, not a measurement)

Counted by hand on 20 Dec 2026 from the source, not measured. Zama's coprocessor refuses a transaction whose encrypted work exceeds 20,000,000 HCU (homomorphic complexity units) in total or 5,000,000 HCU along its longest chain of dependent operations ([HCU limits](https://docs.zama.org/protocol/solidity-guides/development-guide/hcu)). The same two figures were read on 20 Dec from the BSC testnet `HCULimit` contract (`0x7bDfa66E82659de3e47C6bc69E97B82f7142441E`, `HCULimit v0.5.0`) with `getMaxHCUPerTx()` and `getMaxHCUDepthPerTx()`. Prices come from Zama's [costs per operation](https://docs.zama.org/protocol/solidity-guides/fhe-computation-costs/costs) table. A "token move" is one ERC-7984 transfer, mint or burn in OpenZeppelin's confidential contracts 0.5.3: on `euint64`, one `ge`, two `add` or `sub`, two `select` and one encrypted zero, which comes to 586,032 HCU.

| Transaction | Encrypted operations counted | HCU | Share of 20,000,000 | Longest chain (share of 5,000,000) | Run live |
|---|---|---|---|---|---|
| Create a raise | 3 encrypted constants | 96 | under 0.1% | 32 | yes |
| contribute (token transfer and our callback, one transaction) | 2 token moves; callback: 2 `le`, 1 `and`, 2 `select`, 1 `sub`, 1 `add` on the total, plus 1 `sub` and 1 `add` when the wallet has contributed before; refund amount `select`; final `sub` | 2,146,128 (first from a wallet), 2,470,096 (later) | 10.7%, 12.4% | about 805,000 (16%) | yes, including one refused over the wallet limit |
| `close` | none | 0 | 0% | 0 | yes |
| `finalize` | launch path: 1 token move (the unwrap burn); refund path: none | 586,032 or 0 | 2.9% or 0% | about 369,000 (7%) | yes, both paths |
| `finalizeUnwrap` | none | 0 | 0% | 0 | yes |
| `launch` | wrap into the new share token: 1 `select`, 1 `add`, 4 encrypted constants | 217,128 | 1.1% | about 217,000 (4%) | yes |
| `claim`, `claimTo`, `claimToWithSig` | 2 casts, `euint128` multiply by a plain number (696,000), `euint128` divide by a plain number (1,225,000); 1 token move | 2,507,128 | 12.5% | about 2,290,000 (46%) | `claimTo` and `claimToWithSig` yes; `claim` not in the records read (same internal code) |
| Vault `syncRevenue` | wrap: 1 token move and 1 encrypted constant; none when there is no new revenue | 586,064 or 0 | 2.9% | about 531,000 (11%) | yes |
| Vault dividend `claim`, `claimTo`, `claimToWithSig` | the sync above; the same 128-bit multiply and divide; `gt`, `sub` (from the second claim), 2 `select`, 1 encrypted zero; 1 token move | up to 3,517,224 | 17.6% | about 2,507,000 (50%) | `claimTo` and the relayed claim (no tip) yes |
| `refund` | 1 encrypted zero; 1 token move | 586,064 | 2.9% | about 369,000 (7%) | yes |
| `abortLaunch` | wrap: 1 token move and 1 encrypted constant | 586,064 | 2.9% | about 531,000 (11%) | yes, 20 Dec |
| `abortStalledClose` | none | 0 | 0% | 0 | no, possible from 26 Dec |

- Figures are the most expensive case: balances already set, and a wallet's second contribution or second dividend claim. Each value the library finds unset and replaces with an encrypted zero adds 32 HCU.
- Zama's table gives no price for checking an encrypted input (`fromExternal` in `contribute`), for access grants, for marking a value publicly decryptable or for checking a decryption signature. They are counted as zero.
- The chain length follows Zama's rule: each result costs its operation plus its costliest input. Values read from storage are taken to start at zero.
- The OpenFour launcher's `claimTo` and `claimLeftoverTo` do the same work as `claim` (2,507,128 HCU). Its `claimTo` has run live.
- Every live transaction in this document succeeded, so for those types the true cost was under both limits. For the types that have not run live, this count is the only figure.
- Read this way, no transaction comes near either limit. The dividend claim is the largest, and its chain length (half of 5,000,000) is closer to a limit than its total is.
