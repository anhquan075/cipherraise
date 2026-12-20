# CipherRaise: owner pack (drafts to copy, edit and send)

Status on 19 Dec 2026: **drafts only. Nothing here has been posted, submitted or deployed.** Every item needs a person to read it, change it and press the button. Placeholders in **[square brackets]** are things this repository does not know. Facts point to files in this repository; if you change a fact, change the file too. Deadline: 15 Jan 2027 23:59 UTC; internal submit target 15 Jan 12:00 UTC (plan.md:24).

Rules to keep in every text: amounts are encrypted and the total is revealed at the close; **addresses are not hidden**; a failed raise still reveals its total; no third-party audit (agent reviews only: a subagent with a fresh context); testnet only; the Sandbox is a simulation; runs 1, 2 and 5 are script-driven, runs 3 and 4 drive a locally served build of the app with test wallets, and none used a hosted app; the Four.meme integration runs on **our own fork** of OpenFour with **our own signer**. Wording to avoid: "only the total is revealed" without the limits in `docs/limits.md`.

---

## 1. Hosted app: pick a host

The app is a static Vite build. `pnpm --filter @cipherraise/web build` writes `apps/web/dist`. Reads go to public BSC RPCs from the browser (optional `VITE_BSC_TESTNET_RPC_URL`, see `.env.example`) and decryption goes to Zama's relayer; there is no server of ours. The preview artifact in Claude is a static simulation and is **not** the hosted app.

| Option | Good | Watch |
|---|---|---|
| Vercel (static) | Free tier, preview URLs, one command | Needs a Vercel account of yours; root directory `apps/web` (or the root build with output `apps/web/dist`) and a rewrite of every path to `index.html`, because the app uses `BrowserRouter` and `/raise/:address` would 404 |
| Cloudflare Pages | Free, SPA fallback is the default | Same account step |
| GitHub Pages | Lives next to the repo | Needs a `404.html` copy of `index.html` for deep links (hash routing would be a code change) |

Recommendation: **Vercel or Cloudflare Pages**, because deep links to a raise page must not 404.
Checks after deploying, from a clean browser profile and a phone: the home page; `/create`; a raise page of a launched raise; the Sandbox runs with no wallet; the wallet connect prompt asks for BSC Testnet (chain 97); no console error from a missing RPC. Put the final URL into `README.md` and the three write-ups. **Make the repository public before 12 Jan**: the repository cannot confirm its visibility, and judges need the link to open.
The keeper (`scripts/keeper.ts`, `docs/keeper.md`) is a separate process; hosting it needs a key and a container. The plan (Phase 8, plan.md:139) has it proven on one live raise from a hosted container on 3-5 Jan. **Owner decision:** keep that item, or drop it and say in the entry that no keeper is hosted.

## 2. Questions to the organisers (post in the BNB Hack Telegram)

> Hi, I'm building **CipherRaise**, a confidential crowd-raise launcher: contribution amounts are encrypted with Zama FHE, the total is revealed at the close, and the token then launches through Flap's Portal on BSC testnet. Three questions before we submit:
>
> 1. **Tracks.** May one project enter more than one track (Flap and Zama; Four.meme through an OpenFour adapter)? If not, which one should we pick?
> 2. **Flap factory.** Our launcher factory is a custom `LauncherFactoryBase` deployment. On testnet a launch through the live Portal worked without Flap enabling it. Do you need to enable it for the judging listing, and what floor multiplier will it get?
> 3. **Votes.** Do HackQuest votes count in judging for any track, or are they only a community signal?
>
> Also: does Zama's Season 6 still require a real person and a real voice in the demo video? Thanks. Repo: https://github.com/anhquan075/cipherraise

