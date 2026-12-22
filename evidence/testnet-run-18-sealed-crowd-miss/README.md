# Run 18: a raise with too few wallets, whose total stayed sealed

Recorded 22 Dec 2026 on BSC Testnet (chain 97) by `scripts/evidence-run.ts` in `crowd-miss` mode, on the `v3.3.0` factory `0xb482E57d49991891b1fc01f4060D0474d13c1Ce0`.

What happened, in order:

1. Three wallets contributed encrypted amounts. They add up to enough money, but the raise needed five wallets.
2. [`close`](https://testnet.bscscan.com/tx/0x378261cd52202fac3f451b01f569558764c6b9ed79ead1da60d4c2e2b7baea18) did the comparison while encrypted, and [`finalize`](https://testnet.bscscan.com/tx/0x19dadb4066ea0eb820827502a178a7865a4a858f436e77e70b18cc916cbc2428) published a zero in place of the total.
3. Every wallet took its money back ([`wallet1`](https://testnet.bscscan.com/tx/0xdbf322789150560498759627ff30b3cb73314d862221fffb21343c33c67f3895), [`wallet2`](https://testnet.bscscan.com/tx/0x85d484f14452a8290a3de12d2dece94ec799acd37f26e0df42e48b557923a3e9), [`wallet3`](https://testnet.bscscan.com/tx/0x79243ec6af783b5f7020cca02989789794e0d7d38acfee7ba00c51eb5ccf7b63)) and checked that its balance was restored.
4. Zama was asked to open the real total, and refused. It also refused the number of counted wallets.

`transactions.md` lists every transaction. The wallets' own checks are in `balances-restored.txt`, `decrypt-denied.txt`, `leak-check.txt`, `total-sealed.txt`.

| Item | Address |
|---|---|
| Launcher | `0x1b9870f0c3694c19cB6E20c5819D1B16C738725E` |

What this does not show:

- **That it failed is public, and so is the list of wallets.** The contract publishes the same zero as in [Run 17](../testnet-run-17-sealed-refund/), but anyone can count three wallets against a minimum of five.
- **One operator, scripted wallets.** All of them are ours. Not through the web app, and not outside participants.
