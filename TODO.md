# TODO (status on 19 Dec 2026)

What is left, who does it and when. Everything else in the plan is done, has had an agent review (a subagent with a fresh context) and is on `main`. Details: [`plans/261216-2127-confidential-flap-launcher/`](plans/261216-2127-confidential-flap-launcher/), drafts for the owner items in [`docs/submission/owner-pack.md`](docs/submission/owner-pack.md), status table in [`docs/submission/checklist.md`](docs/submission/checklist.md).

Deadline: 15 Jan 2027 23:59 UTC. Internal submit target: 15 Jan 12:00 UTC.

## Time-gated (the contracts enforce the delay)

- [ ] **20 Dec, from 08:54 UTC: `abortLaunch` live run** on raise A `0xdf5C2977cAf65366305aA579b67B533418c1A641`. A reminder is set for 09:05 UTC.
  `PRIVATE_KEY=0x... ./node_modules/.bin/tsx scripts/live-path-checks.ts abort-launch docs/evidence/live-path-checks-state.json` (prints `NOT YET` and exits if run early). Then record the hashes in the Phase 5 plan under "Live path checks", and commit.
- [ ] **26 Dec, from 08:54 UTC: `abortStalledClose` live run** on raise B `0xC48b130D11f284FF9964A63F238cc8E69f71D446`. Reminder at 09:05 UTC. Same command with `abort-stalled`. Record the hashes the same way.
- Never run a keeper against raises A or B. Keep enough tBNB on the deployer for these two transactions (about 0.29 tBNB on 19 Dec). Sweep test-wallet gas back to the deployer after any live run.

## Owner only (a person, an account or a decision is needed)

- [ ] **Answer the open launcher question.** Should the OpenFour launcher's buy sell the curve out? That is a contract change, a factory redeploy and a new live run after the 4 Jan freeze. Recommendation: leave it as is.
- [ ] **Decide whether a 3 Jan redeploy still happens.** `plan.md` and Phase 10 mention one, and evidence recorded before it would not count. The repository runs v3.0.0, deployed 18 Dec. If yes, every address and run cited in the write-ups changes. If no, update `plan.md` lines 143-145 and Phase 10.
- [ ] **Post the questions to the organisers by 22 Dec** (BNB Hack Telegram): may one project enter several tracks, does Flap need to enable our factory, do HackQuest votes count, is Zama's real-person video rule still in force. First confirm whether the tracks question was already asked on 17 Dec (`plan.md` says yes, `checklist.md` says no). Draft: owner-pack section 2.
- [ ] **Name a host for the app** and deploy the static build (`apps/web/dist`, SPA rewrite to `index.html`). Put the link into `README.md` and the three write-ups. Draft: owner-pack section 1. Also decide whether the keeper (Phase 8) is hosted or dropped from the entry.
- [ ] **Make the repository public before 12 Jan.**
- [ ] **Try Flap's own creation form** (`/create/launcher?chain=bnb-testnet&factory=<our factory>`) and add screenshots to `docs/submission/flap-track.md`. Draft: owner-pack section 5.
- [ ] **Record the video** (three minutes at most, a real person and voice; never show a contribution amount). Script: `docs/submission/video-script.md`. Record a fresh raise through the app for the contribution shots.
- [ ] **Post the X thread** and link it. Draft: `docs/submission/x-thread.md`. Fill the app, repo and video links; check the tags on 11 Jan.
- [ ] **Run the app with a real wallet extension** and from the hosted app (all recorded runs used test wallets and a local build).
- [ ] **5 Jan: Four.meme go/no-go**, and then OpenFour's partner submission form (its questions have not been read). Memo and answers: owner-pack section 4.
- [ ] **HackQuest entry** with four links (repo, app, video, X thread), draft entry in owner-pack section 3. Submit by 15 Jan 12:00 UTC. Check the links from a clean browser profile and a phone on 13 Jan.
- [ ] **Answer whether your GitHub account entered an earlier Zama season** (`plan.md` open question 12; it affects a bonus pool).

## Phase 5 boxes that still need a person or a later date

- [ ] Review checklist box (a person signs it).
- [ ] Contracts-verified box (verification on the block explorer).
- [ ] Fresh-clone check (a clean machine builds and tests from a new clone).
- [ ] A Phase 5 success box stays unticked until the two abort runs above have succeeded.

## Dates

| Date | What |
|---|---|
| 20 Dec | `abortLaunch` run |
| 22 Dec | Post the organiser questions |
| 26 Dec | `abortStalledClose` run |
| 3 Jan | Open: redeploy yes or no |
| 4 Jan | Contract freeze |
| 5 Jan | Four.meme go/no-go |
| 11 Jan | Re-read every track page |
| 12 Jan | HackQuest draft entry; app and docs freeze; repository public |
| 13 Jan | Video, X thread, link check |
| 14 Jan | Second track, Four.meme form, agent review of the checklist |
| 15 Jan 12:00 UTC | Submit (deadline 23:59 UTC) |

## Done recently (so it is not redone)

Phase 4 reload box (live, with a reload in Unwrapping); Phase 7 OpenFour variant, deploy and runs 5 and 6; the Flap / Four.meme switch in the app (`/create?target=fourmeme`); owner pack and write-ups; the FE demo artifact is current with `main`.

## Limits to keep in every text

Amounts are encrypted and the total is revealed at the close; addresses are not hidden. No third-party audit (agent reviews only). Testnet only. The OpenFour work runs on our own fork with our own signer. Runs 1, 2 and 5 are script-driven; runs 3, 4 and 6 drive a local build with test wallets; none used a hosted app or a real wallet extension.
