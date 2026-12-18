---
title: "Creator vesting, relayer-bound claims and a final auditor built and verified"
date: 2026-12-18
summary: "Phase 10 contracts and web migration done on Opus-high advised cook; redeploy still needs the owner's key"
---

# Creator vesting, relayer-bound claims and a final auditor built and verified

## What happened
Implemented the four contract changes (launcher v3.0.0, vault v2.0.0), migrated the web app, keeper and live-run script, and verified: 18 Foundry suites with 79 tests (forks included), Slither 66 results with no new class, Echidna 5 of 5 properties over 200,000 calls, 45 web tests, 20 Playwright tests.

## Decisions
- Counsel (Opus, high effort, not Fable) shaped the design: minimum vesting of 30 days, 12M launch gas, golden-vector test, real-Portal fork test first.
- After the Playwright failure on older raises, counsel advised gating on version() instead of catching errors, and using git rather than dual signing to cover the 3 Jan fallback. Two commits keep the contracts revertable on their own.
- Commits pushed to a feature branch because a hook blocks direct pushes to main.

## Next steps
Redeploy on 3 Jan needs the owner's key and funds; agent review of the diff on 2 Jan; keeper host still unnamed; hosted keeper-driven raise 3 to 5 Jan; proof retake and docs; posting organiser questions by 22 Dec is the owner's.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
