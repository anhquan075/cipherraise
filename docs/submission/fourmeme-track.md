# CipherRaise: Four.meme track write-up (draft)

Status: **draft for the owner to review and edit.** Every claim points to a file, a transaction or a test in this repository. Anything marked **[owner]** needs a person. Nothing here has been submitted, OpenFour has not seen this, and **the integration runs on our own fork of OpenFour, not on OpenFour's production deployment.**

CipherRaise is a confidential crowd-raise launcher. Contribution amounts are encrypted with Zama FHE; the contract reveals only the total, then launches. For this track the launch goes to OpenFour: the launcher creates a token on our fork of OpenFour's `Core` and buys with the whole revealed total. It hides amounts, not addresses.

## What is real, what is a fork, what is simulated

| Part | Status |
|---|---|
| OpenFour contracts | **A fork we deployed** with OpenFour's own toolkit (`developer/fork-deploy`, public repo `four-meme-community/openfour-docs`), by our deployer on BSC testnet (chain 97). Registry `0xcEFf50BBFba6735D879dC76B52931dF4d2b21F50`, Core `0x4C4ED54F3c9277d7284b115F42E02C4427B02999`. Commands and addresses: [`scripts/openfour-fork-deploy.md`](../../scripts/openfour-fork-deploy.md). OpenFour's plan says production registration is done by OpenFour after an audit; we have not tried to register anything there. |
| The signature `createToken` needs | **Ours.** On the fork, `Core.signer` is our deployer. On OpenFour's production Core it would be OpenFour's. Without it, no launcher can create a token. |
| Confidential raise (contribute, close, reveal, unwrap, claim, refund) | **Real, on Zama's live BSC testnet coprocessor.** The code is copied unchanged from the Flap launcher, but it is a separately compiled contract with a different `initialize` and `launch`. Run 5 exercised contribute to claim. Refund and `abortLaunch` of this variant ran only in unit tests. |
| The launcher variant | **Real, new code**: [`OpenFourCrowdLauncher`](../../contracts/src/adapters/OpenFourCrowdLauncher.sol) and its [factory](../../contracts/src/adapters/OpenFourCrowdLauncherFactory.sol). The factory is `0x435F0FD04AB2eBd785F295F7C6ED2D932EeFCdF4`, the implementation `0xAC655E6c80157561ec5BbC1337aC5f4bCcE5Acb4` and run 5's launcher clone `0x42EDA21cC9ecAC7CAe9d1fF5c0F034C48fe38F17`. The deployed Flap launcher is frozen and untouched. |
| The token and its curve | OpenFour's bonding preset (`bondingV1`) on the fork. Token `0xeDc915f3349228fAC5c2D227D731190727aFA530`. |
| Tax and dividends | **Not in this path.** The bonding preset has no tax vault. |
| Web app | **A Four.meme target in the app** (19 Dec): `/create` has a switch between Flap and Four.meme (OpenFour fork), and the raise page runs every step; at launch it asks for the Core signer's `createArgs` and signature, made by `scripts/openfour-sign-launch.ts`. Run 6 drove this through the app's pages with test wallets and an injected wallet shim, not a real wallet extension and not a hosted app. |

## What ran

- [Run 6](../../evidence/testnet-run-6-openfour-app/README.md): the same flow through the web app's own pages (Playwright, two throwaway wallets): create from the Four.meme form, contribute, close, finalize, unwrap, a launch with the signer's pasted signature, claims. Hashes checked by an agent review; a repeat with the final code passed, its hashes not recorded.
- [Run 5](../../evidence/testnet-run-5-openfour/README.md): one raise, three fresh wallets, encrypted contributions, close, public decrypt of the total, unwrap. **wallet1 (not the creator) sent `launch`**; the launcher created the token on the fork Core as its creator and bought with the whole total in the same transaction. Each wallet then claimed an encrypted share, decrypted its own, and it equalled `floor(contribution x reserved units / total)`. Every hash is in `transactions.md`.
- A Foundry fork test against the real fork Core (`contracts/test/fork/OpenFourFork.t.sol`) showed before the live run that a contract can be the caller of `createToken`.
- 19 unit tests against a mock Core (`contracts/test/unit/OpenFourLauncher.t.sol`); 84 non-fork tests pass in total (80 in `test/unit`, 4 gas tests).

## How the launcher keeps the token what the raise promised