**Before posting:** plan.md:225 says the two-tracks question was asked in the BNB Hack Telegram on 17 Dec, while `checklist.md` says nothing has been posted. Confirm which is true and drop any question already answered. Record each answer in `plans/261216-2127-confidential-flap-launcher/plan.md`, open questions 1, 11, 13 and 17 (the factory question also maps to 14 and 15; question 2 there is already resolved). Post by 22 Dec.
Question 12 (does your GitHub account have an earlier Zama season submission, which affects Zama's bonus pool) is yours to answer; the repository cannot.

## 3. HackQuest entry (paste into the form)

**Project name:** CipherRaise

**One line:** Token raises that do not show how much each wallet put in: amounts are encrypted with Zama FHE, the total is revealed at the close, and the token launches through Flap's Portal.

**Description (about 150 words):**
In a crowd-funded token launch, every contribution is public. Large contributors get copied or targeted; small ones are shown up. CipherRaise encrypts each contribution in the browser with Zama FHE. The contract checks the wallet limit and hard cap on encrypted values, encrypts the totals, reveals the total at the close with a proof it verifies, and then launches the token through Flap's Portal on BSC testnet. Contributors claim encrypted shares and encrypted trading-tax dividends; a claim can go to a fresh wallet or be relayed with a signature. What it does not do: it hides amounts, not addresses, wallets and timing stay public, and a failed raise still reveals its total. Recorded testnet runs with every transaction hash: [run 1 (launch)](evidence/testnet-run-1), [run 2 (refund)](evidence/testnet-run-2-refund) and [run 4 (full flow)](evidence/testnet-run-4-full-flow), v3.0.0. `abortLaunch` and `abortStalledClose` are set up on testnet and become callable on 20 and 26 Dec; until they are run they are unit- and fork-tested only. No third-party audit (agent reviews only); testnet only.

**Tracks:** Flap (main). Zama, and Four.meme (OpenFour fork prototype), **only if the organisers confirm multi-track entries** (question 1).

**Links (four, fill the brackets):**
1. Repository: https://github.com/anhquan075/cipherraise
2. Hosted app: **[app link]**
3. Video (three minutes at most, real person, real voice): **[video link]**
4. X thread: **[X link]**

Also link: `docs/submission/flap-track.md`, `zama-track.md`, `fourmeme-track.md`, and `evidence/` for the runs. Submit **12 hours before the deadline**: 15 Jan 12:00 UTC.

## 4. Four.meme: OpenFour partner form and the 5 Jan go/no-go

**The form's questions have not been read.** Open it first and map the answers below to its fields. Do not state anything stronger than this table.

| Likely field | Draft answer |
|---|---|
| Project and one line | CipherRaise: a confidential crowd raise whose launch step buys a token on OpenFour's bonding curve with the whole revealed total |
| What we built | `OpenFourCrowdLauncher` and its clone factory (`contracts/src/adapters/`): the raise, reveal, claim and refund code is copied unchanged from our Flap launcher; a new `launch` creates and buys on OpenFour's Core; minimal-proxy clones; no tax vault. 23 unit tests and a fork test against the real fork Core |
| Where it runs | **Our own fork of OpenFour** on BSC testnet (chain 97), deployed with OpenFour's `developer/fork-deploy`. Core `0x4C4ED54F3c9277d7284b115F42E02C4427B02999`. **Not** OpenFour's production deployment |
| Evidence | [Run 5](../../evidence/testnet-run-5-openfour/README.md): three wallets, encrypted contributions, one launch by a non-creator wallet, shares claimed and checked. A token made by OpenFour's own smoke script on the fork (not our code): `0xBf51c677db7A6DBf214062a949343304c94512da` |
| What we need from OpenFour | A signing flow: `Core.createToken` needs a signature from `Core.signer`; on production that is yours. Also a preset registration after your audit |
| Limits to state | Fork and our own signer; script-driven, no app screens; in run 5 (launcher `openfour-v1.0.0`) the token stayed in Trading, about 0.25% of the sale amount unsold, nothing migrated; the sell-out version (`openfour-v1.1.0`) is tested on a Foundry fork and ran live once (run 7, 20 Dec: the curve sold out and each wallet claimed its share of the returned quote); refund and abort of this variant are unit-tested only; whoever holds Core's signature decides whether a raise launches; amount-leak scan not run on this run; no third-party audit |
| Next milestone | An agreed signing flow with OpenFour, then a run against your deployment |

**5 Jan go/no-go memo (the plan's gate, phase-07:60; you decide):**
- The gate also needs: Phase 3 done, Phase 4 on schedule, and cover for Phase 5 (the plan lets the team accept filing a **separate Four.meme entry**).
- Evidence for go: run 5 and the fork test exist and had agent reviews (subagent, fresh context); the Flap path has run 1 (launch), run 2 (refund) and run 4 (full flow, reload in Closing), plus a second single-pass live run on 19 Dec with a reload in Unwrapping. Not yet run: `abortLaunch` and `abortStalledClose` (20 and 26 Dec); Phase 5 has no success box ticked.
- Evidence against: it is not on OpenFour's own deployment, the signer is ours, and a one-track rule would force a choice.
- Options: (a) **go**, in the Four.meme track as a labelled prototype on a fork, if multi-track is allowed; (b) a **separate Four.meme entry**; (c) **no-go**, Flap only. My lean is (a) if multi-track is allowed, otherwise (c).
- The launcher was changed on 20 Dec (`openfour-v1.1.0`, in the repository): the signed `raiseAmount` is 90% to 99% of the total, the buy must sell the curve out (or `launch` reverts), and the quote `Core` hands back is returned to contributors encrypted and pro rata through `claimLeftoverTo`. Unit tests and a Foundry fork test against the fork Core pass; it is **not deployed and has not run live**. Still to do: redeploy the factory, update `scripts/openfour-sign-launch.ts` and the web app (see `scripts/openfour-fork-deploy.md`), then a new live run and its evidence.

## 5. Flap's own creation form (screenshots for `flap-track.md`)

Not tried yet. Steps for you:
1. Open Flap's site at the path `/create/launcher?chain=bnb-testnet&factory=<our factory>` (path from the plan, phase 6; take the host from Flap's own track page, the host is not recorded in this repository). Our factory address is in `apps/web/src/data/bsc-testnet.json`.
2. Screenshot: the form with our factory selected; the form after filling; the listing page of a launched raise if it shows.
3. A create sent from that form reverts unless it pays the exact salt fee (`InvalidFee` in `ConfidentialCrowdLauncher.sol`). A revert is a result: screenshot it and say so.
4. Put the images in `docs/submission/screens/` and link them from `flap-track.md`. Never show a contribution amount.

## 6. Video, X thread, link check

- Video: follow `video-script.md`. Record a fresh raise through the web app for the contribution shots; type amounts off camera. Show the Visibility page and say the limits aloud.
- X thread: `x-thread.md`. Fill **[app link]**, **[repo link]**, **[video link]**; check the track tags against the current track pages (re-read them on 11 Jan).
- Link check, from a clean browser profile and a phone, on 13 Jan: repo, app, video, X, each write-up, each evidence README.

## 7. Dates (from plan.md and phase-06; check them against the plan before relying on them)

| Date | Action |
|---|---|
| 20 Dec | `abortLaunch` becomes callable; run it (reminder set) |
| 22 Dec | Post the organiser questions |
| 26 Dec | `abortStalledClose` becomes callable; run it (reminder set) |
| 3 Jan | **Open:** plan.md:145 and phase-10 mention a redeploy on 3 Jan, and evidence recorded before it would not count. The repository runs v3.0.0, deployed 18 Dec. **Owner decision:** does a 3 Jan redeploy still happen? If yes, every address and run cited above changes; if no, update plan.md:143-145 and phase-10 |
| 4 Jan | Contract freeze (plan.md:143) |
| 5 Jan | Four.meme go/no-go |
| 11 Jan | Re-read every track page |
| 12 Jan | HackQuest draft entry (phase-06:73); app and docs freeze; repository public |
| 13 Jan | Video, X thread, link check (phase-06:73-75) |
| 14 Jan | Second track, Four.meme form, agent review of the checklist |
| 15 Jan 12:00 UTC | Submit (internal target); the deadline is 23:59 UTC |
