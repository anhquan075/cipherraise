# Run 27: five hidden price limits, one price

Recorded 1 Jan 2027 on BSC Testnet (chain 97) by `scripts/evidence-run.ts` in `price` mode, on the `price-v0.1.0` factory `0xe17AD2E8ddEEd9945841984BA3FE0D34c060EEBa`. [The raise on the site](https://cipherraise.vercel.app/raise/0x52FCa6628C47dbAF0C50185A4A240e7DB4929440).

What happened, in order:

1. Five wallets each stored an encrypted highest price ([the first one](https://testnet.bscscan.com/tx/0x7ce7d1bc421d96235e5b025e3e8cfd24fc71faf15b04745efb2dd9e3b13e1369)), then contributed an encrypted amount ([the first one](https://testnet.bscscan.com/tx/0xe69b9b40a12c5b5775afc507e724198e82da07cd910407d1c5cdf6c7acdf6325)). The raise needed three.
2. After the sale, the hosted [keeper](../../docs/keeper.md) took over. Nobody pressed anything. [`close`](https://testnet.bscscan.com/tx/0x35e714b35356542e025b54e3fb0db39b91363ce199e0d6706ebbf3e64206a43e) looked for the price while everything was encrypted, and [`finalize`](https://testnet.bscscan.com/tx/0xb19ab14b387c3efea01ba36d2d3fd1f566f55e4131c6f4785bc7e28a4b44ecbf) published two numbers: price level 3 of 0 to 7, and the 4,083.47 test USD offered at it.
3. [`launch`](https://testnet.bscscan.com/tx/0x22b8d7fa4ae80fecccc47669008e87c55d7b1aea44eb5e1fea033157a500fcd0) created the token and its pool on Flap, 73 seconds after the sale ended. The pool took 3,500 test USD, so every buyer paid 7 test USD per million tokens.
4. All five wallets sent the same kind of claim. Four got tokens and their part of the 583.47 test USD that the pool did not take. The fifth had set a lower highest price, got no tokens and got all of its money back.
5. One wallet [bought](https://testnet.bscscan.com/tx/0xfc3f8097db58e193780d2b346aac2a11300916203d2a2e024f56bb705499ca79) and [sold](https://testnet.bscscan.com/tx/0x54ceb9cc37716e96ead0d0838b75d1bf2de113004477f04ff9a54f542526c166) the token on its pool, [`syncRevenue`](https://testnet.bscscan.com/tx/0x12360f7fe65d075b929a3d22b6471a50ffeb8ee935be39b6d6b82cda4ad5ced6) moved the trading tax into the dividend vault, and all five wallets claimed a dividend. The wallet that was priced out received an encrypted zero.

`transactions.md` lists every transaction. We do not say which wallet was priced out.

The checks, as yes or no:

- `claims-checked.txt`: the price and the demand are what the five wallets' own numbers give, and each claim paid exactly what that wallet was owed.
- `prices-sealed.txt`: Zama refused to open a highest price, the total of all wallets, or the number of counted wallets. Each highest price can be read by its own wallet and none of the others.
- `gas-and-logs.txt`: the five claims emitted the same logs and used the same gas within 12 units, so neither shows who was priced out.
- `dividends-checked.txt`: each wallet's cUSD went up by exactly the dividend it was owed.
- `decrypt-denied.txt`, `leak-check.txt`: a stranger could not open a contribution or a share, and no private amount was found in the clear.

| Item | Address |
|---|---|
| Launcher | `0x52FCa6628C47dbAF0C50185A4A240e7DB4929440` |
| Token | `0x467F2c16fBCC8bcc2DE4F520CA0f98E8f1037777` |
| Share token | `0x00138575fBBDA59a37EA129D7b8B15714385a093` |
| Pool | `0xA3bdF39C73ABA76327d8f05a3C5d01a0afB4cF35` |
| Dividend vault | `0x72343767c95605eFE08d308ce4c51C47FF33767D` |

What this does not show:

- **Who was priced out, to you.** The receipts show five claims. That one wallet lost is our own report, from the wallets' own checks.
- **Outside participants.** One operator, five scripted wallets, all ours, and not through the web app. One of them made both trades.
- **A finished version.** `price-v0.1.0` is a prototype. [Its limits](../../docs/price-limit.md#limits-of-this-version).
