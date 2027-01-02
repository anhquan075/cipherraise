# Run 29: a raise only the members of a private list could join

Recorded 2 Jan 2027 on BSC Testnet (chain 97) by `scripts/evidence-run.ts` in `whitelist` mode, on the private-list factory `0x073f953F9064d3630878520037A9Dc2F50aDA983`. [The raise on the site](https://cipherraise.vercel.app/raise/0x3085dBa5CC4453E42b23a3418dcE74b4bA1CCf7f). [How private lists work](../../docs/private-whitelist.md).

What happened, in order:

1. Eight members' codes went on the list. [`create`](https://testnet.bscscan.com/tx/0x20f8af39943bc6d63e5b87a9fe215deef949a1dab3f12dd511f7bb61430a592a) put one number made from them on chain, the fingerprint of the list.
2. Five of the members each made a zero-knowledge proof for one wallet and [joined](https://testnet.bscscan.com/tx/0x80c6c05e29e493db057798c12e90f7227295d64871583ab2aeb09a1fe030d23e). The five joins used the same gas within 36 units. Each then sent an [encrypted contribution](https://testnet.bscscan.com/tx/0x0f2031f9c09b5986db61bbcdeeef21c94e9f98fd69f64836922879f1e965b8e6). The raise needed three.
3. [`close`](https://testnet.bscscan.com/tx/0xb7fd8c1a5c8a0ccb6c122141a4b91fbc770e825d13a26102adb7c1c4094c6f1f) compared the total and the number of wallets with their minimums while encrypted, and [`finalize`](https://testnet.bscscan.com/tx/0x4132f478edc54b2751dc40e5c9d95755f99d66a28ec83d9baaa2fbab6e9523b3) published the total. Our script sent these steps, because the hosted keeper did not watch this factory yet.
4. [`launch`](https://testnet.bscscan.com/tx/0x9aa88613fc0367b1a7d63b299e3be0ecff40e96075c389bee7961d5730bb8a3e) created the token and its pool through Flap's Portal, 21 seconds after the sale ended. All five wallets claimed their shares.
5. One wallet [bought](https://testnet.bscscan.com/tx/0x62c972189d5f4fcef3d6459653cb269f9241d322d01ded0237e1ecc1d0e86810) and [sold](https://testnet.bscscan.com/tx/0x9481e872237d9da93b3d793fe4f09b0b68080d7a77640320dce1344e365b989c) the token on its pool, [`syncRevenue`](https://testnet.bscscan.com/tx/0xbd850f980e6b07f54c4bd600a5ab08bf415ef303fe4c26612a720c65fe23b02a) moved the trading tax into the dividend vault, and all five wallets claimed a dividend.

`transactions.md` lists every transaction.

The checks, as yes or no:

- `list-checked.txt`: a wallet that had not joined, a member's second wallet, a copied proof and a proof from another list were all refused. These were simulated against the live contracts and left no transaction. No member's code is in any transaction of the run or its logs.
- `shares-checked.txt`, `dividends-checked.txt`: each wallet holds exactly its part of the token, and its cUSD went up by exactly its dividend.
- `count-sealed.txt`, `decrypt-denied.txt`, `leak-check.txt`: Zama refused to open the wallet count, a stranger could not open a contribution or a share, and no private amount was found in the clear.
- `gas-and-logs.txt`: gas, input size and logs do not tell the wallets' amounts apart.

| Item | Address |
|---|---|
| Launcher | `0x3085dBa5CC4453E42b23a3418dcE74b4bA1CCf7f` |
| Token | `0xD92375E34fEC37509E89FbCfA5c11d8B7EbC7777` |
| Share token | `0x853E31509f8A916939eF885cfFE5b16fdb72D5f3` |
| Pool | `0x56284331cCBE9e5767CEfcF95c29D6307ECD6a3c` |
| Dividend vault | `0x64A6aAa74F7A75F944177a13fFF7f2f372da8065` |
| Whitelist | `0x88012f02F0577567914943d47be7666cC40B0355` |

What this does not show:

- **Hidden members.** One operator made all eight members and paid the gas of all five wallets. The run shows that the contracts accept the right proofs and refuse the wrong ones, not that people who do not know each other stayed hidden.
- **The list itself.** We keep the codes private, so you can check the fingerprint and the joins, but not how long the list is.
- **The web app.** The wallets ran from a script that uses the same proof code and proving files as the site.
