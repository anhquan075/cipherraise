---
phase: 7
title: "OpenFour adapter for Four.meme (optional)"
status: pending
priority: P3
effort: "5d (6-11 Jan), role X; only after a go on 5 Jan"
dependencies: [3]
---

# Phase 7: OpenFour adapter for Four.meme (optional)

## Overview

Reuse the same confidential raise in front of OpenFour, Four.meme's launch protocol: after the total is revealed, the raise creates a token on a forked OpenFour on BSC testnet and buys with the whole total, then pays shares the same way as in the Flap path. This phase exists to enter the Four.meme track at low extra cost. It runs only if the 5 Jan checkpoint says go.

Honest odds: seven entries were public on day 2 for two prizes, and one of them already has a working proof-based gate on its own hub. Our angle would be the only encrypted-amount raise, shared with a real Flap launch. Worth five days only if everything else is on schedule.

## Requirements

- Functional: a developer-owned OpenFour Registry and Core on BSC testnet, made with OpenFour's `developer/fork-deploy` (production registration is done by OpenFour after an audit and is closed to us).
- Functional: one preset registered on that fork (OpenFour's FairLaunch starter, unchanged, is enough).
- Functional: `OpenFourRaiseAdapter`: given a finalised raise and its quote funds, calls `createToken(createArgs, signature)` and then `buyByBudget` with the whole total, and hands the bought tokens to the same claim path.
- Functional: one script-driven run on testnet: contribute, reveal, create and buy on the fork, claim.
- Non-functional: the launcher's raise, reveal and claim code is not forked. The venue is chosen by an interface; Flap stays the default.
- Non-functional: everything simulated is labelled. The fork is ours; the signature that `createToken` needs comes from our own signer. The write-up says so and shows the path to production: OpenFour governance registers the preset after audit.

## Architecture

```
ConfidentialCrowdLauncher ── finalize ── quote funds
        │
        ├─ ILaunchVenue = FlapVenue (default)
        │      Portal.launchTaxTokenV2
        └─ ILaunchVenue = OpenFourRaiseAdapter
               Core.createToken(args, sig) ── Core.buyByBudget(token, total, ...)
               bought tokens ── same share payment as Phase 3 (wrapper or ledger)
```

Differences from the Flap path, to state in the write-up:

| | Flap | OpenFour fork |
|---|---|---|
| Where liquidity goes | A PancakeSwap V2 pool, at once | A bonding curve; migration to a pool comes later |
| Tokens for contributors | Reserved share of supply | Whatever the total buys on the curve |
| Integration level | Live testnet Portal | Our own fork of Registry and Core |

On Flap the launcher is created by the Portal, so the OpenFour venue cannot live in the same factory. The adapter path uses a second, plain factory that deploys the same launcher implementation with the OpenFour venue.

## Related Code Files

- Create: `contracts/src/venues/ILaunchVenue.sol`, `FlapVenue.sol` (extracted from Phase 3 code), `OpenFourRaiseAdapter.sol`
- Create: `contracts/src/StandaloneRaiseFactory.sol`
- Create: `contracts/test/unit/OpenFourVenue.t.sol`, `contracts/test/fork/OpenFourFork.t.sol`
- Create: `scripts/openfour-fork-deploy.md` (the exact commands run and the resulting addresses)
- Create: `evidence/testnet-run-openfour/*`
- Create: `docs/submission/fourmeme-track.md`

## Implementation Steps

1. **5 Jan, decision (X and Y).** Go only if: Phase 3's live run (including `CrowdTaxVault` & dual-chain fork suite) is done, Phase 4 (including Judge Sandbox) is on schedule, either two tracks per project are allowed or the team accepts filing a separate entry, and someone other than X can carry Phase 5's review and evidence run. This phase and Phase 5 fall on the same days; X cannot do both.<!-- Updated: Validation Session 1 - Removed parallel-project dependency from Phase 7 gate -->
2. **6 Jan.** Run OpenFour's fork deployment on BSC testnet; register the starter preset; create a token and buy by hand to learn the argument encoding and the signature format. (19 Dec: the fork deployment is done and its addresses are in `scripts/openfour-fork-deploy.md`. The starter presets are on it. A token was made by hand the same day with OpenFour's own smoke script (`bondingV1`, raise target 0.005 in WBNB): token `0xBf51c677db7A6DBf214062a949343304c94512da`, create tx `0xf76a8c98858d6483191b21d2b54b3afa52101eb03edea8a94b68ca113d52fc37`, one buy `0x17aa7ff90749acdf3493156670acd7e59a7ec990a3a490f39fb492d6b31b1a5b` sold it out and it migrated on its own. So the 7 Jan stop rule is cleared. This was the toolkit's script, not our code, so we have not yet produced the encoding or a signature ourselves; the adapter is still not written.)
3. **(19 Dec, started early, user approved a new launcher variant)** `contracts/src/adapters/OpenFourCrowdLauncher.sol` and its factory are written, unit-tested against a mock Core (84 non-fork tests green, 19 of them new) and reviewed by Opus; the review's findings are fixed. Checked on a fork of the real fork Core (a contract caller works) and then run live on 19 Dec: three wallets, one raise, the launcher created and bought the token on our fork Core, and every wallet claimed a share (`evidence/testnet-run-5-openfour`). That run used amounts far too small for the amount-leak scan, was script-driven (no app screens), and the signer is our own key; see its README. The frozen launcher was not edited.
3. **7-8 Jan.** Write the OpenFour adapter and its tests as separate contracts. The plan used to extract `ILaunchVenue` from the Phase 3 launch code here. That would change `ConfidentialCrowdLauncher.sol` after the 4 Jan contract freeze, so the source would no longer match the verified deployment the Flap and Zama evidence rests on. After 4 Jan this phase may add files under `contracts/src/adapters/` and may not edit the launcher, its factory or the vault.<!-- Updated: Red Team Session 2 - Phase 7 may not change frozen contracts -->
4. **(19 Dec, added at the user's request)** The web app has a Flap / Four.meme switch: `/create?target=fourmeme`, an OpenFour-aware raise page, and `scripts/openfour-sign-launch.ts` for the signer's values. Run 6 (`evidence/testnet-run-6-openfour-app`) ran the whole flow through the app's pages with test wallets; the signer is ours and the fork is ours.
6. **9 Jan.** (Already done on 19 Dec, see step 3.) Standalone factory; fork test; one script-driven run on testnet with three wallets.
5. **10-11 Jan.** Evidence folder, write-up with every simulated part labelled, tests listed, misuse risks, next milestone, prior work. Fill OpenFour's partner submission form.

## Success Criteria

- [x] Flap path tests still green after the venue extraction. (N/A as written, since there was no extraction: the frozen launcher and `src/flap` are untouched and a separate variant was added. The 65 other non-fork tests still pass, 84 with the 19 new ones (80 in `test/unit`, 4 gas tests).)
- [x] One raise on BSC testnet creates and buys a token on our OpenFour fork, and three wallets claim encrypted shares. (`evidence/testnet-run-5-openfour`, 19 Dec. The token stays in Trading on the curve, with about 0.25% of the sale unsold and no migration. Script-driven, our own fork and signer, tiny amounts; see its README for what it does not show.)
- [x] Write-up lists what is real, what is a fork and what is simulated. (`docs/submission/fourmeme-track.md`, a draft for the owner.)
- [ ] Partner form submitted.

## Risk Assessment

| Risk | Signal | Response |
|---|---|---|
| The fork deployment or the create signature takes longer than a day | 7 Jan and no hand-made token on the fork | Stop the phase. No partial entry |
| The venue extraction breaks the Flap path close to the evidence run | Flap tests red on 8 Jan | Revert the extraction; the Flap entry is worth more than this one |
| The track rewards direct integration, which nobody can do | Judges' comments, track updates | Say plainly that production registration is governance-only and show the exact steps that would follow an audit |
| This phase takes X away from hardening | Phase 5 review slips | Phase 5 has priority; the phase is dropped, not squeezed |

Rollback: delete the venue branch. Nothing else depends on this phase.
