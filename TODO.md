# TODO (status on 20 Dec 2026)

See the [ten phases](plans/261216-2127-confidential-flap-launcher/plan.md#phases), [owner drafts](docs/submission/owner-pack.md) and [submission checklist](docs/submission/checklist.md). Agent reviews are not a third-party audit.

Deadline: 15 Jan 2027 23:59 UTC. Internal submit target: 15 Jan 12:00 UTC.

## Time-gated (the contracts enforce the delay)

- [x] **20 Dec: `abortLaunch` live run done** on raise A `0xdf5C…A641` at 09:05 UTC: abort `0x43f911ec…4b8d`, Alice's refund `0xb8d67f77…a93b`; hashes recorded in the Phase 5 plan.
- [ ] **26 Dec, from 08:54 UTC: `abortStalledClose` live run** on raise B `0xC48b130D11f284FF9964A63F238cc8E69f71D446`. [Wallet steps](docs/submission/hosted-run.md#timed-raise-b) and read-only reminder at 09:05 UTC. Record the abort and refund hashes, then check the private balance separately.
- Never run a keeper against raises A or B. Reserve gas for B's abort and refund. At [block 149604559](https://testnet.bscscan.com/block/149604559) B was still Closing. `closedAt` 1797670440 plus `CLOSE_TIMEOUT` 604800 seconds confirms the date above. Recheck state and deadline before signing.

## Owner only (a person, an account or a decision is needed)

- [x] **OpenFour sell-out question: decided 20 Dec, change it.** Built, deployed (factory `0x4F9f6ed703e94b90b1b1D8235E72e2256c95e962`) and run live (run 7); pull request 9.
- [x] **Keep Flap v3.0.0.** The owner approved the existing factories for this release. No contract was redeployed. Runs 1 to 4, the source links and the original timers for A and B still apply.
- [ ] **Post the four organiser questions by 22 Dec** (BNB Hack Telegram). Confirm whether the tracks question was already asked on 17 Dec. Draft: [owner pack](docs/submission/owner-pack.md).
- [x] Published [cdb91d3](https://github.com/anhquan075/cipherraise/commit/cdb91d317e0d435df77a7c86ed45213bd9f48334) to [Vercel](https://cipherraise.vercel.app). [Release check](docs/submission/hosted-run.md#before-signing): nine routes and 65 assets matched, including Flap v3.0.0 and OpenFour v1.1.0. Repeat immediately before the wallet run. Git pushes do not auto-deploy.
- [ ] Decide whether to host the keeper or drop it from the entry. Name the container host and arrange the key separately. The local Docker run does not prove hosted operation or recovery from a reverted launch.
- [ ] **Release public source before 12 Jan.** Review history first. If any earlier commits must stay private, publish a reviewed source snapshot separately with owner approval and update all submission links.
- [x] **Try Flap's creation form and listing.** [Screenshots, 20 Dec](docs/submission/flap-track.md#screenshots-of-flaps-own-pages): the listing shows our launcher and factory. The public creation URL rendered "page not found", not a transaction revert.
- [ ] Ask Flap for a supported testnet preview host with the organiser questions. Capture the selected factory and filled form there if available.
- [ ] **Record the video** (three minutes at most, a real person and voice; never show a contribution amount). Script: `docs/submission/video-script.md`. Record a fresh raise through the app for the contribution shots.
- [ ] **Post the X thread** and link it. Draft: `docs/submission/x-thread.md`. Add video, check repo access and verify tags on 11 Jan.
- [ ] **Run the app with a real wallet extension** and from the hosted app (all recorded runs used test wallets and a local build).
- [ ] **5 Jan: Four.meme go/no-go**, then the [OpenFour Builder Form](https://forms.gle/PHLkDp7UPaMd7tog8) if approved. [Field-by-field draft](docs/submission/owner-pack.md#4-fourmeme-openfour-partner-form-and-the-5-jan-gono-go) checked on 20 Dec. Owner contact and submission pending.
- [ ] **HackQuest entry** with four links (repo, app, video, X thread), draft entry in owner-pack section 3. Submit by 15 Jan 12:00 UTC. Check the links from a clean browser profile and a phone on 13 Jan.
- [ ] **Answer whether your GitHub account entered an earlier Zama season** (`plan.md` open question 12; it affects a bonus pool).

## Phase 5 boxes that still need a person or a later date

- [ ] Complete the 29 Dec to 2 Jan contract review and have a person sign the [review checklist](plans/261216-2127-confidential-flap-launcher/phase-05-testnet-evidence-and-hardening.md).
- [x] Recheck [Sourcify coverage and exclusions](docs/submission/checklist.md) on 20 Dec. At block 149628631 both Flap factories pointed to the recorded beacons, both implementations matched the records, and the OpenFour factory returned its recorded implementation. All 16 addresses had code. Eleven runtime matches and five missing records agreed with Proof.
- [ ] On 4 Jan repeat `pnpm exec tsx apps/web/scripts/check-source-coverage.ts` and `pnpm exec tsx apps/web/scripts/check-recorded-runs.ts` at the freeze. Resolve changes before recording.
- [ ] Contracts-verified box: BscScan needs an explorer API key from the owner or a decision to skip it. Disclose the unverified addresses either way.
- [x] Fresh clone passed in clean Docker. [Agent review and checklist](docs/submission/checklist.md), 20 Dec; repeat final checklist on 14 Jan.
- [ ] Finish stalled-close evidence on B. A and B are not substitutes for a rejected launch with every balance restored.

## Remaining evidence and decisions

- [x] [Recheck auditor permissions](docs/submission/hosted-run.md#named-auditor-sample) for both contributions in the keeper run, using public receipts and permission flags only.
- [ ] Follow the [hosted five-wallet checklist](docs/submission/hosted-run.md). Check private balance changes, contribution and share scans, decryption refusals and the Auditor page on that run. Do not count OpenFour runs as Flap evidence.
- [ ] Record a separate failed launch, abort and restored balances. Raise A was deliberately left unlaunched; its refund transaction alone does not prove the balance.
- [ ] Confirm the [draft decision](docs/decisions/2026-12-20-go-no-go.md), including the app-only floor. F5 confirms testnet funds, not organiser approval.
- [x] Run [offline keeper recovery checks](docs/keeper.md). A simulated revert is not a live keeper abort.
- [ ] If retaining the keeper, prove hosted operation and recovery after a rejected launch on a separate approved raise. Never use A or B.
- [x] Repeat the [same-build public decryption timings](spike/f2-zama-round-trip/NOTES.md#same-build-public-replays) at three distinct hours. All three samples matched both public values. Replays do not measure a fresh launch.
- Phase 1 step 6: the Zama workshop is confirmed for Tuesday 22 Dec 2026 at 10:00 UTC (11:00 CET), per the HackQuest page and Zama's Luma page. Register if it is wanted.

## Dates

| Date | What |
|---|---|
| 20 Dec | `abortLaunch` run (done) |
| 22 Dec | Post the organiser questions |
| 26 Dec | `abortStalledClose` run |
| 4 Jan | Contract freeze |
| 5 Jan | Four.meme go/no-go |
| 11 Jan | Re-read every track page |
| 12 Jan | HackQuest draft entry; app and docs freeze; repository public |
| 13 Jan | Video, X thread, link check |
| 14 Jan | Second track, Four.meme form, agent review of the checklist |
| 15 Jan 12:00 UTC | Submit (deadline 23:59 UTC) |

## Done recently (so it is not redone)

Phase 4 reload box (live, with a reload in Unwrapping); Phase 7 OpenFour variant, deploy and runs 5 and 6; OpenFour `openfour-v1.1.0` (sell-out buy, `claimLeftoverTo`, factory deployed and Sourcify-verified, run 7 live, web claim panel; 20 Dec); Phase 9 FHE cost count; the Flap / Four.meme switch in the app (`/create?target=fourmeme`); owner pack and write-ups; the FE demo artifact is current with `main`.

## Limits to keep in every text

Amounts are encrypted and the total is revealed at the close; addresses are not hidden. No third-party audit (agent reviews only). Testnet only. The OpenFour work runs on our own fork with our own signer; its token is checked to have sold out, and migration is inferred, not asserted. Runs 1, 2, 5 and 7 are script-driven; runs 3, 4 and 6 drive a local build with test wallets; none used a hosted app or a real wallet extension.
