# CipherRaise gas by wallet count

- **Updated:** 24 Dec 2026. Every gas figure here is `gasUsed` from a receipt on BSC Testnet. The earlier table that ran on mock contracts is gone, because it was wrong by up to three times in both directions.
- **What this answers:** does the cost of a raise grow with the number of wallets that join it?
- **Short answer:** no. On `v3.2.0`, contributions, settlement and claims cost the same with 50 wallets as with 5. The contract never loops over contributors, and `v3.3.0` keeps it that way. The one thing that grows with the crowd is the number of contribution transactions, and each of those is paid by the wallet that sends it.
- **What this does not answer:** how many contributions Zama's service and BSC can take in one block. That was not tested.

## New raises: Flap v3.3.0 and OpenFour v1.5.0

Recorded on 22 Dec 2026 with scripted wallets of ours. Transactions: [Run 16](../evidence/testnet-run-16-oversubscribed/transactions.md), [Run 17](../evidence/testnet-run-17-sealed-refund/transactions.md), [Run 18](../evidence/testnet-run-18-sealed-crowd-miss/transactions.md), [Run 19](../evidence/testnet-run-19-crowd/transactions.md), [Run 20](../evidence/testnet-run-20-openfour-oversubscribed/transactions.md), [Run 21](../evidence/testnet-run-21-openfour-refund/transactions.md), [Run 22](../evidence/testnet-run-22-openfour-modules/transactions.md).

**Flap v3.3.0**

| Step | Run 19 (5 wallets, launched) | Run 16 (3 wallets, above the cap) | Run 17 (3 wallets, too little money) | Run 18 (3 wallets, too few) |
|---|---|---|---|---|
| Create the raise | 961,500 | 963,106 | 940,552 | 962,524 |
| Contribute, highest | 1,313,364 | 1,313,376 | 1,198,604 | 1,313,376 |
| `close` | 224,138 | 224,138 | 186,763 | 224,138 |
| `finalize` | 855,277 | 855,342 | 406,392 | 406,380 |
| `finalizeUnwrap` | 399,062 | 399,050 | n/a | n/a |
| `launch` | 7,840,701 | 7,913,547 | n/a | n/a |
| `claimTo`, highest | 516,779 | 913,910 | n/a | n/a |
| `refund`, highest | n/a | n/a | 461,481 | 461,481 |

Dividends, from [Run 23](../evidence/testnet-run-23-dividends/transactions.md) with five wallets: moving the trading tax into the vault (`syncRevenue`) 644,326, a direct dividend `claim` 678,908, a claim sent by a relayer (`claimToWithSig`) 711,432.

