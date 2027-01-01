# Run 28: our preset validator refuses a token whose modules disagree

Recorded 1 Jan 2027 on BSC Testnet (chain 97) by `scripts/openfour-run.ts` in `sealed` mode, on the `openfour-v1.5.0` factory `0xbeB29cf3256A3E0E54ac455C6F9F9CF5F53f0203`. The venue is **our own fork of OpenFour's Core** ([details](../../scripts/openfour-fork-deploy.md)), not Four.meme production.

Before this run the operator [deployed the validator](https://testnet.bscscan.com/tx/0x4f8a2c952018ebf7d052ee4cca8a48a908f2accf72999ac04f48e4fc0097c647) and [put it in preset `20261222`](https://testnet.bscscan.com/tx/0x6097266c4d8fcdcdc40b815e9dd825fdbda893d3f9b9dd8c2d3fa2e8c08a72ed), which until then used Bonding V1's own validator. Nothing else in the preset changed. The validator's [source](https://repo.sourcify.dev/97/0xDC9A70c9E379780349C9652aD4207FC394Ff756A) is an exact match on Sourcify.

What happened, in order:

1. The operator [created](https://testnet.bscscan.com/tx/0x6872ffb2e1bc16c6ea87634c24e3491036e8367974cfcb96e20b7f3220c136d5) a raise that needs three wallets. Three wallets contributed encrypted amounts, and the raise was [closed](https://testnet.bscscan.com/tx/0xea285a72dc4f46bd588914de4b97fc70f3670feb1fb09569e6db0a24bdc58563) and its total [published](https://testnet.bscscan.com/tx/0x305fa6a89c9dd3ccbef2b1f51dc5523e15bbc07f41cf1468871c32801a152de4).
2. wallet1 sent [`launch`](https://testnet.bscscan.com/tx/0x12c5b10ea2cb8d962dbca4942ee6869186a1e7795f5a40e9ddd0a40542b529d2). Core asked the new validator, which accepted the token, because both modules name this raise. Core then created the token, sold the whole curve to the launcher and moved the rest to a PancakeSwap pool.
3. The operator [created a second token](https://testnet.bscscan.com/tx/0xec557f32339998e4f32c72f5cc69c443cbeca95d62175ce8b506759b03218286) for the same raise and left its curve open. The validator accepted that too.
4. The operator sent the same kind of token again, but with a custom-data module that names a different real raise, the one from [Run 25](../testnet-run-25-mainnet-supply/). **[Core refused to create it](https://testnet.bscscan.com/tx/0xf229097d737925eb1f2fcf33160c61030a27494038ebfd7f438e9419a54b2c79).** Replaying that call gives the validator's reason, `DifferentRaises`, with the two raises.
5. An outside wallet tried to [buy](https://testnet.bscscan.com/tx/0xa8d385b8890b224bc7ffcf2fd29f921e142f04836759237824cfa9e217db2a3c) on the open curve. The trade module refused it, as before.
6. Each contributor claimed its shares and its part of the unused quote and checked both privately.

`transactions.md` lists every transaction. The checks are in `modules-checked.txt`, `shares-checked.txt`, `leftover-checked.txt`, `decrypt-denied.txt` and `gas-and-logs.txt`.

| Item | Address |
|---|---|
| Preset validator | `0xDC9A70c9E379780349C9652aD4207FC394Ff756A` |
| Launcher | `0xc156b54b8f93A7d2be3931C42B946eb15242B4C9` |
| Token | `0xce458A71bF7CF21Ef4b54985744c1ee5A34C9229` |
| Share token | `0x136c22c9c775b74a82AeB3198FD34eF23bFC02FB` |
| Second token, open curve | `0x9A679D8D93E745DBFf8E07Ae1dA24E3AAABE3375` |
| Outside buyer | `0x58FC370A380e68640A12d616dFEb4baB1C81dF4C` |

What this does not show:

- **Not Four.meme production.** The operator owns this Registry and signs for this Core. Four.meme has not reviewed the validator.
- **It does not check who creates the token.** Core does not tell a validator that. Step 3 shows it: the operator, not the raise, created a valid second token. Only the raise may buy it.
- **No amount-leak scan.** The scan refuses amounts this small.
- **One operator, scripted wallets.** All of them are ours. Not through the web app, and not outside participants.
