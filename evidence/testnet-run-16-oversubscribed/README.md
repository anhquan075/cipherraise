# Run 16: a raise that took more than its hard cap

Recorded 22 Dec 2026 on BSC Testnet (chain 97) by `scripts/evidence-run.ts` in `oversubscribed` mode, on the `v3.3.0` factory `0xb482E57d49991891b1fc01f4060D0474d13c1Ce0`.

What happened, in order:

1. Three wallets contributed encrypted amounts that add up to more than the hard cap. No contribution was refused for it, because a refusal would tell the sender how full the raise is.
2. [`close`](https://testnet.bscscan.com/tx/0x3e6fdfbdc0591200be91c51c885512f65f4828c742b1fdda9551b67fd589346e) compared the total and the wallet count with their minimums while encrypted, and [`finalize`](https://testnet.bscscan.com/tx/0xc42b670e59345d32dba8ed909cb2456694143f6e9fa4629e7134ea118b383cb5) published one value, the total.
3. The contract unwrapped the hard cap and nothing more, and [`launch`](https://testnet.bscscan.com/tx/0x145a201e6b6f6de451e9c9f9dfab5aff656769e5e89694de3944654ccf302c57) put it in the pool.
4. Each wallet's claim ([`wallet1`](https://testnet.bscscan.com/tx/0xe3f088b2d79426e0b4c05cfcd597b937ad9fab77adb2e53c2a0fb8fc1921424e), [`wallet2`](https://testnet.bscscan.com/tx/0xd0775e44e9e244f7edd05b31972fb288f80912772a6d58ed81e7ee45fb1a9637), [`wallet3`](https://testnet.bscscan.com/tx/0x258599b0df3319b3dbb5c92f0d3349f1832f5eb45d8de7fab56b672f6f0b08e1)) sent its shares and its part of the rest together, both encrypted. Each wallet checked the amount it got back.

`transactions.md` lists every transaction. The wallets' own checks are in `count-sealed.txt`, `decrypt-denied.txt`, `excess-returned.txt`, `leak-check.txt`.

| Item | Address |
|---|---|
| Launcher | `0x50FA0E48B1Cc0a0D20fC94a4dA1578Ad4CFF6066` |
| Token | `0x65d223bc2f24D2454cfbA4BB50fCb173121d7777` |
| Share token | `0x54D3e9c901369D58C6b6465939E3Aa61aC5d7586` |

What this does not show:

- **The total above the cap is public.** Everyone can see how much more was wanted.
- **One operator, scripted wallets.** All of them are ours. Not through the web app, and not outside participants.