Cancelling a stuck unwrap, recorded on 24 Dec 2026 on a test raise of ours: [`abortLaunch`](https://testnet.bscscan.com/tx/0x9911c1fd283c12a479a24245e6284b8caaab7731735bfde0b38a22b69fdb3bdc), which calls `cancelUnwrap`, 395,562, then [`refund`](https://testnet.bscscan.com/tx/0x02e396b95b5292337b3e6c38a041ba56fd899d9ed7f85defa6bd3878e53e34ed) 461,481.

**OpenFour v1.5.0, on our fork**

| Step | Run 22 (our modules) | Run 20 (above the cap) | Run 21 (refunded) |
|---|---|---|---|
| Create the raise | 787,519 | 787,447 | 787,447 |
| Contribute, highest | 1,322,792 | 1,322,792 | 1,322,792 |
| `close` | 217,043 | 217,043 | 217,043 |
| `finalize` | 848,180 | 848,281 | 399,364 |
| `finalizeUnwrap` | 399,230 | 399,266 | n/a |
| `launch` | 9,337,820 | 8,783,879 | n/a |
| `claimTo`, highest | 504,655 | 504,655 | n/a |
| `claimLeftoverTo`, highest | 478,709 | 478,709 | n/a |
| `refund`, highest | n/a | n/a | 483,759 |

Run 22's `launch` includes our two modules and the move to a PancakeSwap pool. The refused outside buy cost its sender 179,461 gas.

- `close` now does the comparison under encryption, so it costs more than before, and the separate `confirmCrowd` step is gone.
- A claim from an oversubscribed Flap raise moves two tokens, the shares and the returned money, so it costs more than a normal claim. On OpenFour the returned money comes with `claimLeftoverTo`, which exists on every raise.
- A contribution costs the same whether or not the raise is already over its hard cap.

## Earlier versions

### Flap v3.0.0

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

### Flap v3.2.0, with a minimum crowd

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

### OpenFour v1.4.0 with our modules

Recorded on 22 Dec 2026 on our fork, [Run 13](../evidence/testnet-run-13-openfour-modules/transactions.md): `create` 826,011, `confirmCrowd` 438,805, `finalize` 837,927, `launch` 9,386,969 (includes the move to a PancakeSwap pool), `claimTo` 504,677, `claimLeftoverTo` 478,709. The refused outside buy cost its sender 179,461.

On 20 Dec 2026, [raise A](https://testnet.bscscan.com/tx/0x43f911ec22f87c58a4d46d18e6b1044d6bb05919af8ba4048d0f675990f84b8d) used 384,503 gas for `abortLaunch` and 507,706 gas for the subsequent refund. These are receipt figures, not HCU measurements.

### Three-wallet run on v3.0.0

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
- **The largest single transaction is `launch`.** The keeper and the web app send it with a 12,000,000 gas limit. Anyone can send it, and the [keeper](./keeper.md) does so when nobody else has.
- **A contributor pays for their own contribution, and for their own claim unless they sign it for a named relayer to send, who then pays the gas and receives nothing from the contract.** Neither the creator nor the keeper pays per wallet.
- **A refused contribution costs about as much as an accepted one** (1,223,871 against 1,237,380 on `v3.0.0`). This is by design: the contract does not branch on whether a contribution was over the wallet limit, so the cost does not reveal the outcome.

## FHE cost by transaction (measured against `HCULimit v0.5.0`)

Measured on **30 Dec 2026** by `contracts/test/unit/AllSystemsCost.t.sol` on a fork of BSC Testnet with Zama's own `HCULimit v0.5.0` (`0x7bDfa66E82659de3e47C6bc69E97B82f7142441E`) enforcing **20,000,000 HCU per transaction** and **5,000,000 HCU along the longest dependency chain (`maxHandle`)**. Re-run with:

```sh
forge test --root contracts --match-path test/unit/AllSystemsCost.t.sol -vv
```

*(Note: Zama's kit does not price `fromExternal` input verification, ACL grants, `makePubliclyDecryptable`, or `checkSignatures`, so `setMaxPrice` reads 0 HCU. All other FHE ops match Zama's live `HCULimit v0.5.0` contract.)*

### Flap `v3.3.0` (`ConfidentialCrowdLauncher`)

| Step | Tx HCU | % of 20M | Max Depth HCU | % of 5M | Gas (`AllSystemsCost`) |
|---|---:|---:|---:|---:|---:|
| `create` (`newLauncher`) | 96 | <0.1% | 32 | <0.1% | 972,471 |
| `contribute` (first) | 2,176,160 | 10.9% | 780,000 | 15.6% | 1,234,734 |
| `contribute` (later) | 2,500,128 | 12.5% | 876,032 | 17.5% | 1,197,079 |
| `contribute` (over-cap refused) | 2,500,128 | 12.5% | 876,032 | 17.5% | 1,197,079 |
| `close` | 312,000 | 1.6% | 196,000 | 3.9% | 237,412 |
| `finalize` (launch) | 586,064 | 2.9% | 369,032 | 7.4% | 718,505 |
| `finalize` (refund) | 0 | 0% | 0 | 0% | 290,825 |
| `finalizeUnwrap` | 0 | 0% | 0 | 0% | 283,404 |
| `launch` | 217,128 | 1.1% | 217,032 | 4.3% | 7,909,231 |
| `claimTo` (normal) | 2,507,128 | 12.5% | 2,290,064 | 45.8% | 551,782 |
| `claimTo` (oversubscribed) | 5,014,224 | 25.1% | 2,290,064 | 45.8% | 976,732 |
| `refund` | 586,032 | 2.9% | 369,000 | 7.4% | 487,913 |
| `abortLaunch` | 586,064 | 2.9% | 531,032 | 10.6% | 437,007 |
| `abortStalledClose` | 0 | 0% | 0 | 0% | 39,623 |

*(Uniformity note: `contribute (later)` and `contribute (over-cap refused)` measured **identical** tx HCU, depth, and gas — `2,500,128` / `876,032` / `1,197,079`.)*

### `CrowdTaxVault`

| Step | Tx HCU | % of 20M | Max Depth HCU | % of 5M | Gas (`AllSystemsCost`) |
|---|---:|---:|---:|---:|---:|
| `syncRevenue` | 586,096 | 2.9% | 531,032 | 10.6% | 620,378 |
| `claim` (first) | 2,507,096 | 12.5% | 2,290,064 | 45.8% | 716,716 |
| `claim` (second) | 3,255,160 | 16.3% | 2,452,064 | 49.0% | 1,056,083 |
| `claimToWithSig` (relayed) | 3,093,160 | 15.5% | 2,290,064 | 45.8% | 1,083,549 |

### OpenFour `openfour-v1.5.0` (`OpenFourCrowdLauncher`)

| Step | Tx HCU | % of 20M | Max Depth HCU | % of 5M | Gas (`AllSystemsCost`) |
|---|---:|---:|---:|---:|---:|
| `create` | 96 | <0.1% | 32 | <0.1% | 817,319 |
| `contribute` (first) | 2,176,160 | 10.9% | 780,000 | 15.6% | 1,215,515 |
| `contribute` (later) | 2,500,128 | 12.5% | 876,032 | 17.5% | 1,161,062 |
| `close` | 312,000 | 1.6% | 196,000 | 3.9% | 230,317 |
| `finalize` | 586,064 | 2.9% | 369,032 | 7.4% | 711,420 |
| `finalizeUnwrap` | 0 | 0% | 0 | 0% | 283,392 |
| `launch` | 803,192 | 4.0% | 531,032 | 10.6% | 8,983,198 |
| `claimTo` | 2,507,128 | 12.5% | 2,290,064 | 45.8% | 539,658 |
| `claimLeftoverTo` | 2,507,096 | 12.5% | 2,290,064 | 45.8% | 511,824 |
| `abortLaunch` | 586,064 | 2.9% | 531,032 | 10.6% | 429,887 |
| `refund` | 586,064 | 2.9% | 369,000 | 7.4% | 511,914 |

### Hidden price limits `price-v0.1.0` (`ConfidentialPriceLauncher`)

| Step | Tx HCU | % of 20M | Max Depth HCU | % of 5M | Gas (`AllSystemsCost`) |
|---|---:|---:|---:|---:|---:|
| `create` | 64 | <0.1% | 32 | <0.1% | 1,244,882 |
| `setMaxPrice` | 0 | 0% | 0 | 0% | 388,553 |
| `contribute` (first) | 4,899,384 | 24.5% | 750,000 | 15.0% | 2,488,750 |
| `contribute` (later) | 4,899,352 | 24.5% | 750,000 | 15.0% | 2,475,958 |
| `close` | 2,625,256 | 13.1% | 581,000 | 11.6% | 1,197,770 |
| `finalize` | 586,064 | 2.9% | 369,032 | 7.4% | 705,562 |
| `finalizeUnwrap` | 0 | 0% | 0 | 0% | 283,404 |
| `launch` | 217,128 | 1.1% | 217,032 | 4.3% | 7,933,586 |
| `claim` (winner) | 5,445,224 | 27.2% | 2,559,064 | 51.2% | 1,062,368 |
| `claim` (loser) | 5,445,224 | 27.2% | 2,559,064 | 51.2% | 1,062,368 |
| Dividend `claim` (second) | 3,362,160 | 16.8% | 2,559,064 | 51.2% | 1,113,540 |
| `abortLaunch` | 586,064 | 2.9% | 531,032 | 10.6% | 437,461 |
| `refund` | 586,032 | 2.9% | 369,000 | 7.4% | 487,731 |

*(Uniformity assertion: `PriceLimitUniformityCostTest` explicitly asserts `winnerHcu.transaction == loserHcu.transaction`, `winnerHcu.maxHandle == loserHcu.maxHandle`, and matching log count, emitter, topic count, `topics[0]`, and `data.length` for winning vs losing `claim()` calls.)*

### OpenFour hidden price limits `openfour-price-v0.1.0` (`OpenFourPriceLauncher`)

| Step | Tx HCU | % of 20M | Max Depth HCU | % of 5M | Gas (`AllSystemsCost`) |
|---|---:|---:|---:|---:|---:|
| `create` | 64 | <0.1% | 32 | <0.1% | 1,113,373 |
| `setMaxPrice` | 0 | 0% | 0 | 0% | 381,504 |
| `contribute` (first) | 4,899,384 | 24.5% | 750,000 | 15.0% | 2,481,657 |
| `contribute` (later) | 4,899,352 | 24.5% | 750,000 | 15.0% | 2,468,865 |
| `close` | 2,625,256 | 13.1% | 581,000 | 11.6% | 1,190,699 |
| `finalize` | 586,064 | 2.9% | 369,032 | 7.4% | 698,517 |
| `finalizeUnwrap` | 0 | 0% | 0 | 0% | 283,404 |
| `launch` | 803,192 | 4.0% | 531,032 | 10.6% | 8,984,554 |
| `claim` (winner) | 5,445,224 | 27.2% | 2,559,064 | 51.2% | 1,054,083 |
| `claim` (loser) | 5,445,224 | 27.2% | 2,559,064 | 51.2% | 1,054,083 |
| `abortLaunch` | 586,064 | 2.9% | 531,032 | 10.6% | 430,393 |
| `refund` | 586,032 | 2.9% | 369,000 | 7.4% | 480,663 |

*(Uniformity assertion: `OpenFourPriceCostTest` explicitly asserts `winnerHcu.transaction == loserHcu.transaction`, `winnerHcu.maxHandle == loserHcu.maxHandle`, and matching log count, emitter, topic count, `topics[0]`, and `data.length` for winning vs losing `claim()` calls.)*

Every single measured transaction across all five systems clears Zama's `HCULimit v0.5.0` caps with wide headroom (peak total HCU: **5,445,224** = **27.2%** of 20M; peak depth: **2,559,064** = **51.2%** of 5M).
