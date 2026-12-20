# TODO (status on 20 Dec 2026)

What is left, who does it and when. The owner items and time-gated runs are listed first. Other open plan boxes are under "Plan boxes to reconcile" below. Agent reviews (a subagent with a fresh context) are not a third-party audit. Details: [`plans/261216-2127-confidential-flap-launcher/`](plans/261216-2127-confidential-flap-launcher/), drafts for the owner items in [`docs/submission/owner-pack.md`](docs/submission/owner-pack.md), status table in [`docs/submission/checklist.md`](docs/submission/checklist.md).

Deadline: 15 Jan 2027 23:59 UTC. Internal submit target: 15 Jan 12:00 UTC.

## Time-gated (the contracts enforce the delay)

- [ ] **20 Dec, from 08:54 UTC: `abortLaunch` live run** on raise A `0xdf5C2977cAf65366305aA579b67B533418c1A641`. A reminder is set for 09:05 UTC.
  `PRIVATE_KEY=<the key used for timed-setup, i.e. the wallet that funded the raises> ./node_modules/.bin/tsx scripts/live-path-checks.ts abort-launch docs/evidence/live-path-checks-state.json` (runs `abortLaunch`, then that wallet's refund; prints `NOT YET` and exits 3 if run early). Then record the hashes in the Phase 5 plan under "Live path checks", and commit.
- [ ] **26 Dec, from 08:54 UTC: `abortStalledClose` live run** on raise B `0xC48b130D11f284FF9964A63F238cc8E69f71D446`. Reminder at 09:05 UTC. Same command with `abort-stalled` (runs `abortStalledClose`, then a refund). Record the hashes the same way.
- Never run a keeper against raises A or B. Keep enough tBNB on the deployer for these two runs (four transactions: two aborts, two refunds; gas limits 1.5M and 3M each; the deployer held about 0.29 tBNB on 19 Dec). Sweep test-wallet gas back to the deployer after any live run.

## Owner only (a person, an account or a decision is needed)

- [ ] **Answer the open launcher question.** Should the OpenFour launcher's buy sell the curve out? That is a contract change, a factory redeploy and a new live run after the 4 Jan freeze. Recommendation: leave it as is.
- [ ] **Decide whether a 3 Jan redeploy still happens.** `plan.md` and Phase 10 mention one, and evidence recorded before it would not count. The repository runs v3.0.0, deployed 18 Dec. If yes, every address and run cited in the write-ups changes. If no, update `plan.md` lines 136-145 and 739-744, Phase 5 steps 3-4, Phase 9 lines 85 and 87, and Phase 10 (its status says pending while every box is ticked, and it says the redeploy was done 19 Dec while the deployment record says 18 Dec). Also confirm or change the proposed fallback if the redeploy is late.
- [ ] **Post the questions to the organisers by 22 Dec** (BNB Hack Telegram): may one project enter several tracks, does Flap need to enable our factory, do HackQuest votes count, is Zama's real-person video rule still in force (`checklist.md` lists only three of these four; add the fourth there). First confirm whether the tracks question was already asked on 17 Dec (`plan.md` says yes, `checklist.md` says no). Draft: owner-pack section 2.
- [ ] **Name a host for the app** and deploy the static build (`apps/web/dist`, SPA rewrite to `index.html`). Put the link into `README.md` and the three write-ups. Draft: owner-pack section 1. Also decide whether the keeper (Phase 8) is hosted or dropped from the entry, and name the keeper's host and key.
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
- [ ] Contracts-verified box (Sourcify done 18 Dec; BscScan needs an explorer API key from the owner, or a decision to skip it).
- [ ] Fresh-clone check (a clean machine builds and tests from a new clone).
- [ ] Two Phase 5 boxes (the four live paths, and run 3 abort path) stay unticked until both abort runs above have succeeded.

## Plan boxes to reconcile (agent work, not yet done)

Found by the review of this file; each needs a look at the plan and its evidence before ticking.

- Phase 5 (fork suite box ticked on 20 Dec; the leak/decrypt-denied box waits for recorded run 1, and the leak check now scans share amounts: `evidence-run.ts` writes them since 20 Dec, tested on a throwaway run): run 1 box (each wallet calls `claimTo` itself, but there is no EIP-712 relayed claim, no swap tax, no vault claim, and three wallets instead of five); `docs/limits.md` figures against the 18 Dec runs; run tool has no abort mode (the abort runs use `live-path-checks.ts`).
- Phase 9: on-paper FHE cost count in `docs/gas-table.md`. Phase 6: each write-up maps every track criterion to evidence and a limit.
- `plan.md`: re-read the six unverified rival repos before the video or write-ups use the comparison table (line 532); `factorySpecVersion` / FHE limit check (line 451); the historical action lists at lines 623-631 and 739-744 are session logs and mostly describe work now done in Phases 4, 8, 9 and 10, so they need a pass of their own); lines 624 and 625 ticked 20 Dec; top-level success criteria at lines 167-185 are all unticked, and line 172 depends on the 20 Dec run.
- Phase 1 (audited 20 Dec by an agent review): one box ticked, four partly met, `docs/decisions/2026-12-20-go-no-go.md` does not exist. Still to write: the F5 note (funds and contacts), the decision record (it needs the owner's agreement), (the Create page already checks the minimum raise against the measured floor plus 30%; the contract does not).
- Phase 1 step 6 names a Zama workshop on 22 Dec at 10:00 UTC; check whether it still applies.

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
