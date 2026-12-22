# Run 19: both minimums met

Recorded 22 Dec 2026 on BSC Testnet (chain 97) by `scripts/evidence-run.ts` in `crowd` mode, on the `v3.3.0` factory `0xb482E57d49991891b1fc01f4060D0474d13c1Ce0`.

What happened, in order:

1. Five wallets contributed encrypted amounts to a raise that needed three.
2. [`close`](https://testnet.bscscan.com/tx/0xefb433fdbb66cbe79036670b1a1e9608b7901e4f69301debe9c7e8aadaf54139) compared the total and the wallet count with their minimums while encrypted, and [`finalize`](https://testnet.bscscan.com/tx/0xd4337606c39d84483e3f70d8a2ba648c3d06ca85c101b298a6d1408a3835e6d2) published the total.
3. [`launch`](https://testnet.bscscan.com/tx/0x1c16eb740d33af7250845f29c0f401d3a8988b053cce0a1b7fc894c0946f6c62) created the token and its pool through Flap's Portal.
4. All five wallets claimed their shares. Zama refused to open the wallet count.

`transactions.md` lists every transaction. The wallets' own checks are in `count-sealed.txt`, `decrypt-denied.txt`, `leak-check.txt`.

| Item | Address |
|---|---|
| Launcher | `0x2c728Da2e0c5B0fC78f2419d1Ede7Cc505c3695D` |
| Token | `0xF48e836B9F41998fE0e45836f96F23E435947777` |
| Share token | `0xef4764DB655690a4ebc4128515E02c69435Dc080` |

What this does not show:

- **No trades and no dividends.** [Run 10](../../apps/web/src/data/flap-run-10.json) has those, on `v3.0.0`.
- **One operator, scripted wallets.** All of them are ours. Not through the web app, and not outside participants.
