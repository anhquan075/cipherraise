<div align="center">
  <a href="https://cipherraise.vercel.app"><img src="apps/web/public/icon-192.png" width="88" height="88" alt="CipherRaise logo"></a>
  <h1>CipherRaise</h1>
  <p><strong>Pool funds for a token launch without publishing each wallet's contribution.</strong></p>
  <p>
    <a href="https://cipherraise.vercel.app/sandbox"><strong>Try the Sandbox</strong></a> &nbsp;·&nbsp;
    <a href="https://cipherraise.vercel.app/proof">Inspect receipts</a> &nbsp;·&nbsp;
    <a href="#for-judges">For judges</a> &nbsp;·&nbsp;
    <a href="#architecture">Architecture</a> &nbsp;·&nbsp;
    <a href="#run-locally">Quick start</a> &nbsp;·&nbsp;
    <a href="docs/limits.md">Privacy limits</a>
  </p>
  <p>BSC Testnet (97) &nbsp; / &nbsp; Zama FHE &nbsp; / &nbsp; Flap Portal &nbsp; / &nbsp; OpenFour fork</p>
</div>

## Two transfers succeeded. Did both count?

A public presale shows everyone how much a wallet put in. CipherRaise checks caps and adds contributions while the amounts are encrypted. A successful transfer can still credit **zero**. At close the contract reveals the pool total, even if the raise fails, unless the raise set a minimum crowd (`v3.2.0`) and fewer wallets than that took part.

