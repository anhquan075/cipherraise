# Run 24: our two OpenFour modules, from the Create page

Recorded 23 Dec 2026 on BSC Testnet (chain 97) by `apps/web/e2e-live/openfour-flow.spec.ts`, which drives the web app's own pages with three scripted wallets. The factory is `openfour-v1.5.0`, `0xbeB29cf3256A3E0E54ac455C6F9F9CF5F53f0203`. The venue is **our own fork of OpenFour's Core** ([details](../../scripts/openfour-fork-deploy.md)), not Four.meme's production contracts.

What happened, in order:

1. Wallet A opened `/create?target=fourmeme`, chose **Our modules** and pressed **Deploy on OpenFour fork**. The page asked the factory where the raise would be, put that address in the modules' settings, and [created the raise there](https://testnet.bscscan.com/tx/0x31a4f33a0219dc072f182ef3613dfa862281049f0aa9a2da60a4497c5f0d80fc).
2. A, B and C each wrapped the same amount and contributed an encrypted amount from the raise page. The raise needed three wallets.
3. After the deadline B pressed the page's buttons for [`close`](https://testnet.bscscan.com/tx/0x2d9e16abc4ddfa639cfc7929d55f27883c274b5c3cbb1ef796c29a5b669c264e), [`finalize`](https://testnet.bscscan.com/tx/0x601606fb172eb3071ed78495a5cc0f6337a678a6547361d66aaae00b57471640) and [`finalizeUnwrap`](https://testnet.bscscan.com/tx/0x47f1514f3e4cc1a0197873fae7397aa59c8bd828070abd2a4907250b3dc282fb).
4. The test ran `scripts/openfour-sign-launch.ts` as the fork's signer and pasted its two values into the page. B pressed **Launch on OpenFour**, and [`launch`](https://testnet.bscscan.com/tx/0x5c420a8d0c88318955341888be18785a70cc9ae9deac2f31d2ad5be7f531d1ec) created the token and sold out its curve.
5. The test read the token's record in Core. Both of our modules are on it, and both name this raise. All three wallets then claimed their shares from the page.

`transactions.md` lists the wallets' transactions. It leaves out the two that funded B and C.

| Item | Address |
|---|---|
| Launcher | `0xe400206a813111c613191FF3d3539F9afE810867` |
| Token | `0x53023452FB31cD195bF5CbAE96673CF4AaF07154` |
| Share token | `0x2eD291CEce4Ec03e5Ae299830cD9fF4a205AF592` |
| Wallets | A `0xb892f92b1d9DC71Bcdca2F9C3342aabEd5e51A50`, B `0xc29B1fbbaE8e4533FA0e11e76fAc0939e20A7FF4`, C `0x5e55ec5e8F0bd19ea891F5cD129488758384C88b` |

What this does not show:

- **Not Four.meme production.** The operator owns this Registry and signs for this Core. A creator still needs that signature to launch.
- **No outside buy.** `launch()` sells out the raise's token in one transaction. The refused outside buy is in [Run 22](../testnet-run-22-openfour-modules/).
- **No amount-leak scan, and the returned quote was not claimed.** The scan refuses amounts this small.
- **One operator, scripted wallets.** The pages came from a local build of this commit, and the wallet was injected by the test, not a browser extension.
