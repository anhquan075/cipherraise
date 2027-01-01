# Our pages inside Flap

Flap shows raises and tokens from our contracts with default pages. These two packages replace them with our own.

| Folder | Where it appears | What it does |
| :--- | :--- | :--- |
| `launcher-detail` | A raise's page | Shows the stage, both minimums, the maximum, the deadline, and whether the total was ever opened. It only reads. Contributing still happens on our site, because the browser has to encrypt the amount first and Flap's page cannot run that code. |
| `cipherraise-dividends` | A launched token's tax page | Shows the public total of trading tax shared so far and lets a wallet claim its dividends. Claiming needs no encryption in the browser, so it works inside Flap. Seeing the amount still happens on our site. |

Dividends go to the wallets that joined the raise, not to everyone who holds the token. Any other wallet can send a claim, but it pays gas and receives an encrypted zero. The panel says so before the claim. Amounts are hidden; addresses, and the fact that a wallet claimed, are public.

**Status:** both pass Flap's own checkers. Not sent to Flap yet, not reviewed and not live. The claim was tested in Flap's preview against a local copy of BSC Testnet, not on Flap's site.

## Build the ZIPs

From a checkout of [flap-vault-component-template](https://github.com/flap-sh/flap-vault-component-template) at `e78b177d7a080330588b385d32c7a9d14a300851`, after `yarn install`:

```sh
yarn launcher:check-source <path to flap-ui/launcher-detail>
yarn launcher:package <path to flap-ui/launcher-detail>
```

For the dividend panel, copy `flap-ui/cipherraise-dividends` to `src/vaults/cipherraise-dividends` in that checkout first:

```sh
yarn vault:register cipherraise-dividends
yarn vault:check cipherraise-dividends
yarn vault:e2e cipherraise-dividends --chain 97 \
  --factory 0x6f60a8E869e278210B93fA43623DAa1F3a599936 \
  --token 0x7eedc7d0Ff112Fe2D076FF1D00d59cE127F67777 \
  --vault 0x036298381F9b7c07e60C9873F83A5D596EbC894c
yarn vault:package cipherraise-dividends
yarn vault:verify-package dist/cipherraise-dividends.zip
```

`node --test scripts/flap-ui.test.ts` in this repository checks that both packages still match our contracts.

## What to send Flap's developer group

| Item | Value |
| :--- | :--- |
| Files | `cipherraise-launcher-detail-launcher.zip`, `cipherraise-dividends.zip` |
| Chain | BSC Testnet, 97 |
| Launcher factory | `0xb482E57d49991891b1fc01f4060D0474d13c1Ce0` |
| Vault factory | `0x6f60a8E869e278210B93fA43623DAa1F3a599936` |
| Open raise | `0x4a0287F32976A5E4c7f31FA041cCCfF8df9631DA` |
| Launched raise | `0x652a9fE9Fc2e6262dd43AEA63d8702E7fD230ACA` |
| Its token, with dividends | `0x7eedc7d0Ff112Fe2D076FF1D00d59cE127F67777` |
| Its dividend vault | `0x036298381F9b7c07e60C9873F83A5D596EbC894c` |
| Failed raise, total never opened | `0xdb87B5CF961862c393E5a863410034Ff36234055` |
