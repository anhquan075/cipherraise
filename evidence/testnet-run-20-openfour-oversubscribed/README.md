# Run 20: an OpenFour raise that took more than its hard cap

Recorded 22 Dec 2026 on BSC Testnet (chain 97) by `scripts/openfour-run.ts` in `over` mode, on the `openfour-v1.5.0` factory `0xbeB29cf3256A3E0E54ac455C6F9F9CF5F53f0203`. The venue is **our own fork of OpenFour's Core** ([details](../../scripts/openfour-fork-deploy.md)), not Four.meme production.

What happened, in order:

1. Three wallets contributed encrypted amounts that add up to more than the hard cap.
2. [`close`](https://testnet.bscscan.com/tx/0x776fb5a94388143cfa4c3a5dd4064c808cbd8fd165e8acf2f3c08f5ba2f9181e) compared both minimums while encrypted, and [`finalize`](https://testnet.bscscan.com/tx/0x1ab171b510db94345030c7b5b2f2584e9fab1de68c556788966cf979570002c9) published the total.
3. [`launch`](https://testnet.bscscan.com/tx/0x5acac1e8fa52b77d895257c88b4d49b8eaeee1a0d4c27cf8cdd6b9b0e10cab0b) bought the curve with the hard cap at most.
4. Each wallet claimed its shares, then its part of everything left over: the money above the cap and what the curve handed back. Each checked both amounts.

`transactions.md` lists every transaction. The wallets' own checks are in `decrypt-denied.txt`, `leftover-checked.txt`, `shares-checked.txt`.

| Item | Address |
|---|---|
| Launcher | `0x84B43b4AF3f37f0321a40a7Cd21C2d124A05879D` |
| Token | `0xf834949e98383b7c4363afFc37c50408D843Da66` |
| Share token | `0x7A6e6Dfc171C24710369DCB0bD4BAa3dc756c8a0` |

What this does not show:

- **Not Four.meme production.** The operator owns this Registry and signs for this Core.
- **No amount-leak scan.** The scan refuses amounts this small. A stranger's attempts to decrypt a contribution were refused (`decrypt-denied.txt`).
- **One operator, scripted wallets.** All of them are ours. Not through the web app, and not outside participants.
