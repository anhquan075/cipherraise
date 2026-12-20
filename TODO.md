# TODO (status on 20 Dec 2026)

What is left, who does it and when. The owner items and time-gated runs are listed first. Other open plan boxes are under "Plan boxes to reconcile" below. Agent reviews (a subagent with a fresh context) are not a third-party audit. Details: [`plans/261216-2127-confidential-flap-launcher/`](plans/261216-2127-confidential-flap-launcher/), drafts for the owner items in [`docs/submission/owner-pack.md`](docs/submission/owner-pack.md), status table in [`docs/submission/checklist.md`](docs/submission/checklist.md).

Deadline: 15 Jan 2027 23:59 UTC. Internal submit target: 15 Jan 12:00 UTC.

## Time-gated (the contracts enforce the delay)

- [ ] **Raise A `abortLaunch`: record the hashes.** Raise A `0xdf5C2977cAf65366305aA579b67B533418c1A641` already reads `Refunding` (checked 20 Dec), so someone other than the agent session sent `abortLaunch` after 08:54 UTC. The agent's own attempt reverted with `InvalidState` (tx `0x98779e97ac9b378a1c51c49d515db3a9340295c05860a9274bc5d2b1f7a55ec2`). Public RPCs have pruned that history, so the abort's hashes and whether the contributor's refund ran are unknown. **Owner: send the hashes** (or look the raise up on an explorer), then record them in Phase 5 under "Live path checks" and commit. If the refund did not run, `live-path-checks.ts abort-launch` still does it.
- [ ] **26 Dec, from 08:54 UTC: `abortStalledClose` live run** on raise B `0xC48b130D11f284FF9964A63F238cc8E69f71D446`. Reminder at 09:05 UTC. Same command with `abort-stalled` (runs `abortStalledClose`, then a refund). Record the hashes the same way.
- Never run a keeper against raises A or B. Keep enough tBNB on the deployer for these two runs (four transactions: two aborts, two refunds; gas limits 1.5M and 3M each; the deployer held about 0.29 tBNB on 19 Dec). Sweep test-wallet gas back to the deployer after any live run.

## Owner only (a person, an account or a decision is needed)

- [x] **OpenFour sell-out question: decided 20 Dec, change it.** Built, deployed (factory `0x4F9f6ed703e94b90b1b1D8235E72e2256c95e962`) and run live (run 7); pull request 9.
- [ ] **Flap factory redeploy: decided 20 Dec ("everything, now"), NOT DONE.** The Flap contracts are unchanged since v3.0.0 (18 Dec), which already has every Phase 10 change, so a redeploy changes no behaviour and resets the evidence: runs 1 to 4, raises A and B and the Sourcify links become the previous deployment, and the abort timers restart. Steps: `DeployFactories` and Sourcify verification, both deployment records, README and proof pages, new timed-setup raises (the stalled-close one before about 28 Dec to beat the 4 Jan freeze), re-recorded runs 1 and 2, the quick live-path check, a gas-table retake. Each live step needs a fresh `.env` approval. Then update `plan.md` lines 136-145 and 739-744, Phase 5 steps 3-4, Phase 9 lines 85 and 87, and Phase 10 (its status says pending). If the owner drops it, only that plan text needs a pass.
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
- Phase 9 on-paper FHE cost count: **done 20 Dec** (`docs/gas-table.md`, every type fits both Zama limits; counted, not measured). Still open: Phase 6, each write-up maps every track criterion to evidence and a limit.
- `plan.md`: the rival table was re-read on 20 Dec and corrected (report `plans/reports/261220-researcher-rival-entries-reread.md`); the six-repos note at line 532 can be closed; `factorySpecVersion` / FHE limit check (line 451); the historical action lists at lines 623-631 and 739-744 are session logs and mostly describe work now done in Phases 4, 8, 9 and 10, so they need a pass of their own); lines 624 and 625 ticked 20 Dec; top-level success criteria at lines 167-185 are all unticked, and line 172 depends on the 20 Dec run.
- Phase 1 (audited 20 Dec by an agent review): one box ticked, four partly met. A draft decision record is at `docs/decisions/2026-12-20-go-no-go.md` and needs the owner's agreement. The F5 note was written 20 Dec (`spike/f5-funds-and-contacts/NOTES.md`): funds pass, contacts are open until the organiser questions are posted. The go/no-go draft's "Proposed outcome" paragraph still says the F5 note does not exist. The Create page checks the minimum raise against the measured floor plus 30% (USD quote only); the contract does not.
- Phase 1 step 6: the Zama workshop is confirmed for Tuesday 22 Dec 2026 at 10:00 UTC (11:00 CET), per the HackQuest page and Zama's Luma page. Register if it is wanted.
- Top-level success criteria (`plan.md` lines 167-185) and the Phase 5 boxes are still unticked; reconcile each against the recorded runs (run 7 is OpenFour only and does not count for the Flap criteria).
- **Fresh-clone check** and a fresh agent review of the checklist have not been run.
- **FogLaunch** (a new rival with Zama FHE and an apparent live Flap Portal launch, not yet submitted on 20 Dec): re-check on 5 Jan; if it submits, the "only FHE entry with a live Portal launch" claim must go from every text.

## Dates

| Date | What |
|---|---|
| 20 Dec | Raise A `abortLaunch` happened; hashes still to record |
| 22 Dec | Post the organiser questions |
| 26 Dec | `abortStalledClose` run |
| 28 Dec | Latest sensible date for a Flap redeploy's stalled-close raise (7 days, before the 4 Jan freeze) |
| 4 Jan | Contract freeze |
| 5 Jan | Four.meme go/no-go; re-check FogLaunch |
| 11 Jan | Re-read every track page |
| 12 Jan | HackQuest draft entry; app and docs freeze; repository public |
| 13 Jan | Video, X thread, link check |
| 14 Jan | Second track, Four.meme form, agent review of the checklist |
| 15 Jan 12:00 UTC | Submit (deadline 23:59 UTC) |

## Done recently (so it is not redone)

Phase 4 reload box (live, with a reload in Unwrapping); Phase 7 OpenFour variant, deploy and runs 5 and 6; OpenFour `openfour-v1.1.0` (sell-out buy, `claimLeftoverTo`, factory deployed and Sourcify-verified, run 7 live, web claim panel; 20 Dec); Phase 9 FHE cost count; rival re-read; the Flap / Four.meme switch in the app (`/create?target=fourmeme`); owner pack and write-ups; the FE demo artifact is current with `main`.

## Limits to keep in every text

Amounts are encrypted and the total is revealed at the close; addresses are not hidden. No third-party audit (agent reviews only). Testnet only. The OpenFour work runs on our own fork with our own signer; its token is checked to have sold out, and migration is inferred, not asserted. Runs 1, 2, 5 and 7 are script-driven; runs 3, 4 and 6 drive a local build with test wallets; none used a hosted app or a real wallet extension.
