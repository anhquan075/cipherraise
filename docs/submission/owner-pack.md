# CipherRaise: owner pack (drafts to copy, edit and send)

Status on 20 Dec 2026: **drafts, not submitted.** The static app is live. Fill the bracketed items before sharing. Deadline: 15 Jan 2027 23:59 UTC; internal submit target 15 Jan 12:00 UTC.

Rules to keep in every text: amounts are encrypted and the total is revealed at the close; **addresses are not hidden**; a failed raise still reveals its total; no third-party audit (agent reviews only: a subagent with a fresh context); testnet only; the Sandbox is a simulation; runs 1, 2, 5 and 7 are script-driven, runs 3, 4 and 6 drive a locally served build of the app with test wallets, and none used a hosted app; the Four.meme integration runs on **our own fork** of OpenFour with **our own signer**. Wording to avoid: "only the total is revealed" without the limits in `docs/limits.md`.

---

## 1. Hosted app: Vercel

The app is a static Vite build. `pnpm --filter @cipherraise/web build` writes `apps/web/dist`. Reads go to public BSC RPCs from the browser (optional `VITE_BSC_TESTNET_RPC_URL`, see `.env.example`) and decryption goes to Zama's relayer; there is no server of ours. The preview artifact in Claude is a static simulation and is **not** the hosted app.

