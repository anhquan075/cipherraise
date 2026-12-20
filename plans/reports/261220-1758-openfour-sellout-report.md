# OpenFour launcher: sell out the curve, return the leftover (report)

## Outcome

The launch in `OpenFourCrowdLauncher` now has to sell the curve out. The quote `Core` hands back is returned to contributors, encrypted and pro rata. The version string is now `openfour-v1.1.0`.

- The fork test passes against the real fork Core. With `raiseAmount` at 99% of the total, the launcher received the whole `saleAmount` (8e27). The leftover was 40000000000004 wei: 40 cQuote units, plus 4 wei of WBNB dust that stays in the launcher. Alice, Bob and Carol got the right token shares and leftover claims (20, 12 and 8 units).
- All 92 non-fork tests pass, 23 of them in `OpenFourLauncher.t.sol`.
- The launcher's runtime size is 20,456 B, which leaves 4,120 B under the 24,576 B limit.
- Nothing was deployed, broadcast or committed.

## Measured threshold (Foundry fork of Core `0x4C4E…2999`)

| raiseAmount / budget | Budgets tried (WBNB) | Result |
|---|---|---|
| 98.90%, 99.00% | 0.0013, 0.004, 0.04 | Sold out (46 logs). Spent R minus 2 to 4 wei; the rest was refunded. |
| 99.05%, 99.10%, 99.15%, 99.19% | 0.004, 0.04 | Not sold out (26 logs). The whole budget was spent and about 99.98% of the sale amount was bought. |

The threshold lies between 99.00% and 99.05%. I kept `MAX_RAISE_BPS = 9900` because that value was measured safe, but it has almost no margin. The scratch test has been deleted.

## Changes

### `contracts/src/adapters/OpenFourCrowdLauncher.sol`

- **Raise band.** `MAX_UNSPENT_BPS`, `MAX_RAISE_MULTIPLE`, `TooMuchQuoteUnspent` and `NothingBought` are gone. They are replaced by `MAX_RAISE_BPS = 9900` and `MIN_RAISE_BPS = 9000`. `raiseAmount` must lie between `quoteWei*9000/10000` and `quoteWei*9900/10000`.
- **Sell-out check.** A new `_buy` function measures both the quote spent and the tokens bought as changes in the launcher's own balance. Before, `bought` was the raw balance. `launch` reverts with `CurveNotSoldOut(bought, saleAmount)` when `bought < saleAmount`.
- **Leftover wrap.** A new `_wrapLeftover` stores `leftoverWei = quoteWei - spent`. It wraps the whole units into `cQuote`, the same way `abortLaunch` does, and stores `leftoverUnits`.
- **Leftover claim.** A new `claimLeftoverTo(recipient)` is `nonReentrant` and only works in state Launched. Each contributor can claim once (`leftoverClaimed`). It reverts with `NoLeftover` when `leftoverUnits == 0`. The amount is `ShareMath.computeShare(contribution, leftoverUnits, revealedTotal)`, with the same `allowTransient` and `confidentialTransfer` pattern as `_claim`. It emits `LeftoverClaimed`.
- **Storage.** The three new variables were added after the existing ones. Nothing else in the storage layout or state machine changed.

### `contracts/test/mocks/MockOpenFourCore.sol`

- The mock now models the real Core. If the budget after the 1% fee covers what is left of the raise, the buy sells out: it pulls the whole budget, keeps exactly the remaining raise, refunds the rest, hands over every unsold token and marks the token migrated. A smaller budget is spent completely and buys a pro rata part.
- A new `setMintOnCreate` simulates tokens reaching the launcher before the buy.

### `contracts/test/unit/OpenFourLauncher.t.sol`

- **Replaced:** the three tests of the old 0.1% unspent bound.
- **New tests:**
  - a partial buy reverts with `CurveNotSoldOut`;
  - tokens minted before the buy cannot fake a sell-out;
  - the band boundaries are enforced, and the 90% floor still sells out;
  - donated quote does not change `leftoverWei`;
  - leftover claims are floored and never exceed the reserve, and a second claim reverts;
  - a non-contributor gets 0;
  - Bob and a stranger cannot decrypt Alice's leftover handle;
  - leftover below one unit reverts with `NoLeftover` and stays behind as dust.
