# Our page inside Flap

Flap shows every raise from our factory with a default page. This package replaces it with our own: the stage, both minimums, the maximum, the deadline, and whether the total was ever opened. It only reads. Contributing still happens on our site, because the browser has to encrypt the amount first and Flap's page cannot run that code.

**Status:** passes Flap's own checker. Not sent to Flap yet, not reviewed and not live.

## Build the ZIP

From a checkout of [flap-vault-component-template](https://github.com/flap-sh/flap-vault-component-template) at `1665d136efe89c63c761bf6f531c8da693db17f6`, after `yarn install`:

```sh
yarn launcher:check-source <path to flap-ui/launcher-detail>
yarn launcher:package <path to flap-ui/launcher-detail>
```

`node --test scripts/flap-ui.test.ts` in this repository checks that the package still matches our factory and launcher.

## What to send Flap's developer group

| Item | Value |
| :--- | :--- |
| File | `cipherraise-launcher-detail-launcher.zip` |
| Chain | BSC Testnet, 97 |
| Factory | `0xb482E57d49991891b1fc01f4060D0474d13c1Ce0` |
| Open raise | `0x4a0287F32976A5E4c7f31FA041cCCfF8df9631DA` |
| Launched raise | `0x652a9fE9Fc2e6262dd43AEA63d8702E7fD230ACA` |
| Failed raise, total never opened | `0xdb87B5CF961862c393E5a863410034Ff36234055` |
