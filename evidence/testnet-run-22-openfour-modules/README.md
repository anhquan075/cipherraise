# Run 22: a raise that launched with our own OpenFour modules

Recorded 22 Dec 2026 on BSC Testnet (chain 97) by `scripts/openfour-run.ts` in `sealed` mode, on the `openfour-v1.5.0` factory `0xbeB29cf3256A3E0E54ac455C6F9F9CF5F53f0203`. The venue is **our own fork of OpenFour's Core** ([details](../../scripts/openfour-fork-deploy.md)), not Four.meme production.

What happened, in order:

1. The operator created a raise that needs three wallets, on preset `20261222`, which uses our two modules. The raise committed to module settings that name its own launcher, whose address follows from a salt.
2. Three wallets contributed encrypted amounts. [`close`](https://testnet.bscscan.com/tx/0x26006a187e7548e8673caa5298e179393f6e54caca0215f7600c807c99b19f73) compared both minimums while encrypted, and [`finalize`](https://testnet.bscscan.com/tx/0xcd447c6db07450080579dc043c3d89bde5ed97ad7fbfb43c13444e2d5cb6f90b) published the total.
3. wallet1 sent [`launch`](https://testnet.bscscan.com/tx/0x203a53e17b8d0c7fc72c6dbf5688ae46dc6f9c21602092ac12686fab733cbe9f). In that transaction Core created the token with both modules, asked the trade module about the launcher's buy, sold the whole curve, reported the trade and the migration to the custom-data module, and moved the token to a PancakeSwap pool.
4. The operator created a second token on the same preset, linked to the same launcher, and left its curve open. An outside wallet sent a [`buy`](https://testnet.bscscan.com/tx/0xf9dcfec3fe3a13f422ae6d2f6566b44a0808f1bfdee8d7dfbb8600b8a946e45f). **Core refused it.** The wallet kept its money and paid only gas.
5. Each contributor claimed its shares and its part of the unused quote and checked both privately.

`transactions.md` lists every transaction. The wallets' own checks are in `decrypt-denied.txt`, `leftover-checked.txt`, `modules-checked.txt`, `shares-checked.txt`.

| Item | Address |
|---|---|
| Launcher | `0x57751e95140Bd704Fed533749469aE27bCAeFc94` |
| Token | `0x2885930b1BCF1eE84FDD384063c800A0421a29D0` |
| Share token | `0xFB0Eaebc09A90a5aaBe08Be732D6Db65cF119F9a` |
| Second token, open curve | `0x9e89d907CE37733b65251087047Bd7d232e0e6EE` |
| Outside buyer | `0x305C1595A3d12A0E3b6FcDD7eF909E03EA08749b` |

What this does not show:

- **Not Four.meme production.** The operator owns this Registry and signs for this Core.
- **The refusal is on the second token.** `launch()` creates and sells out the raise's token in one transaction, so there is no moment when an outsider could buy it. The module matters for a token whose curve stays open.
- **The reason is not in the failed transaction.** This Core answers with `CoreErrTradeRejected`. Our module's own answer, `OnlyLinkedLauncher`, was read from the module.
- **No amount-leak scan.** The scan refuses amounts this small. A stranger's attempts to decrypt a contribution were refused (`decrypt-denied.txt`).
- **One operator, scripted wallets.** All of them are ours. Not through the web app, and not outside participants.
