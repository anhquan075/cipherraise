# Hidden price limits (prototype)

- **Status:** the factory is live on BSC Testnet since 29 Dec 2026, and Create offers it as "Hidden limits". The first raise on it, [`0x8e029f64…3ad7`](https://testnet.bscscan.com/address/0x8e029f646f3d8a5fd405d48692bcdb156f8c3ad7), had one wallet, ours, and launched the same day. In [Run 27](../evidence/testnet-run-27-hidden-limits/), on 1 Jan 2027, five wallets of ours had different limits. Four bought at one price, and one was priced out and got all its money back.
- **What it adds:** each wallet sends an encrypted amount and an encrypted maximum price. Everyone who gets tokens pays one price. A wallet whose maximum is below that price gets all of its money back.
- **Code:** `ConfidentialPriceLauncher.sol`, its factory, and two libraries, `PriceLevels.sol` (the encrypted search for the price) and `PortalLaunch.sol` (the Flap launch call). `v3.3.0` and the raises that use it are unchanged.

## How the price is found

Flap's pool gets 500 million tokens and contributors get 500 million, so one token costs the money that enters the pool divided by 500 million. A price level is therefore a pool size. There are eight, in even steps from `minRaise` (level 0) to `hardCap` (level 7).

1. A wallet stores its maximum level with `setMaxPrice`, then contributes once.
2. The contract adds the amount to every level the wallet accepts, and counts the wallet there if it sent enough to count.
3. `close()` picks the highest level whose own demand fills its pool from at least `minContributors` counted wallets.
4. That level's pool amount goes to Flap. A wallet that accepted the level gets `amount × tokens / demand`, and `amount × (demand − pool) / demand` of its money back. Every other wallet gets its whole amount back with the same `claim`.

If no level fills, everyone takes a full refund.

## What becomes public

| Opened | When |
|---|---|
| The level that set the price, and the demand at that level | After `close()`, when a level filled |
| Two zeros | After `close()`, when none did |

Nothing else is made decryptable: not the total of all wallets, the demand or crowd at any other level, an amount, or a maximum. Only the wallet itself can read its maximum. The auditor, when a raise has one, reads amounts and not maximums.

Observers also learn, without decryption:

- which wallets set a maximum, contributed and claimed, and when;
- that no level above the opened one filled with enough wallets.

A claim runs the same encrypted operations and emits the same events for a wallet that won and one that lost. In Run 27 the five claims [used the same gas](../evidence/testnet-run-27-hidden-limits/gas-and-logs.txt) within 12 units.

## Measured cost

Measured on 28 Dec 2026 on a fork of BSC Testnet, for a raise with a minimum crowd and an auditor. Zama's own `HCULimit v0.5.0` there refuses a transaction above 20,000,000 HCU in total or 5,000,000 along its longest chain of operations, and both limits were on. Zama's local test contracts gave the same HCU for every step, and gas within 2%. Nothing was sent on chain, so these are not receipts.

| Transaction | HCU | Share of the limit | Longest chain | Share of the limit | Gas |
|---|---|---|---|---|---|
| Create | 64 | under 0.1% | 32 | under 0.1% | 1,244,882 |
| `setMaxPrice` | 0 | 0% | 0 | 0% | 388,541 |
| Contribute, highest | 4,899,384 | 24.5% | 750,000 | 15% | 2,488,750 |
| `close` | 2,625,256 | 13.1% | 581,000 | 11.6% | 1,197,770 |
| `finalize` | 586,064 | 2.9% | 369,032 | 7.4% | 705,550 |
| `launch` | 217,128 | 1.1% | 217,032 | 4.3% | 7,921,431 |
| `claim`, won or lost | 5,445,224 | 27.2% | 2,559,064 | 51.2% | 1,062,368 |
| Dividend claim, second | 3,362,160 | 16.8% | 2,559,064 | 51.2% | 1,113,540 |
| `abortLaunch` | 586,064 | 2.9% | 531,032 | 10.6% | 454,561 |
| `refund` | 586,032 | 2.9% | 369,000 | 7.4% | 487,731 |

Zama's kit gives no price for checking an encrypted input, so `setMaxPrice` reads zero.

| Contract | Bytes | Limit |
|---|---|---|
| `ConfidentialPriceLauncher` | 23,527 | 24,576 |
| `PriceLevels` | 3,251 | 24,576 |
| `PortalLaunch` | 3,018 | 24,576 |

## Limits of this version

- **One contribution per wallet, even a refused one.** An amount above the wallet limit, or above the wallet's balance, comes back or moves nothing, and still uses up the wallet's only try. The contract cannot tell the wallet so without revealing the outcome. An app has to check both first.
- **Losing wallets wait for the launch.** Their money comes back with `claim` after `launch()`, or with `refund` if the launch is aborted after 24 hours.
- **Without a minimum crowd, one winner's amount can be opened.** With `minContributors` at 0 a level may have a single winner, and its demand is that wallet's amount. The count is per level, so a minimum of three means three winners.
- **Two transactions to join.** Zama ties an encrypted input to the wallet that sends it, so the maximum goes to the launcher directly and the money goes through the token.
- **A deployment needs the two libraries first.** They are linked into the launcher.

## Deploy on BSC Testnet

`contracts/script/DeployPriceLimit.s.sol` deploys the factory, its launcher and the two libraries, and reuses the live quote tokens, adapters, share token deployer and tax vault factory. A rehearsal on a fork of BSC Testnet used 11,324,249 gas. The deploying wallet gets no rights over the contracts.

| Contract | Address |
|---|---|
| Factory | [`0xe17AD2E8ddEEd9945841984BA3FE0D34c060EEBa`](https://testnet.bscscan.com/address/0xe17AD2E8ddEEd9945841984BA3FE0D34c060EEBa) |
| Launcher | `0x8c58540379a8703de4b3CbB5dED7c2180965F4C2` |
| `PriceLevels` | `0x3994F8bBfCe8AbbBe766c508166fEB7f0f72Ee09` |
| `PortalLaunch` | `0xD81Eb48697D2a83Cc801A8f6F7C9Ce07D2310a66` |

Deployed at block 151262841 on 29 Dec 2026. All four contracts (`ConfidentialPriceLauncherFactory`, `ConfidentialPriceLauncher`, `PriceLevels`, and `PortalLaunch`) are verified on Sourcify as `match` (runtime match, checked 30 Dec 2026; metadata hashes match `contracts/deployments/bsc-testnet.json`).

```sh
forge script contracts/script/DeployPriceLimit.s.sol --root contracts --rpc-url https://bsc-testnet-rpc.publicnode.com --broadcast --slow
```

## Screens

The site shows this feature because `apps/web/src/data/price-limit.json` names a factory. `v3.3.0` stays the default for a new raise.

- **Create** adds a second way to price a raise, "Hidden limits", and lists the eight prices.
- **Contribute** is one form with one button. After the press the page runs every transaction the wallet still needs: test USD, approval, wrap, highest price, amount. Before sending the amount it checks the wallet limit and asks the wallet to read its own balance, because a refused amount uses the only try.
- **While a raise settles**, the page says that money from a price that was too low comes back with the claim after launch.
- **After launch**, it shows the final price, the demand at that price and what goes back. One claim covers every wallet.
- **"Finish it for me"** makes the page send the claim, the refund and the dividend when each is ready. It is on for a temporary wallet and for a wallet that contributed in the same tab. A wallet extension still asks to confirm each transaction.

`pnpm --filter @cipherraise/web test:price` builds a copy with a made-up factory address, answers every chain read from `e2e-price/chain.ts`, and saves pictures at desktop and phone widths.

The [keeper](keeper.md) closes, finalizes, unwraps and launches these raises as it does the others, and anyone can still press each step on the page. On 29 Dec 2026 its step code took one of them and one `v3.3.0` raise from the deadline to launch on a local copy of BSC Testnet with Zama's local test contracts. The same day the hosted keeper took [`0x8e029f64…3ad7`](https://testnet.bscscan.com/address/0x8e029f646f3d8a5fd405d48692bcdb156f8c3ad7) from the deadline to launch on BSC Testnet, 72 seconds after the sale.

## Runs with our own wallets

The unlinked page `/team` takes such a raise from creation to dividends without a script. The connected wallet confirms one payment for gas and Flap's fee. The page then makes its own wallets, draws their amounts and highest prices at random, contributes with each, waits for the hosted keeper, claims for each and sends the leftover test BNB back. One run has five wallets, one of them priced out. The other has three wallets that fill no price. The raise's name says the wallets are the team's.

## Checks

`test/unit/PriceLimit.t.sol` and `test/unit/PriceLimitCost.t.sol` run on a fork of BSC Testnet, against Flap's real Portal and Zama's deployed contracts. All 31 tests passed on 28 Dec 2026. `test/fuzz/PriceLimit.t.sol` repeats them without a network and compares random raises with a plain-number auction. `scripts/seeded-bugs.py` plants ten bugs in this code and requires the random raises to catch each one.
