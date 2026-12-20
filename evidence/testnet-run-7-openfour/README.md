# Run 7: a sell-out raise on our OpenFour fork, with the unspent quote returned (script-driven, three wallets)

Recorded 20 Dec 2026 on BSC Testnet (chain 97) by `scripts/openfour-run.ts`, on the `openfour-v1.1.0` launcher factory `0x4F9f6ed703e94b90b1b1D8235E72e2256c95e962`. The venue is **our own fork of OpenFour's Core** (`scripts/openfour-fork-deploy.md`), not OpenFour's production deployment.

What happened, in order:

1. The deployer created a raise from the new factory. Three fresh wallets each wrapped the same amount of WBNB into cWBNB and contributed an encrypted amount (3-minute sale).
2. The deployer closed the raise; the total was publicly decrypted and `finalize` and `finalizeUnwrap` ran.
3. wallet1 sent `launch(createArgs, signature)`. The deployer, as `Core.signer` on the fork, signed `createToken` with `raiseAmount` at 98.9% of the revealed total. The launcher bought the **whole sale amount** (`reservedTokens` equals `saleAmount`, 8e27) with the total, so the curve sold out. `Core` handed back the unspent quote: `leftoverWei` 20,625,000,000,002 wei, which is 20 cWBNB units of the 1,875-unit total, held by the launcher as encrypted quote.
4. Each wallet called `claimTo` for its token share and then `claimLeftoverTo` for its part of the returned quote. Each wallet decrypted its own results: the share equalled `floor(contribution x reserved units / total)` (`shares-checked.txt`) and the cWBNB balance equalled wrapped less contributed plus `floor(contribution x leftover units / total)` (`leftover-checked.txt`). Only yes or no was recorded.

| Item | Address |
|---|---|
| Launcher | `0x5358B50B6cC1448A979932B2472091Bc3AF5f26C` |
| Token (on the fork Core) | `0x65c2dBf446Ecf2893Aa795cD339D8eC04c3FF5Ff` |
| Share token | `0xF126e763D47B2f488B8161Dd840bE7569692d422` |
| Factory | `0x4F9f6ed703e94b90b1b1D8235E72e2256c95e962` |
| Fork Core | `0x4C4ED54F3c9277d7284b115F42E02C4427B02999` |

Every transaction hash is in `transactions.md`.

What this does not show:
- **Not OpenFour's production.** The signature came from our own key.
- **Migration is not asserted.** The launcher checks that the buy sold the curve out; whether the token then migrated to a pool is inferred from the sell-out (OpenFour's hand-made token migrated on its sell-out and the buy emitted the longer log set), not read from Core.
- **No amount-leak scan.** `scripts/check-no-amount-leak.ts` refuses amounts under 1 WBNB ("too small for a meaningful scan"), and each contribution here was under 0.001 WBNB. The publicly visible figures are the total and the leftover (`leftoverUnits` 20 of 1,875), which are public by design; the per-wallet amounts are not written to any committed file.
- **Not through the web app.** The wallets are script-held keys.
- **Thin margin.** On this Core, 99.00% of the budget sold out and 99.05% did not; the signer used 98.9%.