- **Updated:** the existing tests now sign `raiseAmount` at 99% of the total. The full-raise test also asserts the sell-out and the leftover.

### `contracts/test/fork/OpenFourFork.t.sol`

The single test became `test_launchOnTheRealForkCoreSellsTheCurveOutAndReturnsTheLeftover`.

### Docs

I updated `scripts/openfour-fork-deploy.md`, `docs/submission/fourmeme-track.md` and section 4 of `docs/submission/owner-pack.md`. They now say that the new version is not deployed and has not run live, and that runs 5 and 6 used `v1.0.0`. They mark the migration as inferred and untested, because the fork test asserts the sell-out but not the migration. `docs/limits.md` has no OpenFour unspent bound, so it is unchanged.

## Changes needed outside my files (not made)

1. **`scripts/openfour-sign-launch.ts:108`.** It uses `raiseAmount = BigInt(total) * rate`, which v1.1.0 now rejects (`InvalidCreateArgs("raiseAmount")`). Change it to `BigInt(total) * rate * 9900n / 10000n`, or 9890n for some margin (also measured to sell out).
2. **`scripts/openfour-run.ts:369`.** It has the same `raiseAmount: quoteWei`, which needs the same fix.
3. **apps/web:**
   - Add a "Claim leftover quote" action that calls `claimLeftoverTo(address)` when `leftoverUnits() > 0 && !leftoverClaimed(user)`, and decrypt the cQuote balance afterwards.
   - Add `claimLeftoverTo`, `leftoverWei`, `leftoverUnits`, `leftoverClaimed`, `LeftoverClaimed`, `CurveNotSoldOut` and `NoLeftover` to the ABI, and remove `TooMuchQuoteUnspent` and `NothingBought`.
   - `CreateOpenFour.tsx:151` still says "up to 0.1% of the total may stay unspent" and "a pool could only appear later". Both are now wrong for v1.1.0.
   - `launcherKindFromVersion` and `launcherMajor` still work, because the major version is still 1.
4. **Redeploy.** The factory needs a redeploy because the implementation is created in its constructor. `contracts/deployments/*` and the evidence files need updating after the live run.

## Concerns

- **Thin margin at 99%.** The threshold is between 99.00% and 99.05%. If OpenFour's production Core uses a different fee, 99% might not sell out. `launch` would then revert with `CurveNotSoldOut`, and the signer could re-sign at a lower value in the band. Nothing is lost.
- **Migration not asserted.** The fork test checks the sell-out, not the migration. Supporting evidence: the sold-out buys emitted 46 logs against 26, Core's WBNB balance was unchanged after the buy, and OpenFour's own hand-made token migrated on its sell-out.
- **Pre-existing build error.** `forge build --sizes` exits with an initcode-size error for `EchidnaLauncherHarness`, a test harness unrelated to OpenFour. That error was already there before this change.
- **Not my edits.** `git diff` also shows changes to `docs/decisions/2026-12-20-go-no-go.md` and a plan `phase-01-start.md`, which another session made.

## Unresolved questions

1. Should the signing script use 9900 (the measured cap) or 9890 (some margin)? Both were measured to sell out.
2. Should a non-contributor's `claimLeftoverTo` revert instead of sending an encrypted 0? Today it mirrors `claim`, which sends 0.

Status: DONE_WITH_CONCERNS
Summary: The launcher now requires the buy to sell the curve out and returns the leftover quote to contributors through `claimLeftoverTo`. All 92 non-fork tests and the fork test against the real fork Core pass, and the launcher's runtime size is 20,456 B.
Concerns/Blockers: The 99% cap has almost no margin, since the measured threshold is between 99.00% and 99.05%. The migration itself is not asserted. The signing scripts and the web app need the changes listed above before a live run.