`launch(createArgs, signature)` is open to anyone, but the arguments are fixed at creation of the raise: the preset, max supply, sale amount, token URI and an optional hash of the six preset parameter blobs. Name, symbol and quote asset must match; fee, presale, partner and anti-sniper must be off; `raiseAmount` must be between 1x and 2x the total. The signature holder cannot change the preset, supply, sale amount, token URI, name, symbol or quote asset, nor the six preset blobs if the creator committed their hash (run 5 did; an empty hash accepts any blobs). It still chooses `raiseAmount` (1x to 2x the total, which changes how many tokens the total buys), the salt and the timing, and anyone holding a valid signature can send it. Quote sent to the launcher from outside cannot block a launch (the review found that hole; it is closed and tested).

## Differences from the Flap path (stated, not hidden)

- Tokens for contributors are **whatever the total buys on the curve**, not a reserved share of supply. The creator tranche, if any, is a share of what the buy returned.
- There is no pool at launch. The token is on OpenFour's curve; in run 5 it stayed in the Trading phase with about 0.25% of the sale amount unsold and **nothing migrated**. `Core` takes about 1% fee out of the buy budget, so a signed `raiseAmount` equal to the total cannot be reached. A sell-out would need `raiseAmount` of about 0.99 x the total, which the launcher's check does not allow. That is a design choice not taken.
- Launchers are minimal-proxy clones and cannot be upgraded.
- Up to 0.1% of the total may stay unspent in the launcher; there is no sweep.

## Judge guide: criteria, evidence, limit

The five criteria and weights (privacy and threat model 30%, ecosystem fit 25%, innovation 20%, execution 15%, UX 10%) are the ones our research notes recorded from the track page and marked provisional on 18 Dec. Check them against the current track page.

| Criterion | Evidence | Limit that applies |
|---|---|---|
| Privacy and threat model | [`docs/threat-model.md`](../threat-model.md), [`docs/limits.md`](../limits.md); contribution and claim amounts are encrypted with Zama FHE, the total is revealed at the close | Addresses and timing are public; the total is public even for a failed raise; an auditor, if named, reads every contribution. The amount-leak scan was not run on runs 5 and 6 (amounts below its minimum) |
| Ecosystem fit | The launcher creates the token through OpenFour's own Core and bonding preset on our fork ([What ran](#what-ran)) | It is our fork with our signer, not OpenFour's production Core; no pool and no tax vault at launch; the raise buys on the curve (about 99.75% of the sale amount) and does not sell it out, so nothing migrates to a pool |
| Innovation | A confidential raise in front of a bonding-curve launch: the same encrypted contribution flow as the Flap launcher, with a separate launcher variant | Our research notes (16 and 18 Dec, from HackQuest pages) list at least eight other entries for this track. Several have native OpenFour modules already live, and one (Duga Confidential) also uses Zama FHE. We have not checked those entries ourselves. The encryption code is reused from the Flap launcher |
| Execution | [Run 5](../../evidence/testnet-run-5-openfour/README.md) (script) and [run 6](../../evidence/testnet-run-6-openfour-app/README.md) (through the app); 19 unit tests with a mock Core and a fork test | Testnet only, a fork, test wallets and a local build; refund and abort of this variant are unit-tested only; no third-party audit |
| UX | The `/create` switch between Flap and Four.meme and the raise page, which runs every step | At launch the page asks someone with the Core signer's key to paste `createArgs` and a signature; no real wallet extension or hosted-app run yet |

## Misuse risks and limits

- **Whoever holds Core's signature decides whether a raise launches.** If the signer never signs, anyone can call `abortLaunch` once 24 hours have passed since the reveal, and then each contributor calls `refund`. Neither happens by itself. Funds are safe; the launch is not guaranteed.
- A real `Core` might behave differently from the fork on creator rewards or founder fees sent to the launcher, which has no sweep. Not tested.
- Amounts are hidden, addresses are not. The amount-leak scan was **not run** on run 5: its amounts were below the scanner's 1 WBNB minimum, because the deployer holds little testnet BNB.
- No third-party audit. The launcher variant had an agent review (a subagent with a fresh context); that is not an independent audit.

## Next milestone

OpenFour governance registers a preset after an audit; the signature then comes from OpenFour's own signer, and the launcher would need an agreed signing flow with OpenFour. Until then this is a working prototype on a fork. **[owner]** fill OpenFour's partner submission form; the form's questions have not been read.

## Prior work

The confidential launcher, its Flap integration, the refund and abort paths and the evidence runs are described in [`flap-track.md`](flap-track.md) and [`zama-track.md`](zama-track.md).
