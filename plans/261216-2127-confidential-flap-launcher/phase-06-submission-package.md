---
phase: 6
title: "Submission package"
status: pending
priority: P1
effort: "5d part time (11-15 Jan), role Y"
dependencies: [5]
---

# Phase 6: Submission package

## Overview

Package the project for each track it enters: the four HackQuest links, a three-minute video, an X thread, and one short write-up per track that answers that track's criteria in its own words. Submit by 15 Jan 12:00 UTC, twelve hours before the deadline.

## Requirements

- Functional: HackQuest entry with four links: code, app website, X post, video pitch. Track: Flap. Zama added if one project may enter two tracks.
- Functional: video, three minutes at most: the problem (including commit-reveal leaks shown in the Privacy Leak Comparator), a contribution, the chain explorer showing no amount, the reveal of the total only, the launch on Flap, `claimTo` / EIP-712 claim + `CrowdTaxVault` encrypted tax dividend claim, Judge Sandbox & dual-chain 9/9 fork proof, what stays visible.
- Functional: X thread (Zama asks for a thread): what it does, a clip, the links, tags for the tracks entered.
- Functional: Flap write-up: how the Launcher, Factory, and P1 `CrowdTaxVault` (`pl-v1` + `vaultUISchema()`) use Pool Launch, the testnet transactions, the dual-chain (56 & 97) 9/9 Flap pre-audit fork suite, the privacy design (`claimTo` + FHE vs commit-reveal), Judge Sandbox, limits.
- Functional: Zama write-up: use case (confidential launchpad + confidential tax-dividend vault), what is encrypted and who can decrypt, the FHE operations used, UX (`claimTo` EIP-712 gasless relay + 30s Judge Sandbox), the path to mainnet.
<!-- Updated: Validation Session 1 - Updated video & write-ups for CrowdTaxVault P1, claimTo/EIP-712, dual-chain fork suite, and Judge Sandbox -->
- Functional (only if Phase 7 ran): Four.meme write-up and the partner submission form.
- Non-functional: every claim in the write-ups points to a file, a transaction or a script in the repo.
- Non-functional: simulated or mocked parts are labelled as such.

## Architecture

Which track gets what:

| Item | Flap | Zama | Four.meme (optional) |
|---|---|---|---|
| Deployment | BSC testnet, launch through the Portal | BSC testnet | BSC testnet, forked OpenFour |
| Demo | Hosted app + video | Live web demo + 3-minute video | 2-3 minute demo |
| Written | Integration, privacy design, originality, limits | Use case, confidentiality design, mainnet readiness | Architecture, privacy model, tests, limits, misuse risks, next milestone, prior work |
| Social | X post | X thread | none stated |
| Extra step | Final requirements still pending: re-read the track page on 11 Jan | none | Partner submission form |

If one project may not enter two tracks, the entry goes to Flap. It goes to Zama instead only if the Flap integration had to be reduced in Phase 3.

Video outline:

| Time | Content |
|---|---|
| 0:00-0:25 | The problem: public contributions; commit-reveal reveals everything at the end |
| 0:25-1:10 | Contribute an encrypted amount; the explorer shows the transaction with no amount |
| 1:10-1:40 | Deadline: only the total is revealed, with a proof checked on chain |
| 1:40-2:15 | The token launches through Flap's Portal; pool liquidity equals the total |
| 2:15-2:40 | Claim an encrypted share (`claimTo` / EIP-712) + `CrowdTaxVault` encrypted tax claim; Judge Sandbox & 9/9 fork proof |
<!-- Updated: Validation Session 1 - Updated video outline -->
| 2:40-3:00 | What stays visible; limits; next step |

## Related Code Files

- Create: `docs/submission/flap-track.md`, `docs/submission/zama-track.md`
- Create (if Phase 7 ran): `docs/submission/fourmeme-track.md`
- Create: `docs/submission/video-script.md`, `docs/submission/x-thread.md`
- Create: `docs/submission/checklist.md`
- Modify: `README.md` (links to the app, the video and the evidence)

## Implementation Steps

1. **11 Jan.** Re-read all track pages for changes. Draft the write-ups from the threat model, the README and the evidence folder. Record the video from the 9 Jan run footage plus a short voice-over.
2. **12 Jan.** Complete the HackQuest entry as a draft with all four links, even if the video is a first cut. The entry can be edited until the deadline.
3. **13 Jan.** Final video. X thread posted. Links checked from a clean browser profile and from a phone.
4. **14 Jan.** Add the second track if allowed. Four.meme form if Phase 7 ran. Checklist review by a person who did not write the text.
5. **15 Jan, by 12:00 UTC.** Final update of the entry. Confirm it shows as submitted for each track. Screenshot the confirmation.

## Success Criteria

- [ ] HackQuest entry submitted with four working links, 12 hours before the deadline.
- [ ] Video is three minutes or less and shows a real testnet run.
- [ ] Each write-up maps every track criterion to a file, a transaction or a script.
- [ ] X thread live and linked from the entry.
- [ ] Checklist signed off by a second person.

## Risk Assessment

| Risk | Signal | Response |
|---|---|---|
| Flap's final requirements add something late | Track page changes after 11 Jan | Check on 11, 13 and 14 Jan; a missing item is stated openly in the write-up |
| The entry cannot be edited after all | No edit option on the draft | Then submit once, on 15 Jan morning, from the checklist |
<!-- Updated: Validation Session 1 - Removed parallel-project resource-contention risk row -->
| The hosted app or testnet is down while judges look | Outside our control | Video and evidence folder carry the proof; README says how to run locally |

Rollback: none needed. If the Zama write-up is not ready, submit to Flap only.
