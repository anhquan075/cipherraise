# Run 17: a raise with too little money, whose total stayed sealed

Recorded 22 Dec 2026 on BSC Testnet (chain 97) by `scripts/evidence-run.ts` in `refund` mode, on the `v3.3.0` factory `0xb482E57d49991891b1fc01f4060D0474d13c1Ce0`.

What happened, in order:

1. Three wallets contributed encrypted amounts. They add up to less than the minimum. This raise asked for no minimum crowd.
2. [`close`](https://testnet.bscscan.com/tx/0xab9ecb190eb9ecf4b04d4c82975a5ac473f8ffc3b120adc6018e1ca81290bcd4) did the comparison while encrypted, and [`finalize`](https://testnet.bscscan.com/tx/0x6d2d761b3a4d4a12b028700d9d1190bb242f392d825ae32235c9bb2afc7f883c) published a zero in place of the total.
3. Every wallet took its money back ([`wallet1`](https://testnet.bscscan.com/tx/0x07bb0de54df7df511643c4bf2f9d5a627fbfae71b47f237c1bcfa3666af50417), [`wallet2`](https://testnet.bscscan.com/tx/0xc2a3a45c44e387c67e4dbc44ee68fc589accf6c00d7290d7f54061e7d528b477), [`wallet3`](https://testnet.bscscan.com/tx/0x051cf3427304090079902f1f6e82c37b73bf0e6be3081c989abbd0552ae0683b)) and checked that its balance was restored.
4. Zama was asked to open the real total, and refused.

`transactions.md` lists every transaction. The wallets' own checks are in `balances-restored.txt`, `decrypt-denied.txt`, `leak-check.txt`, `total-sealed.txt`.

| Item | Address |
|---|---|
| Launcher | `0xdb87B5CF961862c393E5a863410034Ff36234055` |

What this does not show:

- **That it failed is public, and so is the list of wallets.** The contract publishes the same zero as in [Run 18](../testnet-run-18-sealed-crowd-miss/).
- **One operator, scripted wallets.** All of them are ours. Not through the web app, and not outside participants.
