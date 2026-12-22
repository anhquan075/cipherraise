# Run 21: an OpenFour raise that was refunded

Recorded 22 Dec 2026 on BSC Testnet (chain 97) by `scripts/openfour-run.ts` in `refund` mode, on the `openfour-v1.5.0` factory `0xbeB29cf3256A3E0E54ac455C6F9F9CF5F53f0203`. The venue is **our own fork of OpenFour's Core** ([details](../../scripts/openfour-fork-deploy.md)), not Four.meme production.

What happened, in order:

1. Three wallets contributed encrypted amounts that add up to less than the minimum.
2. [`close`](https://testnet.bscscan.com/tx/0xc43ee9f3dd1056e6d656ed66264d9c5c2dac17962bbdee496ea031ae4c35311b) compared both minimums while encrypted, and [`finalize`](https://testnet.bscscan.com/tx/0x4675e202d213d17b4a157c9cda0a0e5d652ee2b5cb66087f8c3c77d5fe76249c) published a zero in place of the total.
3. Every wallet took its money back and checked that its balance was restored. Zama refused to open the real total.

`transactions.md` lists every transaction. The wallets' own checks are in `balances-restored.txt`, `decrypt-denied.txt`.

| Item | Address |
|---|---|
| Launcher | `0x0B7a46A21baeB193c9275a06ea993dF3221c7A5c` |

What this does not show:

- **Not Four.meme production.** The operator owns this Registry and signs for this Core.
- **No amount-leak scan.** The scan refuses amounts this small. A stranger's attempts to decrypt a contribution were refused (`decrypt-denied.txt`).
- **One operator, scripted wallets.** All of them are ours. Not through the web app, and not outside participants.
