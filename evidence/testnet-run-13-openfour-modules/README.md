# Run 13: a raise that launched with our own OpenFour modules (script-driven, three wallets)

Recorded 22 Dec 2026 on BSC Testnet (chain 97) by `scripts/openfour-run.ts` in `sealed` mode, on the `openfour-v1.4.0` factory `0xe3BdF68E053C05858835A405abC84284975568B9`. The venue is **our own fork of OpenFour's Core** ([details](../../scripts/openfour-fork-deploy.md)), not Four.meme production.

What happened, in order:

1. The fork operator registered two modules and a preset that uses them: [trade module](https://testnet.bscscan.com/tx/0xccad2d280afc0f79d1a25b5855e9440b0895c03b60afd724b7f657fade375998), [custom-data module](https://testnet.bscscan.com/tx/0x5eed240d98ec6127201afafcd0532922963d7d030847dd18a29665464189885b), [preset](https://testnet.bscscan.com/tx/0xc3e2a4c4c9e6db64be5380de3032167afaf6e9a07f6e45c45401fb75d3bd4c01).
2. The operator created a raise that needs three wallets. The raise committed to module settings that name its own launcher, whose address follows from the factory's nonce.
3. Three wallets contributed encrypted amounts. After the close, only the wallet count was opened first. It met the minimum, and then the total was opened.
4. wallet1 sent [`launch`](https://testnet.bscscan.com/tx/0xeae75176c5fff6d619ca479c1d6ac03b1d62b9d7aa7d01faf0eda5184758f5e2). In that transaction Core created the token with both modules, asked the trade module about the launcher's buy, sold the whole curve, reported the trade and the migration to the custom-data module, and moved the token to a [PancakeSwap pool](https://testnet.bscscan.com/address/0x0A144b57e9313fC381fD8b86623b00c94cE8F630) with liquidity.
5. The operator created a [second token](https://testnet.bscscan.com/tx/0xb0b74f570c38dafb2c46c58d8c4e6de7048f1df04770aabe6fa07254b071d178) on the same preset, linked to the same launcher, and left its curve open. An outside wallet sent a [buy](https://testnet.bscscan.com/tx/0xc9444d6611f633fcedf516a7a382262de7e156e7117d5c5f83025dbac72f8146). **Core refused it.** The wallet kept its money and paid only gas.
6. Each contributor claimed its shares and its part of the unused quote and checked both privately (`shares-checked.txt`, `leftover-checked.txt`).

`modules-checked.txt` lists each module check. `transactions.md` lists every transaction. `refused` marks the one that was meant to fail.

| Item | Address |
|---|---|
| Launcher | `0x841425Bcec088Fb9aE4011D407BfA5dA880DAf57` |
| Token | `0x2093d2896dF9dF00D519fcaBe49A588e5942bFF5` |
| Share token | `0x8178D4cB2d85C5B5C36Ac8DAdD4De8191Ef8fAA6` |
| Second token, open curve | `0x57b31eCF283454c45e6f131B6B619D676Dc1a1c3` |
| Outside buyer | `0x690abD9db5bCEE500a666ee2729B0a42D7Ff271E` |

What this does not show:

- **Not Four.meme production.** The operator owns this Registry and signs for this Core.
- **The refusal is on the second token.** `launch()` creates and sells out the raise's token in one transaction, so there is no moment when an outsider could buy it. The module matters for a token whose curve stays open.
- **The launcher's side of the comparison is simulated.** Two simulated buys that differ only in the sender gave opposite answers: the outsider refused, the launcher accepted. The launcher's real buy is the one in step 4.
- **The reason is not in the failed transaction.** This Core answers with `CoreErrTradeRejected`. Our module's own answer, `OnlyLinkedLauncher`, was read from the module.
- **No amount-leak scan.** The scan refuses amounts this small. A stranger's attempts to decrypt a contribution and a share were refused (`decrypt-denied.txt`).
- **One operator, scripted wallets.** Not through the web app.
