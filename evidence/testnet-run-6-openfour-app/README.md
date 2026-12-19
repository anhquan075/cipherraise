# Run 6: the Four.meme target through the web app (our OpenFour fork, two wallets)

19 Dec 2026, BSC Testnet (chain 97). **This is our own fork of OpenFour with our own signer, not OpenFour's production deployment.** It is the same flow as [run 5](../testnet-run-5-openfour/README.md), but driven through the web app's own pages by `apps/web/e2e-live/openfour-flow.spec.ts` (Playwright with throwaway test wallets and an injected wallet shim), not by a script.

## What the test did

1. Wallet A (the deployer, which is also `Core.signer` on the fork) opened `/create?target=fourmeme`, pressed **Deploy on OpenFour fork** and landed on the new raise page. The page showed the Four.meme note and no Flap card.
2. A and B (a throwaway wallet) each deposited BNB into WBNB, wrapped into cWBNB and sent an encrypted contribution from the page. The page offered no "Mint test USD" button for WBNB.
3. After the deadline B pressed **Close and launch**. The page ran `close`, `finalize` (public decryption) and `finalizeUnwrap`, then stopped and showed the panel that asks for the signer's signature. The launch button stayed disabled.
4. The test ran `scripts/openfour-sign-launch.ts` with the deployer key (never printed) and pasted `createArgs` and the signature into the panel. B pressed **Launch on OpenFour**. The launcher created the token on the fork Core and bought with the whole total.
5. A and B each pressed **Claim share**; the test checked `claimed(address)` on chain for both.

## The raise that was hash-checked

| | |
|---|---|
| Launcher | `0x3141364e876a3af54548dfB2F2Cb39b4cc048261` (version `openfour-v1.0.0`, state 4, creator = the deployer) |
| Token | `0xa5846787D231a8002aaaa5629fFD3BF107a658f5` |
| Share token | `0x67876C23fB4833b8E0e17Afe8A00B6F44e2D38Fc` |
| Wallets | A `0xb892f92b1d9DC71Bcdca2F9C3342aabEd5e51A50`, B `0x9C1DD02F8649c7A32067106a9446cd09Ec9185c9` |

An agent review (a subagent with a fresh context, public reads only) listed every transaction from A and B in blocks 149405380 to 149405900: all 18 succeeded, none reverted.

| Step | Transaction | Block | Sender |
|---|---|---|---|
| create (factory) | `0xac6980a15b90c6db52efb90b04f387d12f52e8d35758ccc9413915ede6382ea6` | 149405393 | A |
| A contribution | `0x6dd81f82032fa9d340411d5a888764850c9fa04a017230b26524905079d9ae62` | 149405462 | A |
| B contribution | `0x994d75dc06d6b18f9abc67106a845bc9bb3850d1244bc9aed864b71019fc8d92` | 149405532 | B |
| close | `0x8af0cb9641d34f7784268caf44f361a0a1c57d35148d2e066f9148f3273aae27` | 149405804 | B |
| finalize | `0xeb67581560f88f45bf9e84969e0b7ca9f31510eec96a0a178e202689e508c9c5` | 149405823 | B |
| finalizeUnwrap (on cWBNB) | `0xdab4c4a5aea78286884b62896dc495f3a44641bcdac7e38386b143d5549e27df` | 149405841 | B |
| launch | `0xc9ed5c09120879c44bdd9a66f5ba038ad03ba850ae3ade2a9cb5fe04c5b10ee1` | 149405857 | B |
| claim (A) | `0xb08c62dcd67b01ea35957e6f9fb927f78136a7ab6ddbd85e4cf8cf92344f6bed` | 149405872 | A |
| claim (B) | `0x8541d5db97d6def56e8684afeda20edd8117cf6ef7f5e0b4daea75882987eeac` | 149405876 | B |

The review also read: 2 contributors, revealed total 0.006488 WBNB (public by design), reserved tokens 7.9796e27 of the 8e27 sale amount, `launch` gas 6,627,358.

## A repeat with the final code

After review fixes to the signing script (it now also checks that the launcher points at the fork Core and committed the template's preset hash) and to the page wording, the same test was run again and passed (raise `0xe11fB13134b48ef3aCB4762b4dA00F7BaC2e5e4f`, token `0xFbB2320fEe4A92e88429C2B38cAbF777ae67ACe8`). **Its transaction hashes were not recorded or reviewed.**

## What this does and does not show

- It shows the app can create an OpenFour raise, run every step, and launch once the signer's two values are pasted. The page never holds the signer's key.
- **The signer is ours.** On OpenFour's production Core the signature would come from OpenFour. Without a signer, no raise can launch; the abort path (`abortLaunch` after 24 hours) is unit-tested for this variant but was not run live.
- **Amounts are encrypted; addresses, timing and the revealed total are public.** No contribution amount is printed or committed (the two amounts live in a git-ignored file). The amount-leak scan was **not run**: its scanner refuses amounts this small, so no leak scan is claimed.
- The test wallets are throwaway keys with an injected wallet, not a real wallet extension, and no hosted app was used.
- The token stays on the curve: no pool at launch, no tax vault, no migration, as in run 5. Whether others buying the remaining curve would migrate it to a pool was not tested for a raise token.
