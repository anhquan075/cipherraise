# Our pages inside Flap

Flap shows raises and tokens from our contracts with default pages. These packages replace them with our own.

| Folder | Where it appears | What it does |
| :--- | :--- | :--- |
| `launcher` | Flap's create page, and a raise's page | Creates a raise, with the same limits as our contract. On a raise's page the title says the stage, the next line says what a visitor can do, and a wallet can close the raise, claim tokens or take a refund. Contributing still happens on our site, because the browser has to encrypt the amount first and Flap's page cannot run that code. Flap allows no outside links in this package, so the page gives our address to copy. |
| `cipherraise-dividends` | A launched token's tax page | Shows the public total of trading tax shared so far and lets a wallet claim its dividends. Claiming needs no encryption in the browser, so it works inside Flap. Seeing the amount still happens on our site. |
| `vault-detail` | A launched token's tax page (Format 6) | Official **Format-6** (`flap-vault-ui-source-package`) panel for `CrowdTaxVault`. Shows the public totals, lets anyone add waiting tax to the shares (`syncRevenue()`), and sends wallets to `cipherraise.vercel.app/raise/{launcher}` to claim. See [`vault-detail/README.md`](vault-detail/README.md). |

Dividends go to the wallets that joined the raise, not to everyone who holds the token. Any other wallet can send a claim, but it pays gas and receives an encrypted zero. The panel says so before the claim. Amounts are hidden; addresses, and the fact that a wallet claimed, are public.

**Status:** all three packages pass Flap's own checkers locally (`vault-detail/` also passed `vault:e2e`, `vault:package`, and `vault:verify-package`). None has been sent to Flap yet, none is reviewed, and none is live. The claim in `cipherraise-dividends` was tested in Flap's preview against a local copy of BSC Testnet, not on Flap's site.

`launcher` also runs on our own site at [cipherraise.vercel.app/flap](https://cipherraise.vercel.app/flap), which lends it a wallet the way Flap's page would ([`flap-host.ts`](../apps/web/src/lib/flap-host.ts)). There, on a local copy of BSC Testnet with the real contracts, we created a raise, closed it, opened refunds after the 7-day limit and took the refund. We also claimed on the launched raise below, after clearing one wallet's "already claimed" mark on that copy. We have not pressed "Launch the token" or the button that opens refunds after a stalled launch. The package has not run in Flap's own preview: a package that sends transactions needs Flap's newer Workbench.

`cipherraise-dividends` runs at [cipherraise.vercel.app/flap/dividends](https://cipherraise.vercel.app/flap/dividends) in Flap's own toolkit, [`@flapsdk/vault-runtime`](https://www.npmjs.com/package/@flapsdk/vault-runtime) `0.1.58`. We rebuilt that package from Flap's public source at `e78b177` and its code is the same. Three things differ from Flap's site:

- The toolkit looks tokens up in Flap's standard Portal, which does not list tokens from a pool launch. Our page asks the Pool Launch Portal for the vault instead. No Flap contract gives a risk status for it, so the panel says the status is missing.
- The link to the raise page opens directly, because the visitor is already on our site.
- "Connect wallet" opens our own wallet window, which also offers a temporary wallet.

`cipherraise-dividends` and `vault-detail` are for the same page, so Flap can use only one of them.

## Build the ZIPs

From a checkout of [flap-vault-component-template](https://github.com/flap-sh/flap-vault-component-template) at `e78b177d7a080330588b385d32c7a9d14a300851`, after `yarn install`:

```sh
# 1. Create page and raise page
yarn launcher:check-source <path to flap-ui/launcher>
yarn launcher:package <path to flap-ui/launcher>
```

For the dividend panel, copy `flap-ui/cipherraise-dividends` to `src/vaults/cipherraise-dividends` in that checkout first:

```sh
# 2. Dividend claim panel
yarn vault:register cipherraise-dividends
yarn vault:check cipherraise-dividends
yarn vault:e2e cipherraise-dividends --chain 97 \
  --factory 0x6f60a8E869e278210B93fA43623DAa1F3a599936 \
  --token 0x7eedc7d0Ff112Fe2D076FF1D00d59cE127F67777 \
  --vault 0x036298381F9b7c07e60C9873F83A5D596EbC894c
yarn vault:package cipherraise-dividends
yarn vault:verify-package dist/cipherraise-dividends.zip
```

For the Format-6 vault-detail package (pre-built ZIP also committed in `vault-detail/dist/`):

```sh
# 3. Format-6 Vault detail package
yarn vault:check cipherraise-crowd-tax-vault
yarn vault:e2e cipherraise-crowd-tax-vault
yarn vault:package cipherraise-crowd-tax-vault
yarn vault:verify-package dist/cipherraise-crowd-tax-vault.zip
```

`node --test scripts/flap-ui.test.ts` in this repository checks that all three packages match our contracts, locales, honest privacy wording, and committed ZIP SHA-256.

## What to send Flap's developer group

| Item | Value |
| :--- | :--- |
| Files | `cipherraise-launcher-launcher.zip` and one of the two dividend panels |
| Dividend panel that can claim | `cipherraise-dividends.zip` |
| Dividend panel that only reads and syncs (Format 6) | `flap-ui/vault-detail/dist/cipherraise-crowd-tax-vault.zip` (SHA-256 `7a5e5e1361700af690849684f247d8689914fab8a463755165581f9dcdb7c7af`) |
| Vault artifact ID | `vaultui_cipherraise-crowd-tax-vault_01MB2TJNHJ3BVXT5ZHH9P1VCZX` |
| Chain | BSC Testnet, 97 |
| Launcher factory | `0xb482E57d49991891b1fc01f4060D0474d13c1Ce0` |
| Vault factory | `0x6f60a8E869e278210B93fA43623DAa1F3a599936` |
| Open raise | `0x4a0287F32976A5E4c7f31FA041cCCfF8df9631DA` |
| Launched raise | `0x652a9fE9Fc2e6262dd43AEA63d8702E7fD230ACA` |
| Its token, with dividends (Run 23) | `0x7eedc7d0Ff112Fe2D076FF1D00d59cE127F67777` |
| Its dividend vault | `0x036298381F9b7c07e60C9873F83A5D596EbC894c` |
| Failed raise, total never opened | `0xdb87B5CF961862c393E5a863410034Ff36234055` |
