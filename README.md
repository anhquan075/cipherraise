# CipherRaise

[Open CipherRaise](https://cipherraise.vercel.app) · [Try the no-wallet simulation](https://cipherraise.vercel.app/sandbox) · [Testnet evidence](evidence/)

The [verified Vercel build](docs/submission/hosted-run.md#before-signing) uses Flap v3.0.0 and our OpenFour v1.1.0 fork on BSC Testnet. It has not been tested with a real wallet extension. [Run 7](evidence/testnet-run-7-openfour/README.md) is scripted evidence, not a hosted wallet run.

A confidential crowd-raise launcher for [Flap](https://docs.flap.sh) Pool Launch on BNB Chain, built with Zama FHE. Each contribution amount is encrypted on chain and the contract never reveals it. It adds the encrypted amounts, reveals only the total, launches the token through Flap's live Portal with that total as pool liquidity, and pays each contributor their share as an encrypted balance. Contributors also receive their part of the trading tax as an encrypted dividend.

CipherRaise runs on **BSC testnet only**. It has not been audited by a third party. See [what blocks mainnet](docs/mainnet-readiness.md).

## Verify a launch without a wallet

In a local build, open `/proof` and choose **Check Run 4 on chain**. Compare the relayer's access with the holder's using **Check decryption permissions**. Switch to **Four.meme fork** to check the sell-out and the two claims per wallet. Expand **What if launch fails?** under Flap to check refunds.

| Local route | Public check | Private outcome |
|---|---|---|
| `/proof?step=dividends` | [Flap Run 4](evidence/testnet-run-4-full-flow/): launch, shares, vault sync, direct and relayed dividend events | Dividend amounts not verified |
| `/proof?run=7&step=returns` | [OpenFour Run 7](evidence/testnet-run-7-openfour/): sale amount, unused quote, shares and returns on our fork | Three scripted wallets checked both balances locally. Pool migration unverified. |
| `/proof` | [Run 2](evidence/testnet-run-2-refund/): three refund events and encrypted transfers | Three scripted wallets checked restored balances |

Or run `pnpm exec tsx apps/web/scripts/check-recorded-runs.ts` after installing dependencies. The checker trusts a BSC Testnet RPC (`BSC_TESTNET_RPC_URL` optional) and checks **events, not decrypted amounts**. It samples three wallets and public decryption on one record each for Runs 4 and 7, then [checks named auditor access](docs/submission/hosted-run.md#named-auditor-sample) on two contributions in the keeper run. It cannot rule out access by other accounts. [Holder checks](docs/submission/hosted-run.md) require the contributor's wallet.

## Check the five demo presets

`/sandbox` simulates a raise. Its Create links open fresh BSC Testnet forms, not copies of recorded transactions.

| Create route | Presets | What token launch needs |
|---|---|---|
| `/create` | Flap cUSD or cWBNB | A fresh 7777 token address, the Portal salt fee at creation and enough quote to clear Flap's floor at launch |
| `/create?target=fourmeme` | Micro, Standard or Large in cWBNB | Our OpenFour fork's Core signer must approve the launch arguments after reveal. The signing script targets 98.9% of the total. The sale must sell out. |

After `pnpm install`, run from the repository root:

```sh
pnpm exec tsx apps/web/scripts/check-demo-targets.ts
forge test --root contracts --match-test 'test_demo.*AtMinimum'
```

The first command simulates Create against the deployed factories at one BSC Testnet block. Add `--snapshot` to use the historical block shown at `/proof?view=presets` instead of the latest block. This requires an RPC with historical state (`BSC_TESTNET_RPC_URL`).

The second tests launch at each minimum on a local fork with fresh factories, mock FHE and a test signer. Neither sends transactions. These checks do not prove a hosted wallet run or Four.meme production access.

## What stays public

Zama hides amounts, not addresses. This is not wallet anonymity.

- Which wallets sent to a raise, and when. Who claims to whom, even when a claim is redirected with `claimTo` or relayed.
- The amount each wallet wraps into the confidential quote token. Wrap in a round amount, or more than you contribute.
- The total raised, the launch, and all trading after it.
- Any amount a holder unwraps from the confidential share token back to the plain token. Unwrapping a whole share reveals the share, and from it the contribution.
- With few contributors the total gives amounts away: whoever controls all the other wallets can work out the last one's amount.
- Zama's key holders, acting together, can decrypt. That is a trust assumption, not a mathematical guarantee.

The web app lists who can do what on the Visibility page (`/visible`) and separates proven claims from untested ones on the proof page (`/proof`).

The full list of limits, each with the code behind it, is in [docs/limits.md](docs/limits.md). The ones people most often miss: a failed raise still reveals its total (with one contributor, that is the wallet's amount); the hard cap lets a contributor probe the running total near the cap; converting a dividend or refund back to a plain token shows its size; a named auditor can calculate every wallet's share and dividend; and the hosted app keeps decryption keys in the browser. The two test runs of 18 Dec used public demonstration amounts.

## Current deployment (v3.0.0)

Deployed on BSC Testnet on 18 Dec 2026. The confidential cUSD and cWBNB tokens and their quote adapters are the ones already live from the first deployment; only the launcher side is new. On 20 Dec, Sourcify matched the runtime code for nine addresses below. It had no record for either beacon. A match for the implementation does not verify the beacon.

| | Address |
|---|---|
| Launcher factory | `0x0E1265A330C048B074a93E33Ee24273F33f01342` |
| Launcher beacon (no record) | [`0xC45750eec31a07E1A060683F7605FB2bba082861`](https://testnet.bscscan.com/address/0xC45750eec31a07E1A060683F7605FB2bba082861) |
| Vault factory | `0x0F9BAD6BDE288D3a101a624c99031E860bb183f2` |
| Vault beacon (no record) | [`0xf9357be4A6507ccb7fb3E78832438f5546529D93`](https://testnet.bscscan.com/address/0xf9357be4A6507ccb7fb3E78832438f5546529D93) |
| Share token deployer | `0xDa2B359063429ec04A96F0FfB9585ff89d5Bf384` |
| Launcher implementation | `0x7B7cB65d224Bf345B9a0aa6c4aDA8264a8B4f829` |
| Vault implementation | `0xF32c88D5d7dFC40741c822a08Ee2E6Ae77D264e4` |
| Confidential cUSD (reused) | `0x50199c649fDAc8368A04761B9c9Ba6FA0569aC33` |
| Confidential cWBNB (reused) | `0x627285B92420760AeC996141FBf3a0Bf19E6673d` |
| ERC20 quote adapter (reused) | `0xA19dC75388615D48BD209E032D6Fa85F0F2e52E0` |
| Native quote adapter (reused) | `0x07E344feC1A87015C9531B8852743fBFB1575337` |

Flap's Portal lists the new factory as not enabled with a 1x multiplier, which is how the 18 Dec factory was listed when it launched live. Zama's own registry for BSC Testnet holds only a mock USDC pair, so there is no official wrapper to use for Flap's quote tokens or for WBNB; the cUSD and cWBNB above are this project's own.

## A verified run on testnet (launcher v3.0.0)

One raise on BSC testnet, on the v3.0.0 launcher, went from open to launched through the live Flap Portal at `0x000042108465206185A077Edc3F3fd2b49060000`, with two wallets contributing and claiming. The pool total revealed was 2,000 cUSD. No per-wallet amount was published, but with only two wallets each could work out the other's from the total.

| | Address |
|---|---|
| Launcher | `0xB0f59D04E32f921500407c7aFd3eA7f2c370ac63` |
| Launched token | `0xEf501ca224bd5415c2a4559E427B7a3855347777` |
| Pool | `0x52dd9b0c3A20bf9Df3B5d6b1a5551438cB17809f` |
| Tax vault | `0x3a1C559Bd017E3f3ABA1D6E177974952af1bCbDF` |
| Share token (cTOKEN) | `0x106fd9f0DEC5C74e7bCf61c9cecB9c6b9d86e2b5` |
| Creator vesting wallet | `0x03ABfB987dA683B1454F4550b479A9B30584A15D` |

The raise had a 10% creator share vesting over 30 days. After the run, the vesting wallet held 49,999,903.549 tokens and had released 96.45, together 50,000,000 of the 500,000,000 reserve. One claim was sent to another address and one went through a signature that names its relayer. Trading tax reached the vault and a contributor claimed a dividend. Public decryption was refused for a contribution, both share balances and a dividend.

A second raise missed its minimum and ended in a refund. An earlier run on the 18 Dec v2.0.0 launcher (launcher `0xA379fB1eD945acd2859D83678e77009dC05D7bFa`) is kept in the record under `previousDeployments.v2_0_0`. Every address and recorded gas figure is in [`apps/web/src/data/bsc-testnet.json`](apps/web/src/data/bsc-testnet.json). Gas by step and by wallet count, with what the mock does and does not show, is in [docs/gas-table.md](docs/gas-table.md). The launch's liquidity is burned by Flap: all LP supply of this pool sits at the dead address (read on 19 Dec 2026).

## Verified source

On 20 Dec 2026 [Sourcify](https://sourcify.dev) reported runtime bytecode matches for nine current Flap-path contracts and our OpenFour launcher factory and implementation. Links are under `cipherraise.verification` and `openfour.verification` in the [deployment record](apps/web/src/data/bsc-testnet.json). These are `match`, not `exact_match` (which also compares the metadata hash). No records were found for the two Flap beacons or our fork's Core, Registry and WBNB adapter. Nothing was submitted to BscScan.

At the contract freeze, run `pnpm exec tsx apps/web/scripts/check-source-coverage.ts` from the repository root. It compares both deployment records, follows each Flap factory through its beacon, checks the OpenFour factory's implementation and reads runtime code on chain 97 at one block. It checks Proof's links and labels against the current Sourcify API. A status change (including a new match) requires review. An unavailable service is not evidence of a missing record. This does not compare local builds to deployed code or verify BscScan sources.

## What the creator gets

**A raise with no creator share gives the creator nothing.** The 18 Dec launcher (`v2.0.0`) always worked this way: no tokens and no share of the tax (`commissionReceiver` is unset and `creatorBuyQuote` is 0 in `_buildParams`). The trading tax goes 80% to the contributors' vault and 20% is burned.

**The current launcher (`v3.0.0`) lets the creator set an optional public share.** At creation the creator may choose up to 20% of the tokens distributed at launch and a vesting period between 30 days and 4 years. The share is paid to an OpenZeppelin `VestingWallet` owned by the wallet that created the raise, so that is the wallet that must create it. It is public, not private: anyone can read its size and schedule. Its owner can hand the right to the vested tokens to another address but cannot speed the schedule up. Contributors share the rest of the supply, and the creator share earns no tax dividend. With both fields at 0 there is no creator share and no vesting wallet. A fork run against the real Portal checked the split, the schedule and that the creator's sells are taxed like anyone else's (`FlapLaunchForkBase.sol`). A creator who wants a private stake can still contribute to their own raise on the same terms as any wallet.

`v3.0.0` also changes relayed claims. A signed claim now names the one relayer allowed to submit it, and the contracts pay a relayer nothing, so the old tip is gone. The auditor is fixed when the raise is created.

## Run it

Needs Node 22.18 or later (the unit tests run TypeScript directly), pnpm and Foundry.

```bash
pnpm install
pnpm web:dev                                  # the web app
pnpm contracts:build                          # compile
pnpm contracts:test                           # unit and fuzz tests on the FHE mock
pnpm --filter @cipherraise/web test:unit      # web unit tests
pnpm --filter @cipherraise/web typecheck
```

End-to-end browser tests are in `apps/web/e2e`. The live testnet script is `scripts/e2e-testnet.ts`; it needs a funded testnet key, which must never be committed. The keeper that moves raises forward is described in [docs/keeper.md](docs/keeper.md).

## Layout

| Path | What it holds |
|---|---|
| `contracts/src/` | The launcher, its factory, the confidential quote token and adapters, the tax vault and its factory |
| `contracts/src/flap/` | Flap's base contracts, copied unchanged from `flap-sh/FlapPoolLaunchVaultExample` at commit `29334f689774f6b3a39720b3fc802ab0d6a61718`. Do not edit |
| `contracts/test/` | Unit and fuzz tests, a fork suite for BSC mainnet and testnet, Echidna properties, gas measurement |
| `apps/web/` | The web app: create a raise, contribute, claim, a 30-second sandbox, the Visibility page |
| `scripts/` | The keeper, the testnet run script, the vanity-salt miner, the gas table script |
| `docs/` | Audit notes, the keeper guide, the gas table, and the mainnet readiness page |

## Limits

- Testnet only. Zama's mainnet on BNB Chain is not live, and Flap must enable a launcher factory before it can launch on mainnet.
- Internal reviews and static analysis only. See [audit-phase2](docs/audit-phase2.md), [audit-phase3](docs/audit-phase3.md) and [audit-phase4](docs/audit-phase4.md).
- If Zama's service never completes the unwrap after close, launch and abort both revert and the funds wait in the launcher. There is no on-chain exit. This is disclosed in [audit-phase3](docs/audit-phase3.md).
- Flap's Guardian can upgrade the launcher and vault implementations, so contributors trust it as well as the code.

## Credits

Flap's Pool Launch base contracts (MIT), OpenZeppelin Contracts and Confidential Contracts, Zama's FHEVM Solidity library and SDK, and Solady. Licensed under the [MIT License](LICENSE).
