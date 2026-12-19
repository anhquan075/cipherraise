# Run 5: a raise that creates and buys a token on our OpenFour fork (script-driven, three wallets)

Recorded 19 Dec 2026 on BSC Testnet (chain 97) by `scripts/openfour-run.ts`. The venue is **our own fork of OpenFour's Core**, made with OpenFour's toolkit (`scripts/openfour-fork-deploy.md`). It is not OpenFour's production deployment, and OpenFour has not seen or approved this.

What happened, in order:

1. The deployer (`0xb892…1A50`, key from the environment, never written to a file) created a raise from the OpenFour launcher factory (`create`). The raise fixes the token it will launch: the bondingV1 preset, max supply, sale amount, token URI and a hash of the six preset parameter blobs.
2. Three fresh wallets each deposited WBNB, wrapped it into cWBNB, and contributed an encrypted amount (3-minute sale). Every wallet wrapped the same amount, the wallet limit, so a public wrap says nothing about a contribution.
3. After the deadline the deployer closed the raise, the total was publicly decrypted (and checked to equal the sum of the contributions), `finalize` and `finalizeUnwrap` ran.
4. **wallet1, not the deployer, sent `launch(createArgs, signature)`.** The deployer is `Core.signer` on the fork, so it signed the `createToken` arguments for the launcher as the caller. The launcher checked the arguments against what the raise committed to, created the token on the fork Core as its creator, and bought with the whole revealed total in the same transaction.
5. Each wallet called `claimTo` for itself and then decrypted its own share. Each share equalled `floor(contribution × reserved units ÷ total)` and was above zero. Only yes or no was recorded (`shares-checked.txt`).

| Item | Address |
|---|---|
| Launcher | `0x42EDA21cC9ecAC7CAe9d1fF5c0F034C48fe38F17` |
| Token (on the fork Core) | `0xeDc915f3349228fAC5c2D227D731190727aFA530` |
| Share token (`cCROF`) | `0x5Ab57339A4bf87D80C9fb17DB20e39d0d67C2955` |
| Factory | `0x435F0FD04AB2eBd785F295F7C6ED2D932EeFCdF4` |
| Fork Core | `0x4C4ED54F3c9277d7284b115F42E02C4427B02999` |

What this does not show:
- **Not OpenFour's production.** The signature that `createToken` needs came from our own key. On OpenFour's production Core it would have to come from OpenFour.
- **No amount-leak scan.** `scripts/check-no-amount-leak.ts` refuses amounts under 1,000,000 base units (1 WBNB) because a smaller number matches too much by chance. Each contribution was under 0.001 WBNB (every wallet wrapped 0.002), because the deployer holds little testnet BNB, so the scan was not run. The contribution source is identical to the Flap launcher's (the compiled bytecode differs), and the earlier runs did scan that launcher; this run adds no evidence for it.
- **Not through the web app.** The app has no OpenFour screens. The wallets are script-held keys.
- **No tax, no pool, no sell-out.** The bonding preset has no tax vault. The launcher bought about 99.75% of the sale amount; the token is still in the Trading phase on OpenFour's curve and nothing migrated. `Core` takes about 1% fee out of the buy budget, so a signed `raiseAmount` equal to the total (the launcher requires at least the total) can never be reached. A sell-out, as with the hand-made token in `scripts/openfour-fork-deploy.md`, would need `raiseAmount` of about 0.99 × the total, which the launcher's check does not allow. That is a design choice to revisit, not a bug in this run.
- Leftover cWBNB in each wallet (wrapped minus contributed) was not unwrapped.

| File | Content |
|---|---|
| `addresses.json` | factory, Core, launcher, token, share token, the three wallets |
| `transactions.json`, `transactions.md` | every transaction the run sent, with the sender |
| `shares-checked.txt` | yes or no per wallet |
| `run.json` | settings of the run |
