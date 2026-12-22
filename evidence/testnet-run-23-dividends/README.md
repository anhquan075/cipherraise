# Run 23: from contribution to dividend

Recorded 22 Dec 2026 on BSC Testnet (chain 97) by `scripts/evidence-run.ts` in `dividends` mode, on the `v3.3.0` factory `0xb482E57d49991891b1fc01f4060D0474d13c1Ce0`.

What happened, in order:

1. Five wallets contributed encrypted amounts to a raise that needed three.
2. [`close`](https://testnet.bscscan.com/tx/0xf9d56d4353399114e0408dc497ed81c9c4e43ad46952b211508437bb508239f4) compared the total and the wallet count with their minimums while encrypted, and [`finalize`](https://testnet.bscscan.com/tx/0x5ed940e0e5319e85b61ffdfa741286ef4c2176100686f1b92c10746639edf9a8) published the total.
3. [`launch`](https://testnet.bscscan.com/tx/0xe74e58e0606c4b33eeb3f3ced14c0320b24c42f3b75c18ae4e78000751c2a2f5) created the token and its pool through Flap's Portal. All five wallets claimed their shares.
4. Wallet 4 [bought](https://testnet.bscscan.com/tx/0x700b7386a641929e20adee6c5da6ea241bd7f0e6b1ed44678ca45943f6240f09) and [sold](https://testnet.bscscan.com/tx/0x1075832963cdf8647286782e07ed19d50c65d3b6dabca1f4a4436dec94f10f7c) the token on its pool. [`syncRevenue`](https://testnet.bscscan.com/tx/0x132a665d5ef22b75d944980a1ae44c86cb60e451264ef82e87905ecc74be9d55) moved the trading tax into the dividend vault and encrypted it.
5. All five wallets claimed a dividend. Wallet 2 signed a message, and [wallet 1 sent the claim and paid the gas](https://testnet.bscscan.com/tx/0x32dcc754a462c11e0f087e8d308fc8c5de37eea13d5c66b5aa9f7b16c5adb0b0).

`transactions.md` lists every transaction.

The wallets' own checks, as yes or no:

- `shares-checked.txt`: each wallet holds exactly its part of the token.
- `dividends-checked.txt`: each wallet's cUSD went up by exactly its dividend, and only that wallet, among the five and the public, may open its dividend record.
- `count-sealed.txt`, `decrypt-denied.txt`, `leak-check.txt`: Zama refused to open the wallet count, a stranger could not open a contribution or a share, and no private amount was found in the clear.

| Item | Address |
|---|---|
| Launcher | `0x652a9fE9Fc2e6262dd43AEA63d8702E7fD230ACA` |
| Token | `0x7eedc7d0Ff112Fe2D076FF1D00d59cE127F67777` |
| Share token | `0x180Ea23dC349bE637Ae825876c9D677E72dB1631` |
| Pool | `0xd8E03BF6b5F1e3D427FF899B1434B284653A3DfF` |
| Dividend vault | `0x036298381F9b7c07e60C9873F83A5D596EbC894c` |

What this does not show:

- **Amounts, to you.** The receipts show that claims happened, not how much was paid. The checks above are the wallets' own.
- **Outside trading.** One of our own wallets made both trades.
- **One operator, scripted wallets.** All of them are ours. Not through the web app, and not outside participants.
