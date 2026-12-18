---
title: "Phase 8: keeper, privacy-floor meter, fuzzing, auditor view, mainnet gate"
date: 2026-12-17
summary: Items 1-5 built and tested; keeper on a live raise and a real auditor decrypt remain unproven.
---

# Phase 8: keeper, privacy-floor meter, fuzzing, auditor view, mainnet gate

## What happened
Built Phase 8 items 1 to 5. Item 6 (on-chain minimum contributors) stayed off and `contracts/src/` was not touched.

- Keeper: factory-wide discovery, `syncRevenue`, `abortStalledClose`, `/healthz`, Dockerfile, `docs/keeper.md`.
- Privacy-floor meter on the Raise page, plus an auditor view (`/auditor/:address`) and an auditor note shown before contributing.
- Slither (70 findings, none to fix) and Echidna (200,000 calls, 5 properties pass), written up in `docs/audit-phase4.md`.
- `docs/mainnet-readiness.md`.

## Things that bit
- The public BSC testnet RPC keeps about 12 hours of history and rejects 40,000-block log ranges. The keeper's first discovery failed on both; it now scans 10,000-block chunks and skips pruned ranges.
- wagmi batches reads through Multicall3, so the e2e RPC override had to decode `aggregate3` to change the launcher's answers.
- The first Echidna harness passed but never reached the hard cap or a refund payout (1-day sale, 11-day time jumps). A throwaway reachability check exposed it; the harness now uses a 30-day sale and boundary-biased amounts.
- I wrote two wrong claims into the mainnet doc (Flap factory enablement, mainnet fork tests) and corrected them against the plan and audit-phase3.

## Decision
Phase 8 stays in progress, not done.

## Next steps
- Run one testnet raise that names an auditor under the keeper: closes the live-keeper and real-auditor-decrypt gaps. Needs a funded wallet.
- Build the keeper image where the node base image can be pulled.
- Re-check the Zama operator-risk lead against a second source.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
