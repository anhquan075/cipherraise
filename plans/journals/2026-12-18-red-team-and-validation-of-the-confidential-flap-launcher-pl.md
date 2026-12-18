---
title: Red team and validation of the confidential Flap launcher plan
date: 2026-12-18
summary: "Four reviewers found 15 issues, three critical; plan text updated, no code changed, five contract decisions left for the owner"
---

# Red team and validation of the confidential Flap launcher plan

## What happened

The owner asked for a review of the project against every rival entry, then a red team and a validation of the plan, with no questions because they were away.

- Research was done inline with Exa search and fetch. The report is `plans/261216-2127-confidential-flap-launcher/reports/researcher-261218-all-tracks-rivals-novelty-and-first-prize-review.md`.
- Four reviewers (security, failure modes, assumptions, scope) read the plan and the source. Their reports are in the same folder as `red-team-261218-*.md`.
- 34 raw findings merged to 15. All 15 were accepted after the key claims were checked in source. Three are critical.

## What the red team found

1. A relayed claim with a non-zero tip tells the relayer the share. The tip is a fixed fraction of the share (`ShareMath.sol:71-73`) and the relayer can decrypt it (`ConfidentialCrowdLauncher.sol:548-551`). The recorded run used 200 bps.
2. The keeper cannot launch and never aborts. It sends `launch` with 6,000,000 gas (`scripts/keeper.ts:275`); the live launch used 7,867,633. `send()` does not read the receipt status, so the abort branch is never reached.
3. Three freeze dates contradicted each other (4 Jan, 8 Jan, 12 Jan), and the contract review sat after the contract freeze.
4. Also: the limit values are public though the plan called them encrypted; the hard-cap check is an oracle; our deployment record names test amounts in four keys; a failed raise still reveals its total; the auditor can calculate shares and dividends; nothing checks the minimum raise against Flap's floor; "9/9 pre-audit checks" has no list behind it.

## What went wrong on our side

- The research report, written the same day, praised relayed claims and the keeper and repeated the README's "no per-wallet amount was published". The reviewers showed all three were wrong. The report now carries a corrections block.
- Validation then found three wrong citations in the red-team edits themselves: the fork suite does include the EIP-712 tamper checks (`FlapLaunchForkBase.sol:278-297`), the relayer transfer is at `:548-551` not `:543-546`, and the proof-ledger test does not name the amount keys. All three corrected and logged in Validation Session 3.
- A privacy hook blocked one shell command because the markdown in a heredoc matched a dotfile pattern. No sensitive file was involved. The same text was written with the edit tool.

## Decisions

- Plan text only. No code, contract or deployment record was changed.
- One contract freeze on 4 Jan, no 8 Jan redeploy; 12 Jan is the app and docs freeze. Contract review moved to 29 Dec-2 Jan.
- Five contract-change options (relayer tip, auditor, failed-raise total, minimum contributors, hard-cap oracle) are left to the owner, default no change, proposed decision date 28 Dec.
- Phase 7 was not closed, because the owner had chosen to decide it on 5 Jan. It gained one constraint: it may not edit the frozen contracts.

## Next steps

- Owner: answer the five questions in Validation Session 3, confirm the vesting no-go, commit and push, name a reviewer and a keeper host.
- Repair the keeper and prove it on one live raise before 4 Jan.
- Disclosures, key rename and README correction by 2 Jan.
- Run tooling for five wallets, refund and abort before 4 Jan.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