[CipherRaise](https://cipherraise.vercel.app) is a direct static deployment with SPA rewrites. A Git push does not update this deployment. **Do not use the 20 Dec production build for the recording.** It still contains the retired OpenFour factory. Publish the approved build and follow the [hosted comparison](hosted-run.md#before-signing).

Check on a clean profile and phone: home, `/create`, a launched raise, the no-wallet Sandbox, BSC Testnet (chain 97) connection and RPC access. The [hosted recording checklist](hosted-run.md) is still open. **Make the repo public before 12 Jan.**
The keeper (`scripts/keeper.ts`, `docs/keeper.md`) is a separate process; hosting it needs a key and a container. The plan (Phase 8, plan.md:139) has it proven on one live raise from a hosted container on 3-5 Jan. **Owner decision:** keep that item, or drop it and say in the entry that no keeper is hosted.

## 2. Questions to the organisers (post in the BNB Hack Telegram)

> Hi, I'm building CipherRaise. Zama FHE encrypts contribution amounts, not wallet addresses. We launched through Flap's Portal on BSC Testnet and also tested our own OpenFour fork. Could you clarify these points before submission?
>
> 1. **Tracks.** May one project enter Flap, Zama and Four.meme? Does a self-hosted OpenFour fork with our own signer qualify for Four.meme?
> 2. **Flap factory.** [Run 1 appears on Flap](https://flap.sh/launcher/0x00C5a8aa64636B49Bf6D079DFa31F1b8145C849a?chain=bnb-testnet), but `/create/launcher` on flap.sh showed "page not found" with `chain=bnb-testnet` and our factory `0x0E1265A330C048B074a93E33Ee24273F33f01342`. Which preview host supports creation? Is enablement required for judging, and what floor multiplier would apply?
> 3. **Votes.** Do HackQuest votes count in judging for any track, or are they only a community signal?
>
> 4. **Video.** Does Zama Season 6 require an on-camera presenter and their own voice? Are synthetic narration or animated intros allowed? Thanks.

**Before posting:** plan.md:225 says the two-tracks question was asked in the BNB Hack Telegram on 17 Dec, but there is no reply on file. Confirm which is true and drop any question already answered. Record each answer in `plans/261216-2127-confidential-flap-launcher/plan.md`, open questions 1, 11, 13 and 17 (the factory question also maps to 14 and 15; question 2 there is already resolved). Post by 22 Dec.
Question 12 (does your GitHub account have an earlier Zama season submission, which affects Zama's bonus pool) is yours to answer; the repository cannot.

## 3. HackQuest entry (paste into the form)

**Project name:** CipherRaise

**One line:** CipherRaise checks contribution limits under encryption, launches on Flap, and keeps shares and trading-tax dividends encrypted after launch.

**Description:**
A public token sale lets observers rank wallets by contribution. CipherRaise encrypts each amount in the browser with Zama FHE. The launcher checks wallet and pool caps without publishing the individual amounts. At finalization it verifies a proof of the total and either opens refunds or proceeds to launch through Flap's Portal on BSC Testnet.

After launch, contributors can claim encrypted token shares and trading-tax dividends directly or through a signed relay. Run 4 recorded a taxed trade, vault sync and two successful dividend claims on a local build. Those receipts do not establish the payout amounts. Follow them at https://cipherraise.vercel.app/proof or try the wallet-free simulation at https://cipherraise.vercel.app/sandbox.

Addresses, timing and wraps are public. Even a below-minimum raise reveals its total at finalization. Small pools and public conversions can expose amounts. A named auditor can read contributions. Testnet only, no third-party audit.

**Tracks:** Flap (main). Zama, and Four.meme (OpenFour fork prototype), **only if the organisers confirm multi-track entries** (question 1).

**Links (four, fill the brackets):**
1. Repository: https://github.com/anhquan075/cipherraise
2. Hosted app: https://cipherraise.vercel.app
3. Video (three minutes at most, real person, real voice): **[video link]**
4. X thread: **[X link]**

Also link: `docs/submission/flap-track.md`, `zama-track.md`, `fourmeme-track.md`, and `evidence/` for the runs. Submit **12 hours before the deadline**: 15 Jan 12:00 UTC.

## 4. Four.meme: OpenFour partner form and the 5 Jan go/no-go

The [HackQuest partner link](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) opens the [OpenFour Builder Form](https://forms.gle/PHLkDp7UPaMd7tog8), checked 20 Dec. This is not the OpenFour Boost application. The track deadline was still pending. Confirm the selections and current fields before submitting.

| Form field | Suggested response, not submitted |
|---|---|
| Email | [Owner: confirm the address Google will record] |
| Team & Contact | CipherRaise, [contact person], [X or Telegram handle] |
| What do you want to build on OpenFour? | Integrate token creation & trading into my product |
| Tell us about your idea in one sentence | CipherRaise pools encrypted contributions, buys a token on our OpenFour fork on BSC Testnet and distributes token shares and unused quote pro rata. |
| Are you participating in the privacy hackathon? | Yes |
| What's your biggest challenge when building or launching? | Liquidity & trading integration |
| What support do you need most from the platform? | Technical support & documentation |
| Anything else you'd like us to know? | Our prototype uses our own Core fork and signer, not production. In scripted Run 7 three wallets checked shares and unused quote. We verified curve sell-out, not migration. We need a signing flow with OpenFour and guidance on preset review. Demo: https://cipherraise.vercel.app/create?target=fourmeme |

| Supporting detail | Evidence |
|---|---|
| Project and one line | CipherRaise: a confidential crowd raise whose launch step buys a token on OpenFour's bonding curve and returns unspent quote pro rata |
| What we built | `OpenFourCrowdLauncher` and its clone factory (`contracts/src/adapters/`): the raise, reveal, claim and refund code is copied unchanged from our Flap launcher; a new `launch` creates and buys on OpenFour's Core; minimal-proxy clones; no tax vault. 23 unit tests and a fork test against the real fork Core |
| Where it runs | **Our own fork of OpenFour** on BSC testnet (chain 97), deployed with OpenFour's `developer/fork-deploy`. Core `0x4C4ED54F3c9277d7284b115F42E02C4427B02999`. **Not** OpenFour's production deployment |
| Evidence | [Run 7](../../evidence/testnet-run-7-openfour/README.md): three wallets on v1.1.0 checked their token shares and returned quote after sell-out. [Run 6](../../evidence/testnet-run-6-openfour-app/README.md) used v1.0.0 with a local build and injected wallets |
| What we need from OpenFour | A signing flow: `Core.createToken` needs a signature from `Core.signer`; on production that is yours. Also a preset registration after your audit |
| Limits to state | Our own fork and signer. Run 7 was scripted, not through the hosted app. Sell-out verified, migration inferred. Refund and abort unit-tested only for this variant. No amount-leak scan on run 7. No third-party audit |
| Next milestone | An agreed signing flow with OpenFour, then a run against your deployment |

**5 Jan go/no-go memo (the plan's gate, phase-07:60; you decide):**
- The gate also needs: Phase 3 done, Phase 4 on schedule, and cover for Phase 5 (the plan lets the team accept filing a **separate Four.meme entry**).
- Evidence for go: run 5 and the fork test exist and had agent reviews (subagent, fresh context); the Flap path has run 1 (launch), run 2 (refund) and run 4 (full flow, reload in Closing), plus a second single-pass live run on 19 Dec with a reload in Unwrapping. Flap launch abort and refund succeeded on 20 Dec. Stalled-close abort pending.
- Evidence against: it is not on OpenFour's own deployment, the signer is ours, and a one-track rule would force a choice.
- Options: (a) **go**, in the Four.meme track as a labelled prototype on a fork, if multi-track is allowed; (b) a **separate Four.meme entry**; (c) **no-go**, Flap only. My lean is (a) if multi-track is allowed, otherwise (c).
- [Run 7](../../evidence/testnet-run-7-openfour/README.md) used the new factory. Do not claim the sell-out flow has run through a real wallet extension.

## 5. Flap's own creation form (screenshots for `flap-track.md`)

20 Dec: [listing and screenshots](flap-track.md#screenshots-of-flaps-own-pages) captured. The public creation URL showed "page not found". To finish:
1. Get the supported preview host from Flap (question 2). Open `/create/launcher?chain=bnb-testnet&factory=0x0E1265A330C048B074a93E33Ee24273F33f01342` there.
2. Screenshot the form with our factory selected and again after filling. Do not sign a transaction just to capture a screenshot.
3. A create sent from that form reverts unless it pays the exact salt fee (`InvalidFee` in `ConfidentialCrowdLauncher.sol`). A revert is a result: screenshot it and say so.
4. Put the images in `docs/submission/screens/` and link them from `flap-track.md`. Never show a contribution amount.

## 6. Video, X thread, link check

- Video: follow `video-script.md`. Record a fresh raise through the web app for the contribution shots; type amounts off camera. Show the Visibility page and say the limits aloud.
- X thread: add the clip and **[video link]**, confirm repo access, and check the track tags on 11 Jan.
- Link check, from a clean browser profile and a phone, on 13 Jan: repo, app, video, X, each write-up, each evidence README.

## 7. Dates (from plan.md and phase-06; check them against the plan before relying on them)

| Date | Action |
|---|---|
| 20 Dec | `abortLaunch` and refund completed by script |
| 22 Dec | Post the organiser questions |
| 26 Dec | `abortStalledClose` becomes callable; run it (reminder set) |
| By 28 Dec | If proceeding with the outstanding Flap redeploy, start the new stalled-close timer in time for the 4 Jan freeze. Reverify contracts and repeat the affected runs. |
| 4 Jan | Contract freeze (plan.md:143) |
| 5 Jan | Four.meme go/no-go |
| 11 Jan | Re-read every track page |
| 12 Jan | HackQuest draft entry (phase-06:73); app and docs freeze; repository public |
| 13 Jan | Video, X thread, link check (phase-06:73-75) |
| 14 Jan | Second track, Four.meme form, agent review of the checklist |
| 15 Jan 12:00 UTC | Submit (internal target); the deadline is 23:59 UTC |
