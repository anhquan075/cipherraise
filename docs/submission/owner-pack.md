# CipherRaise: owner pack (drafts to copy, edit and send)

Status on 20 Dec 2026: **drafts, not submitted.** The static app is live. Fill the bracketed items before sharing. Deadline: 15 Jan 2027 23:59 UTC; internal submit target 15 Jan 12:00 UTC.

Rules to keep in every text: amounts are encrypted and the total is revealed at the close; **addresses are not hidden**; a failed raise still reveals its total; no third-party audit (agent reviews only: a subagent with a fresh context); testnet only; the Sandbox is a simulation; runs 1, 2, 5 and 7 are script-driven, runs 3, 4 and 6 drive a locally served build of the app with test wallets, and none used a hosted app; the Four.meme integration runs on **our own fork** of OpenFour with **our own signer**. Wording to avoid: "only the total is revealed" without the limits in `docs/limits.md`.

---

## 1. Hosted app: Vercel

The app is a static Vite build. `pnpm --filter @cipherraise/web build` writes `apps/web/dist`. Reads go to public BSC RPCs from the browser (optional `VITE_BSC_TESTNET_RPC_URL`, see `.env.example`) and decryption goes to Zama's relayer; there is no server of ours. The preview artifact in Claude is a static simulation and is **not** the hosted app.

[CipherRaise](https://cipherraise.vercel.app) is a direct static deployment with SPA rewrites. A Git push does not update this deployment. Before recording, publish the approved build and check its Flap and OpenFour factory addresses against the deployment record.

Check on a clean profile and phone: home, `/create`, a launched raise, the no-wallet Sandbox, BSC Testnet (chain 97) connection and RPC access. No real wallet-extension run has been recorded on the hosted app. **Make the repo public before 12 Jan.**
The keeper (`scripts/keeper.ts`, `docs/keeper.md`) is a separate process; hosting it needs a key and a container. The plan (Phase 8, plan.md:139) has it proven on one live raise from a hosted container on 3-5 Jan. **Owner decision:** keep that item, or drop it and say in the entry that no keeper is hosted.

## 2. Questions to the organisers (post in the BNB Hack Telegram)

> Hi, I'm building **CipherRaise**, a confidential crowd-raise launcher: contribution amounts are encrypted with Zama FHE, the total is revealed at the close, and the token then launches through Flap's Portal on BSC testnet. Four questions before we submit:
>
> 1. **Tracks.** May one project enter more than one track (Flap and Zama; Four.meme through an OpenFour adapter)? If not, which one should we pick?
> 2. **Flap factory.** Our launcher factory is a custom `LauncherFactoryBase` deployment. On testnet a launch through the live Portal worked without Flap enabling it. Do you need to enable it for the judging listing, and what floor multiplier will it get?
> 3. **Votes.** Do HackQuest votes count in judging for any track, or are they only a community signal?
>
> 4. **Video.** Does Zama's Season 6 still require a real person and a real voice in the demo video? Thanks. Demo: https://cipherraise.vercel.app

**Before posting:** plan.md:225 says the two-tracks question was asked in the BNB Hack Telegram on 17 Dec, but there is no reply on file. Confirm which is true and drop any question already answered. Record each answer in `plans/261216-2127-confidential-flap-launcher/plan.md`, open questions 1, 11, 13 and 17 (the factory question also maps to 14 and 15; question 2 there is already resolved). Post by 22 Dec.
Question 12 (does your GitHub account have an earlier Zama season submission, which affects Zama's bonus pool) is yours to answer; the repository cannot.

## 3. HackQuest entry (paste into the form)

**Project name:** CipherRaise

**One line:** Token raises that do not show how much each wallet put in: amounts are encrypted with Zama FHE, the total is revealed at the close, and the token launches through Flap's Portal.

**Description (about 150 words):**
In a crowd-funded token launch, every contribution is public. Large contributors get copied or targeted; small ones are shown up. CipherRaise encrypts each contribution in the browser with Zama FHE. The contract checks the wallet limit and hard cap on encrypted values, encrypts the totals, reveals the total at the close with a proof it verifies, and then launches the token through Flap's Portal on BSC testnet. Contributors claim encrypted shares and encrypted trading-tax dividends; a claim can go to a fresh wallet or be relayed with a signature. What it does not do: it hides amounts, not addresses, wallets and timing stay public, and a failed raise still reveals its total. Flap v3.0.0 evidence: [launch](../../evidence/testnet-run-1/transactions.md), [refund](../../evidence/testnet-run-2-refund/transactions.md) and [local app flow](../../evidence/testnet-run-4-full-flow/). The [launch abort and refund](checklist.md) ran on 20 Dec. The stalled-close abort is pending. No third-party audit; testnet only.

**Tracks:** Flap (main). Zama, and Four.meme (OpenFour fork prototype), **only if the organisers confirm multi-track entries** (question 1).

**Links (four, fill the brackets):**
1. Repository: https://github.com/anhquan075/cipherraise
2. Hosted app: https://cipherraise.vercel.app
3. Video (three minutes at most, real person, real voice): **[video link]**
4. X thread: **[X link]**

Also link: `docs/submission/flap-track.md`, `zama-track.md`, `fourmeme-track.md`, and `evidence/` for the runs. Submit **12 hours before the deadline**: 15 Jan 12:00 UTC.

## 4. Four.meme: OpenFour partner form and the 5 Jan go/no-go

**The form's questions have not been read.** Open it first and map the answers below to its fields. Do not state anything stronger than this table.

| Likely field | Draft answer |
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

Not tried yet. Steps for you:
1. Open Flap's site at the path `/create/launcher?chain=bnb-testnet&factory=<our factory>` (path from the plan, phase 6; take the host from Flap's own track page, the host is not recorded in this repository). Our factory address is in `apps/web/src/data/bsc-testnet.json`.
2. Screenshot: the form with our factory selected; the form after filling; the listing page of a launched raise if it shows.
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