1. Open the [Sandbox tour](https://cipherraise.vercel.app/sandbox?tour=1) without a wallet. Switch from **Public view** to **Holder view**. These are simulated balances.
2. Open [Proof](https://cipherraise.vercel.app/proof?run=10) to follow the five-wallet launch. View [CRFIVE on Flap](https://testnet.flap.sh/bnb-testnet/0xdf75fd4999bc35427ec2c78c5f263a5c05017777) or check the public receipts against BSC Testnet.
3. Join the [open raise](https://cipherraise.vercel.app/raise/0xC8AF39a3E0eC47Df2b19A7C5C287798e00Dc6351) with a testnet wallet, until 21 January 2027, 06:08 UTC. The page mints the test USD and can send a new wallet 0.002 test BNB for gas, once. The raise needs three wallets that each put in at least 167 test USD, and 2,000 in total. If fewer wallets count, the total stays sealed and everyone can claim a refund.
4. Read [what stays visible](https://cipherraise.vercel.app/visible). Addresses, timing, wraps, recipients and the final total are public. A small pool or a full unwrap can reveal an individual amount. A named auditor can decrypt contributions and infer payouts.

> **Testnet only.** No independent audit. Do not use real funds. On `v3.2.0` / `openfour-v1.4.0` raises using CipherRaise's `CancellableConfidentialQuoteToken` v2 wrappers, `abortLaunch()` can cancel a stalled unwrap after 24 h; legacy `v3.0.0`/`v1.3.0` and immutable third-party ERC-7984 wrappers still have no on-chain exit. See [architecture](docs/architecture.md), [threat model](docs/threat-model.md), and [mainnet blockers](docs/mainnet-readiness.md).

## For judges

**What is new:** a raise that launches a real token through Flap, or through our OpenFour fork, while each contribution stays encrypted. The creator can set a minimum number of wallets. If fewer take part, even the total stays sealed and everyone can claim a refund.

**Videos (mp4):** [the idea, 2:18](https://assets.hackquest.io/hackathons/projects/demoVideo/cf7J3amf8f8I4O7FGhxVE.mp4) · [product walkthrough, 2:37](https://assets.hackquest.io/hackathons/projects/pitchVideo/qvyGgmEIPs6CUH0pD7Gjj.mp4). Both were recorded on an earlier version. They say the total always becomes public and that dividend amounts are unchecked. Since then we added the minimum crowd ([Run 12](https://cipherraise.vercel.app/raise/0x4DcA5f7f5B01805444f72FFFA92E3AC916d1e201)), and five wallets checked their dividends ([Run 10](https://cipherraise.vercel.app/proof?run=10&step=dividends)).

CipherRaise is entered for the Flap and Four.meme tracks. Zama's rules are included because every private amount depends on its protocol. The Four.meme weights are provisional.

| Track | What it asks | Where to check |
| :--- | :--- | :--- |
| Flap | Pool Launch combined with privacy technology | [Launch](https://testnet.bscscan.com/tx/0x889e5a5911ef8fb29c6c85046129d3ed54a43f2ab76816220b577bee2502bbe9) from encrypted contributions · [launcher contract](contracts/src/ConfidentialCrowdLauncher.sol) |
| Flap | A working prototype | [Run 15](evidence/testnet-run-15-auditor/): create, contribute, launch and claim on the live site · [open raise](https://cipherraise.vercel.app/raise/0xC8AF39a3E0eC47Df2b19A7C5C287798e00Dc6351) to try yourself |
| Four.meme | Privacy and threat model, 30% | [Threat model](docs/threat-model.md), with misuse risks · [known limits](docs/limits.md) · [who can see what](#what-stays-encrypted-and-who-can-decrypt-it) |
| Four.meme | Ecosystem fit, 25% | [Our two OpenFour modules](evidence/testnet-run-13-openfour-modules/) running in a launch. This is on our fork, and the web app cannot use them yet |
| Four.meme | Innovation, 20% | [A missed minimum crowd](evidence/testnet-run-12-crowd-miss/): Zama refused to open the total, and all three wallets were refunded |
| Four.meme | Execution, tests and security reasoning, 15% | [CI runs](https://github.com/anhquan075/cipherraise/actions) · [how to run the tests](#tests) · [security properties](docs/architecture.md#key-contract--security-properties) |
| Four.meme | User experience, 10% | [Sandbox tour](https://cipherraise.vercel.app/sandbox?tour=1), no wallet needed |
| Zama | Is confidentiality essential? | With public amounts, anyone could copy or front-run large contributors, and a failed raise would expose its total. [Compare both views](https://cipherraise.vercel.app/sandbox?tour=1) |
| Zama | What stays encrypted, and who can decrypt it? | [Table below](#what-stays-encrypted-and-who-can-decrypt-it) · [named auditor test](https://cipherraise.vercel.app/proof?row=auditor-read) |
| Zama | Does it work end to end on BSC Testnet? | [Evidence](#evidence), including a [50-wallet run](evidence/testnet-run-14-large-crowd/) |
| Zama | Is it ready for mainnet? | Not yet. [What blocks it and what comes next](docs/mainnet-readiness.md) |

All recorded runs used our own scripted wallets. No outside contributor and no real wallet extension has been tested yet.

## Evidence

| Path | Inspect on BscScan | What was checked |
| :--- | :--- | :--- |
| [Flap · Run 10](apps/web/src/data/flap-run-10.json) | [Pool launch](https://testnet.bscscan.com/tx/0x2ed10ab69ecbe2b4d5130711271135ab1efd106339a154d98eea501600d6f7d1) · [Direct dividend](https://testnet.bscscan.com/tx/0x754eac1e8bf728620ae4d41bfd8523176ca7a296a3aa2457156fe8842508bf51) · [Relayed dividend](https://testnet.bscscan.com/tx/0x5f4effd748365aa31244185968dd221bc6ec0e80f0cb1c549b7759ad64d300ed) | One operator, five scripted wallets. All five privately checked shares and positive cUSD increases against the revenue index. Not an extension test. Public receipts cannot verify private amounts. |
| [OpenFour modules · Run 13](evidence/testnet-run-13-openfour-modules/) | [Launch and pool](https://testnet.bscscan.com/tx/0xeae75176c5fff6d619ca479c1d6ac03b1d62b9d7aa7d01faf0eda5184758f5e2) · [Refused outside buy](https://testnet.bscscan.com/tx/0xc9444d6611f633fcedf516a7a382262de7e156e7117d5c5f83025dbac72f8146) | `openfour-v1.4.0` on our fork. Three scripted wallets, minimum of three. Our trade and custom-data modules ran inside the fork's Core, and the token moved to a PancakeSwap pool. The [refused buy](evidence/testnet-run-13-openfour-modules/modules-checked.txt) used a second token with the same modules. |
| [50 test wallets · Run 14](evidence/testnet-run-14-large-crowd/transactions.md) | [Count confirmed](https://testnet.bscscan.com/tx/0x5cd957ef6ff223b2599408352af2dbae05dd75d9b1d9751022e5aa6841ca6a2f) · [Pool launch](https://testnet.bscscan.com/tx/0x5db2daa374f538717cf82d0b419890a4a240d622973ea2011641c092a1c2cb89) · [Last claim](https://testnet.bscscan.com/tx/0xaeb133fdda04b4d61e98d40430ac0ba726369fe74432b6e80ebecf92da4f3885) | Flap `v3.2.0`. Fifty scripted wallets from one operator, not fifty people, against a minimum of thirty. All fifty claimed shares. Contributions, settlement and claims cost [about the same gas as with five wallets](docs/gas-table.md). No trades or dividends in this run. |
| [Named auditor · Run 15](evidence/testnet-run-15-auditor/transactions.md) | [Create with auditor](https://testnet.bscscan.com/tx/0x1f3f67a8018b3519d5b9c820c5f5d23473cc8274b6f447d506bb5870998b5fd3) · [Pool launch](https://testnet.bscscan.com/tx/0x889e5a5911ef8fb29c6c85046129d3ed54a43f2ab76816220b577bee2502bbe9) · [Last claim](https://testnet.bscscan.com/tx/0x4860c7ff316fef4b39c7461e104b3e41eb2877920c79269d1b9374e2c3f73acb) | Flap `v3.2.0`, through the live site. Three new scripted wallets went from contribution to claim. On the [Auditor page](https://cipherraise.vercel.app/auditor) the named auditor decrypted all three contributions exactly, and a contributor who was not the auditor could not. Our test compared the amounts, because receipts cannot prove a private read. |
| [Minimum crowd missed · Run 12](evidence/testnet-run-12-crowd-miss/transactions.md) | [Count confirmed](https://testnet.bscscan.com/tx/0x69c71058b6d826e64e0a98fe822ef763f2e3008ccabde99bd3d1c513871dd431) · [First refund](https://testnet.bscscan.com/tx/0xd2cfaaf99cdc431d7d157ed5976c584731b927093d76fce96fb1e7f362e9cfe9) | Flap `v3.2.0`. Three scripted wallets against a minimum of five. All three checked [restored balances](evidence/testnet-run-12-crowd-miss/balances-restored.txt). The pool total was [never opened](evidence/testnet-run-12-crowd-miss/total-sealed.txt), and Zama refused to decrypt it. |
| [Minimum crowd met · Run 11](evidence/testnet-run-11-crowd/transactions.md) | [Count confirmed](https://testnet.bscscan.com/tx/0x1e488637ad1497c9b7239ef68077b50bcbc0fecd6fd2a5950340f4d1ed615948) · [Pool launch](https://testnet.bscscan.com/tx/0x42beba0f3f239cbcf76968c1032c36ef1672fc96a7a3595d9040e4aa2582ae98) | Flap `v3.2.0`. Five scripted wallets against a minimum of three. The count was confirmed before the total was opened. All five claimed shares. No trades or dividends in this run. |
| [Flap · Run 4](evidence/testnet-run-4-full-flow/) | [Pool launch](https://testnet.bscscan.com/tx/0x20760a5f993be1a9da013403081c839ecdd42c098effcac644a4b2f1ff46681f) · [Direct dividend](https://testnet.bscscan.com/tx/0x26dd8ce6dbb4e482ae3a10c0bb17087dc2fd8569a1384f9015412ab1b2edd107) · [Relayed dividend](https://testnet.bscscan.com/tx/0x76ce9c1fea123da29c9c8ab500475fb2502692fccfc9278e473d661272230f5e) | Browser test with injected wallets. Share ratios checked locally. Dividend events confirmed, amounts not verified. |
| [OpenFour v1.3 · Run 8](apps/web/src/data/openfour-run-8.json) | [Sell-out](https://testnet.bscscan.com/tx/0x4bee9cedc85480b51ea03b58d9d1c2cb176edc9cab4f2bd4bbfe71137ad06267) · [Launcher](https://testnet.bscscan.com/address/0x60743EA12Cf4DA12667d7CB40341d995aF069c7e) | Committed preset on our fork. Three scripted wallets checked shares and unused quote locally. Of 17 rewrapped units, 16 were distributed and one remained after rounding. Pool migration not verified. |
| [OpenFour v1.1 · Run 7](evidence/testnet-run-7-openfour/) | [Sell-out](https://testnet.bscscan.com/tx/0xc10fa11b0179f71107140c325631ee6d2ca7b035acf68f3a8d01e3bb14ae126e) · [Launcher](https://testnet.bscscan.com/address/0x5358B50B6cC1448A979932B2472091Bc3AF5f26C) | Three scripted wallets checked shares and returned quote locally. Pool migration not verified. |
| [Missed minimum · Run 2](evidence/testnet-run-2-refund/transactions.md) | [First refund](https://testnet.bscscan.com/tx/0x3372f6c96b06c240e063dccc90fd0787f596a1e2a6b534b8ecdb4ee7b8bc7c9a) | Three scripted wallets checked [restored balances](evidence/testnet-run-2-refund/balances-restored.txt). This was not a rejected launch. |

Anyone can check the public events. Only an authorized wallet can check a private balance. The recorded runs do not demonstrate a hosted wallet extension flow.

## Architecture

```mermaid
flowchart TD
    W["Wallet: public address"] -->|"Public wrap"| Q["Confidential quote: cUSD or cWBNB"]
    Q -->|"Encrypted transfer"| L["Raise contract: caps and encrypted sum"]
    L <-->|"Encrypted operations and total decryption"| Z["Zama protocol"]
    L -->|"Close and finalize"| T{"Public total meets minimum?"}
    T -->|"No"| R["Contributors claim refunds"]
    T -->|"Yes"| U["Unwrap pooled quote"]
    U -->|"Flap"| F["Portal: token and liquidity pool"]
    U -->|"Signed creation arguments"| O["OpenFour fork: buy sale allocation"]
    F --> S["Encrypted token shares"]
    O --> S
    F -->|"Trading tax"| V["CrowdTaxVault: encrypted dividends"]
    O -->|"Unused quote"| C["Encrypted cWBNB returns"]
```

**Flap v3.2.0** (factory [`0x4AEb721D…c285`](https://testnet.bscscan.com/address/0x4AEb721D0b8cDcC88d498D63DAeC5154e402c285), active impl [`0x0e565C16…4840`](https://repo.sourcify.dev/97/0x0e565C1663483c67CaC79fF2619708acff834840) `24,547 / 24,576 B`; HEAD with restored legacy `_packedFlags` is `24,425 / 24,576 B`) accepts cancellable v2 `cUSD` or `cWBNB` wrappers (`24 h` `cancelUnwrap()` recovery). It adds optional `minContributors` (`CheckingCrowd = 5` → `confirmCrowd()`, keeping `totalRaised` sealed on undersized raises) and enforces `(minContributors - 1) * walletCap < hardCap` against 2-whale griefing. Creation requires a fresh token address ending in `7777` and the Portal salt fee. An optional public creator allocation of up to 20% vests over 30 days to four years and earns no contributor dividend. Previous `v3.0.0` (Run 10, Run 4, Run 2) stays preserved under `previousDeployments.v3_0_0`. [Launcher](contracts/src/ConfidentialCrowdLauncher.sol) · [Vault](contracts/src/vault/CrowdTaxVault.sol)

**OpenFour v1.4.0** (factory [`0xe3BdF68E…68B9`](https://testnet.bscscan.com/address/0xe3BdF68E053C05858835A405abC84284975568B9), `21,846 / 24,576 B`) is for new raises on [our fork](scripts/openfour-fork-deploy.md), not Four.meme production. It mirrors `MinCrowd`, `CheckingCrowd = 5`, and cancellable `cWBNB` recovery, and keeps the mandatory nonzero settings hash checked again at launch. Our Slot-3 (`CipherRaiseTradeModule`) and Slot-5 (`CipherRaiseCustomData`) modules are registered in our fork's Registry and ran in its Core in [Run 13](evidence/testnet-run-13-openfour-modules/). Four.meme production has not registered them, and the web app does not create raises with them yet. Existing clones keep their code, including Run 8 on `v1.3.0` and Run 7 on `v1.1.0`. The Core signer must authorize launch after the total is known. The buy must sell out. Holders claim shares and unused cWBNB separately. [Adapter](contracts/src/adapters/OpenFourCrowdLauncher.sol)

**Recovery** depends on the stage. Stalled `CheckingCrowd`/`Closing` decryptions time out after 7 days via `abortStalledClose()`, and `abortLaunch()` after 24 h either re-wraps unwrapped quote or calls `cancelUnwrap()` on CipherRaise v2 wrappers. A [keeper](docs/keeper.md) can advance eligible Flap raises and skips Raise B by default via `KEEPER_IGNORE_LAUNCHERS`. See [docs/architecture.md](docs/architecture.md) for the full diagram.

## What stays encrypted, and who can decrypt it

| Value | Encrypted on chain | Who can decrypt it |
| :--- | :--- | :--- |
| Your contribution | Yes | You, and the auditor if the creator named one before the raise opened |
| Your refund, token shares, dividends and returned quote | Yes | You. A named auditor can also decrypt refunds and calculate shares and dividends from public figures |
| Pool total | Until close | Everyone after close. If a minimum crowd was set and missed, nobody: it is never opened |
| Number of wallets counted toward a minimum crowd | Until close | Everyone after close |
| Addresses, timing, wraps, unwraps and claim recipients | No | Public throughout |

Zama's key holders, acting together, could decrypt any of these values. Small pools and full unwraps can still give an amount away. The app suggests the same public wrap, the wallet cap, to every wallet in a raise. [Every known limit is written down here](docs/limits.md).

## Run locally

Use Node.js 22.23.5, pnpm 10.11.0 and, for Solidity tests, [Foundry](https://getfoundry.sh/). From a Git checkout:

```sh
git submodule update --init --recursive
pnpm install --frozen-lockfile
pnpm web:dev
```

Open the URL Vite prints. Sandbox and Proof need no keys. For a new raise, use a dedicated testnet wallet on chain 97. **Create** sets the terms, **Wallet** wraps quote, and **Raise** requests one approval per transaction. Check each confirmed link before continuing. Never share a key or a signed claim voucher.

### Reproduce the evidence

```sh
# Read-only BSC Testnet checks. No wallet or broadcast.
pnpm exec tsx apps/web/scripts/check-recorded-runs.ts
pnpm exec tsx apps/web/scripts/check-source-coverage.ts
pnpm exec tsx apps/web/scripts/check-demo-targets.ts
```

The first command checks 24 selected receipts across the three runs, including both trades in the launched Flap pool and the original Run 7 factory event. It reconciles the public OpenFour budget against spend, rewrapped quote and rounding residue. It also checks sampled permissions, not private amounts.

The second follows factory pointers and compares [deployment records](contracts/deployments/bsc-testnet.json) with Sourcify. On 21 Dec 2026, all 12 active contracts (including both cancellable quote wrappers, `v3.2.0` Flap factory/impl, `CrowdTaxVaultFactory`/impl v2, `openfour-v1.4.0` factory/impl, and `OpenFourWbnbAdapter` v2) plus both standalone OpenFour Slot-3/Slot-5 module implementations have Sourcify runtime `match` records (`13/13` newly deployed verified). Neither Flap beacon nor OpenFour Core/Registry had a record. No BscScan source verification is claimed.

The staged [Flap launcher v3.2.0](https://repo.sourcify.dev/97/0x86D21a4461D2e94282b0952E8eb547Fc47bC3c30) (`match`, block `149782623`, preserving legacy `_packedFlags` for `v3.0.0` proxies) and [vault v2.1.1](https://repo.sourcify.dev/97/0xF28E54aad9b8fC65732dD342A93Bbf6ca2Bd5D02) (`exact_match`) are verified on Sourcify. Neither is active on the legacy `v3.0.0` beacons. Only Flap's Guardian can change the beacon targets. The new vault caps each sync at the remaining capacity of both the vault and the wrapper. Do not activate the superseded v2.1.0 vault.

The last command simulates creation for two Flap and three OpenFour presets. Add `--snapshot` to replay [the recorded block](apps/web/src/data/preset-checks.json) with a historical `BSC_TESTNET_RPC_URL`. A simulation does not reserve a salt or deploy a token.

### Tests

```sh
pnpm --filter @cipherraise/web typecheck
pnpm --filter @cipherraise/web test:unit
node --test scripts/*.test.ts
forge test --root contracts --no-match-path 'test/fork/*'
forge test --root contracts --match-path 'test/fork/*'
pnpm web:build
pnpm web:preview
```

The fork tests require RPC access and use mock FHE. For the browser tests, build the web app, run `pnpm --filter @cipherraise/web exec playwright install chromium` once, then `pnpm --filter @cipherraise/web test:e2e`. They read BSC Testnet but send no transactions, and CI runs them on every push to `main` and every pull request. The separate `test:live` suite sends transactions and is not part of this walkthrough.

## Source and licensing

[Web app](apps/web/src/) · [Contracts](contracts/src/) · [Architecture](docs/architecture.md) · [Testnet runs](evidence/) · [Gas measurements](docs/gas-table.md) · [MIT license](LICENSE)

The app also includes an opt-in **Nym app-RPC routing** toggle with a 4-part JSON report (`/visible`, covering app-originated RPC reads only — wallet-extension broadcasts use the wallet's own RPC) and **WebCrypto PBKDF2+AES-GCM stealth keystores** for `claimTo` / `claimToWithSig` across share, dividend, and OpenFour returned-quote claims, plus an in-memory stealth balance viewer on `/wallet`. See [docs/limits.md](docs/limits.md) for the `Claimed(contributor, recipient)` and gas-funding boundaries.

New live `v3.2.0` / `openfour-v1.4.0` contracts (deployed on BSC Testnet blocks `149775305–149775306`, **13/13 Sourcify verified `match`**, `118/118` unit + `5/5` OpenFour fork tests): [CancellableConfidentialQuoteToken](contracts/src/quote/CancellableConfidentialQuoteToken.sol) (`cancelUnwrap` after 24 h timeout for CipherRaise-owned wrappers), [CipherRaiseTradeModule](contracts/src/adapters/openfour-modules/CipherRaiseTradeModule.sol), and [CipherRaiseCustomData](contracts/src/adapters/openfour-modules/CipherRaiseCustomData.sol) (ABI-aligned to `four-meme-community/openfour-docs`). Previous `v3.0.0` / `openfour-v1.3.0` runs (Run 10, Run 8, Run 7) remain preserved and verified under `previousDeployments` / `previousFactories`. Uniform-price auction feasibility spike: NO-GO pre-deadline (Flap `poolToken + distribution.amount == totalSupply` coupling). Nym routing check: [nym-routing-report.json](evidence/nym-routing-report.json) comes from a strict-CSP Playwright run that shows no direct app RPC calls in Nym mode. A separate [live mixnet run](evidence/nym-live-routing-report.json) connected the tunnel, routed 20 app reads and sent 0 direct RPC requests. The Run 10 on-chain check did not finish over the mixnet, so this shows routing works, not that every page does.

The [Flap interfaces and base contracts](contracts/src/flap/) are vendored from [FlapPoolLaunchVaultExample](https://github.com/flap-sh/FlapPoolLaunchVaultExample/tree/29334f689774f6b3a39720b3fc802ab0d6a61718). Third-party licenses and marks remain with their owners.
