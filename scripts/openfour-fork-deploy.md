# OpenFour integration on BSC Testnet

CipherRaise uses the [OpenFour fork toolkit](https://github.com/four-meme-community/openfour-docs/tree/main/developer/fork-deploy) to run its own Registry and Core on chain 97. This is not a Four.meme production deployment. The fork operator controls the Registry and authorizes token creation. A raise creator cannot substitute a signature from an ordinary wallet.

| Contract | BSC Testnet |
| --- | --- |
| Registry | [0xcEFf50BBFba6735D879dC76B52931dF4d2b21F50](https://testnet.bscscan.com/address/0xcEFf50BBFba6735D879dC76B52931dF4d2b21F50) |
| Core | [0x4C4ED54F3c9277d7284b115F42E02C4427B02999](https://testnet.bscscan.com/address/0x4C4ED54F3c9277d7284b115F42E02C4427B02999) |
| Launcher factory v1.5.0 (new raises) | [0xbeB29cf3256A3E0E54ac455C6F9F9CF5F53f0203](https://testnet.bscscan.com/address/0xbeB29cf3256A3E0E54ac455C6F9F9CF5F53f0203) |
| Launcher factory v1.4.0 (Run 13) | [0xe3BdF68E053C05858835A405abC84284975568B9](https://testnet.bscscan.com/address/0xe3BdF68E053C05858835A405abC84284975568B9) |
| Launcher factory v1.3.0 (Run 8) | [0x024bE2441972a9F3fAf2ae22B535F3bC800bD388](https://testnet.bscscan.com/address/0x024bE2441972a9F3fAf2ae22B535F3bC800bD388) |
| Launcher factory v1.2.0 (previous) | [0x01A8a773Bd268563DA3ECEa12993E6A79be135B5](https://testnet.bscscan.com/address/0x01A8a773Bd268563DA3ECEa12993E6A79be135B5) |
| Launcher factory v1.1.0 (Run 7) | [0x4F9f6ed703e94b90b1b1D8235E72e2256c95e962](https://testnet.bscscan.com/address/0x4F9f6ed703e94b90b1b1D8235E72e2256c95e962) |
| `CipherRaiseTradeModule` impl (Slot 3) | [0x33c712C5822CDb4405f047F63924139B10Cb4c1e](https://testnet.bscscan.com/address/0x33c712C5822CDb4405f047F63924139B10Cb4c1e) |
| `CipherRaiseCustomData` impl (Slot 5) | [0xab45ccDf38B890EFD154616Be7Ce57Aeff7dc3c4](https://testnet.bscscan.com/address/0xab45ccDf38B890EFD154616Be7Ce57Aeff7dc3c4) |
| `CipherRaisePresetValidator` | [0xDC9A70c9E379780349C9652aD4207FC394Ff756A](https://testnet.bscscan.com/address/0xDC9A70c9E379780349C9652aD4207FC394Ff756A) |

Both modules are registered in this Registry under their tags, with preset `20261222`: Bonding V1 with our two modules in it ([trade module](https://testnet.bscscan.com/tx/0xccad2d280afc0f79d1a25b5855e9440b0895c03b60afd724b7f657fade375998), [custom data](https://testnet.bscscan.com/tx/0x5eed240d98ec6127201afafcd0532922963d7d030847dd18a29665464189885b), [preset](https://testnet.bscscan.com/tx/0xc3e2a4c4c9e6db64be5380de3032167afaf6e9a07f6e45c45401fb75d3bd4c01)). `scripts/openfour-register-modules.ts` did it, and `scripts/openfour-run.ts <dir> 3 180 sealed` ran a raise on that preset ([Run 13](../evidence/testnet-run-13-openfour-modules/)). The Create page offers both presets, and `openfour-sign-launch.ts` signs for either ([Run 24](../evidence/testnet-run-24-create-page/)).

Since 1 Jan 2027 the same preset also uses `CipherRaisePresetValidator` ([deploy](https://testnet.bscscan.com/tx/0x4f8a2c952018ebf7d052ee4cca8a48a908f2accf72999ac04f48e4fc0097c647), [change to the preset](https://testnet.bscscan.com/tx/0x6097266c4d8fcdcdc40b815e9dd825fdbda893d3f9b9dd8c2d3fa2e8c08a72ed)). Before Core creates a token, it applies the Bonding V1 rules and requires both modules to name the same raise, opened by factory v1.5.0. Tokens created earlier are not affected. A new launcher factory needs a new validator.

Existing clones keep their original implementation. Starting with v1.3, a raise must commit to a nonzero hash of the six parameter blobs at creation and supply matching blobs at launch. Starting with v1.4, raises also support optional `minContributors` (`CheckingCrowd = 5`, `confirmCrowd()`) and cancellable `cWBNB` (`0xFC337eBFf8bd53377bC2237AEbAdB2589F47fdD5`). Starting with v1.5, a failed raise never opens its total, a raise may take in more than its hard cap and gives the rest back, and the launch amount is the pool (`min(total, hardCap)`), not the total. The signing script accepts v1.1 to v1.5.

`createDeterministic(cfg, salt)` creates a raise at an address that `predictLauncher(creator, salt)` gives in advance, so module settings can name the launcher before it exists. Before v1.5 that address depended on the factory's nonce, and another creation in the same block could take it. The factory records every raise it makes in `isLauncher(address)`, because a salted address cannot be derived from a nonce.

The signing script checks the matching factory's creation event, implementation and adapter, and requires the hash of the template, or of our modules' settings for that launcher, even for older contracts that allowed an empty commitment.

1. The [template](openfour-template.ts) fixes the preset and token terms before contributions. The launcher collects encrypted cWBNB balances.
2. After the total is revealed and the unwrap completes, the fork operator runs [the signing script](openfour-sign-launch.ts) for the launcher. The signature binds the caller and encoded creation arguments. The script sets a one-hour expiry. Only the arguments and signature go into the Raise form, never a key.
3. The [launcher](../contracts/src/adapters/OpenFourCrowdLauncher.sol) must buy the full sale allocation. The signer targets 98.9% of the available budget, leaving headroom for rounding and fees. This is not a guarantee of success.
4. Holders claim their encrypted shares and unused quote separately. [Run 7](../evidence/testnet-run-7-openfour/) records the sell-out, both claims per wallet and the scope of the local balance checks. It does not establish pool migration.
