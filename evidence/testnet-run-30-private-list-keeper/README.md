# Run 30: a private-list raise, closed and launched by the hosted keeper

Recorded 2 Jan 2027 on BSC Testnet (chain 97) by `scripts/evidence-run.ts` in `whitelist` mode, on the private-list factory `0x073f953F9064d3630878520037A9Dc2F50aDA983`. [The raise on the site](https://cipherraise.vercel.app/raise/0x89AEb5543e45e624AA56D3fFF07256cA65964d4C). It repeats [Run 29](../testnet-run-29-private-list/), except that the script sent nothing between the last contribution and the launch.

What happened, in order:

1. Five wallets [joined](https://testnet.bscscan.com/tx/0xe9f8ac6b6bba0cb34074913f1aa784e4c9205e65a2bcf62d851d164fe03475c3) from a list of eight members and contributed. The raise needed three.
2. The sale ended. [Our hosted keeper](../../docs/keeper.md#the-hosted-keeper-supabase), `0x3EEcD6d36Ab9027e880bEE46B854bb8df6398E0A`, found the raise by itself and sent every step:

| Step | After the sale ended |
|---|---|
| [`close`](https://testnet.bscscan.com/tx/0x9d77d6176e9fb9880c85af98ec9768002f9babfee21ecefec0f4a151cea0e266) | 42 seconds |
| [`finalize`](https://testnet.bscscan.com/tx/0x4baed2f7cbff2113d65d6085e770e04b89b04f699ce1bb293808f7cdee3c799c) | 50 seconds |
| [`finalizeUnwrap`](https://testnet.bscscan.com/tx/0x493ebe42173442ed3333cd9a84a5833632c26437b1b78a5d004b96dab486358d) | 61 seconds |
| [`launch`](https://testnet.bscscan.com/tx/0x3882db6b27503ea0d89b48e11bdd0aaee733662ac598d35714af5e655ae191e4) | 103 seconds |

3. All five wallets claimed their shares. One bought and sold the token, [`syncRevenue`](https://testnet.bscscan.com/tx/0xd231ce805da11e4518f0ff91c40c49c4058d99f9649317c4a0e021d4b422de1b) moved the trading tax into the dividend vault, and all five claimed a dividend.

`transactions.md` lists every transaction. The files with the checks are the same as in Run 29, and all of them passed.

| Item | Address |
|---|---|
| Launcher | `0x89AEb5543e45e624AA56D3fFF07256cA65964d4C` |
| Token | `0x40A49564cf12076eEAcF304AA9883f5988b17777` |
| Share token | `0x8ECC2F3bb39cdfadc1F376D3a5A3d67D15A34101` |
| Pool | `0x5CbfE5c552329C2fcAF388f1Cc7FDa0BaC4867D0` |
| Dividend vault | `0x9841E4DC1694074f830851325D5B5606bAc66eF4` |

What this does not show:

- **Hidden members.** One operator made all eight members and paid the gas of all five wallets.
- **The web app.** The wallets ran from a script.
- **A keeper that never stops.** This is one raise. If the keeper is down, anybody can press each step on the raise page.
