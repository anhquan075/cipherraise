---
title: Second red-team pass on the confidential Flap launcher plan
date: 2026-12-18
summary: "Four fresh reviewers, 32 raw findings merged to 15, all accepted by the owner and applied to plan text; no code changed"
---

# Second red-team pass on the confidential Flap launcher plan

## What happened

The owner returned on 18 Dec, reported that the first pass's reviewer panes looked frozen, and asked for the red team to be run again. Four unnamed background reviewers read the plan as the first pass and Validation Session 3 had left it. They returned 32 findings, merged to 15 (10 High, 5 Medium). The owner chose to apply all 15.

## What the second pass found in the first pass's own edits

- A claim that the keeper and the web app decide the abort case differently was false; both use the same rule.
- The owner's contract decision was dated before the contract review that should inform it.
- "Every FHE transaction type has run live" was false: the vault's relayed claim, abortLaunch, a refund after an abort and a share converted back have not.
- Three of the five contract options did not close their leak as worded (flat fee underflow, failed-raise total without a wallet-limit rule, contributor count re-creating the refusal-count leak).
- The first pass added more work than fits before the 4 Jan freeze, and a key rename that missed consumers.

## Decision

Plan text only. Five first-pass tasks cut (three demonstration scripts, repository scan, stricter problems() check, separate dress rehearsal, pre-audit-checks document). The 18 Dec test amounts are declared public demonstration values instead of being renamed away. Contract review closes 26 Dec; owner decision 27-28 Dec; default remains no contract change. New Phase 4 task: the web app must not report a reverted transaction as success.

## Next steps

- Owner: contract-change decision, Phase 7, second reviewer and keeper host, vesting no-go, commit and push.
- Not verified: the scope reviewer's capacity arithmetic, Flap's live floor multiplier for our factory, Zama relayer limits.
- AgentWiki publish skipped.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
