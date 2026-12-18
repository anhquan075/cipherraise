---
title: "Validation session 4: owner chooses a redeploy with vesting"
date: 2026-12-18
summary: "Eight questions answered; contract redeploy on 3 Jan with tip removal, fixed auditor, corrected descriptions and ungated creator vesting; new Phase 10; plan text only"
---

# Validation session 4: owner chooses a redeploy with vesting

## What happened

The owner ran plan validation again after the second red-team pass. 63 claims were checked against source: 58 verified, 2 failed and corrected with approval (a browser-test citation and a line range), 3 need the network or the owner. Eight questions were asked and answered.

## Decision

- One contract redeploy on 3 Jan: relayer tip removed and submitter bound in the signed claim (launcher and vault), auditor fixed at creation, two on-chain descriptions corrected.
- Creator vesting reopened and built in the same redeploy with no gate. The 18 Dec no-go recommendation was overruled.
- Phase 7 keeps its 5 Jan gate. Review steps are done by a subagent and labelled agent reviews. The keeper runs in a hosted container. The owner posts the organiser questions.
- New Phase 10 holds the contract work. All evidence is recorded again on the new deployment in 4-9 Jan.

## Risk recorded

The days before the 4 Jan freeze were already counted as overbooked; the redeploy and ungated vesting were added to them. A fallback to the 18 Dec deployment is proposed and awaits the owner's confirmation.

## Next steps

- Phase 10 tests first from 19 Dec; Phase 4 receipt helper.
- Owner: keeper host and key, fallback confirmation, organiser questions by 22 Dec, commit and push.
- AgentWiki publish skipped.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
