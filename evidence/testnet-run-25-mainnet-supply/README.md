# Run 25: an OpenFour raise with the supply Four.meme's mainnet accepts

Recorded 24 to 25 Dec 2026 on BSC Testnet (chain 97) by `scripts/openfour-run.ts` in `sealed` mode, on the `openfour-v1.5.0` factory `0xbeB29cf3256A3E0E54ac455C6F9F9CF5F53f0203`. The venue is **our own fork of OpenFour's Core** ([details](../../scripts/openfour-fork-deploy.md)), not Four.meme production.

Earlier OpenFour raises sold 8 billion of 10 billion tokens. Testnet allows that, but Four.meme's mainnet Bonding V1 sells at most 1 billion. This run is the first on chain with the new supply: **800 million for sale of 1 billion**.

What happened, in order:

1. The operator [created](https://testnet.bscscan.com/tx/0xe2af9f796d0036b821a441962afa27fc015927d7a9add6cfdd3ff0a57b7814dc) a raise that needs three wallets, on preset `20261222`, which uses our two modules.
2. Three wallets contributed encrypted amounts, and [`close`](https://testnet.bscscan.com/tx/0x94953692fec39869d64537b9bd0806fa0ca734b678223f803ef934bb0566ea8c) compared both minimums while encrypted (24 Dec, 13:14 UTC).
3. **The raise then waited for Zama's testnet service**, which was not opening new values. Nothing was lost. [`finalize`](https://testnet.bscscan.com/tx/0xacdec0ebebe2536a8ea797155a83ab61e4cb89e60f780f0ea2c1499666925a44) published the total about six hours later. The script was stopped after that and resumed the next morning.
4. wallet1 sent [`launch`](https://testnet.bscscan.com/tx/0xe4066a60360a75b9744062ceb08f3dd138b82691c7ab22e67523d371064936fe). In that transaction Core created the token with both modules, sold the whole curve to the launcher and moved the other 200 million tokens to a PancakeSwap pool.
5. The operator created a second token on the same preset, linked to the same launcher, and left its curve open. An outside wallet sent a [`buy`](https://testnet.bscscan.com/tx/0xd8750afe1802ac41c41f0d2bb12a2388c445191e9ce54e269c798950a4467661). **Core refused it.** The wallet kept its money and paid only gas.
6. Each contributor claimed its shares and its part of the unused quote and checked both privately.

`transactions.md` lists every transaction. The wallets' own checks are in `leftover-checked.txt`, `modules-checked.txt` and `shares-checked.txt`. A stranger's refused attempts to decrypt are in `decrypt-denied.txt`.

| Item | Address |
|---|---|
| Launcher | `0x98118371cFDdF796f30F9571d123E8a9b4B9d393` |
| Token, total supply 1,000,000,000 | `0x2f3FC3c6761708E73CA173423A41a269A4cd5d66` |
| PancakeSwap pool | `0xcf598f9919c47A92ea88Fd9e9D88C01d277e7023` |
| Share token | `0xdC533B00Bf9684B709BdF27F23a10Aa92f46789A` |
| Second token, open curve | `0x0d1bc546d712E864290009E15A4Fe0eBffC2d59C` |
| Outside buyer | `0xA77217DBA3AE2788Faf793e71F17a4E357ca82E7` |

What this does not show:

- **Not Four.meme production.** The operator owns this Registry and signs for this Core. That mainnet's Bonding V1 accepts this supply was tested only in a [local copy of mainnet](../../contracts/test/fork/OpenFourOfficialCore.fork.t.sol).
- **The refusal is on the second token.** `launch()` creates and sells out the raise's token in one transaction, so there is no moment when an outsider could buy it.
- **No amount-leak scan.** The scan refuses amounts this small.
- **One operator, scripted wallets.** All of them are ours. Not through the web app, and not outside participants.
