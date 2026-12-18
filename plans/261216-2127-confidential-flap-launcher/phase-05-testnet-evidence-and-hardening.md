---
phase: 5
title: "Testnet evidence and hardening"
status: pending
priority: P1
effort: "6d (6-11 Jan), roles X and Y"
dependencies: [3, 4]
---

# Phase 5: Testnet evidence and hardening

## Overview

Produce the evidence judges can check in minutes: three recorded runs on BSC testnet (a launch with `CrowdTaxVault` tax claim + `claimTo` / EIP-712 relay, a refund, an abort) with every transaction hash, dual-chain (BSC Mainnet 56 & Testnet 97) 9/9 Flap pre-audit fork test output, a script that shows no amount leaks, a script that shows an outsider cannot decrypt, a written threat model, and a review of the contracts by the person who did not write them. Code freeze on 12 Jan.<!-- Updated: Validation Session 1 - Added CrowdTaxVault P1, EIP-712 claimTo, and dual-chain 9/9 fork suite evidence -->

## Requirements

- Functional: an evidence run with at least five wallets and different amounts, through the hosted app where possible, recorded on video — including `claimTo(recipient)`, an EIP-712 relayed claim (`0-500 bps` tip), a real swap generating tax into `CrowdTaxVault`, and an encrypted `CrowdTaxVault` dividend claim.
- Functional: dual-chain Foundry fork suite (`FlapLaunchBSC.fork.t.sol` on Chain 56 & `FlapLaunchBSCTestnet.fork.t.sol` on Chain 97) passing 100% across all 9 Flap pre-audit checks, Beacon upgrade state survival, and EIP-712 recipient-tamper / replay reverts, with output committed under `evidence/fork-suite.txt`.
<!-- Updated: Validation Session 1 - Added Vault, EIP-712 claimTo, and dual-chain fork evidence requirements -->
- Functional: `check-no-amount-leak.ts` takes the run's addresses, scans every transaction input, event and the launcher's storage, and fails if any known contribution or share amount appears in the clear. Each test wallet wraps a different amount from the one it contributes; otherwise the public wrap amount would equal the contribution and the check would prove nothing.
- Functional: `check-decrypt-denied.ts`: a wallet that is not the owner asks Zama to decrypt another wallet's contribution and share, and is refused. The absence of a plain number alone is weak evidence; this shows the access rule.
- Functional: a second run that ends in refund, and a third that ends in `abortLaunch` and refund.
- Functional: `docs/threat-model.md`: what is hidden, from whom, what stays public, trust assumptions, misuse risks and mitigations, limits.
- Functional: README complete: what it is, quick start, how to reproduce the run, addresses, versions, limits, prior work and attribution (Flap's example contracts, OpenZeppelin, Zama), next milestone.
- Functional: contracts verified on the testnet explorer.
- Non-functional: no known high-severity issue open at freeze. Every accepted limit is written down.

## Architecture

Evidence layout:

```
evidence/testnet-run-1/
  addresses.json        factory, launcher, cQUOTE, token, pool, cTOKEN
  transactions.md       step, wallet label, hash, explorer link
  amounts.private.json  the plain amounts the test wallets used. Git-ignored during
                        the run, committed after it: the leak check needs them
  leak-check.txt        output of check-no-amount-leak.ts
  timings.md            encryption, each decryption, total time from deadline to launch
evidence/testnet-run-2-refund/   same layout
evidence/testnet-run-3-abort/    same layout
```

Review checklist for the contracts (the reviewer is Y, or another engineer who did not write the contracts):

| Area | Question |
|---|---|
| Ciphertext access | Can any address other than the owner, the launcher/vault and the auditor decrypt a contribution, share, or dividend? |
| Reveal | Is the total the only value ever made publicly decryptable by our contracts? |
| Inference | Can someone learn an amount from behaviour: a revert, gas used, a balance change in the clear, the order of events? |
| Small sets | What does the total reveal with one, two or three contributors, or when one party controls all wallets but one? Is the warning shown? |
| Crediting | Can anyone but the cQUOTE contract call the contribution callback? Can a refused contribution be both returned and credited? |
| EIP-712 & `claimTo` | Do `claimToWithSig` on both Launcher and `CrowdTaxVault` bind `contributor`, `recipient`, `relayerFeeBps <= 500`, `nonce`, `deadline`, and `block.chainid` + `verifyingContract`? Are address visibility limits stated honestly? |
| Funds | Can funds be stuck in any state other than the wait for an unwrap decryption? Does `abortLaunch` work in every case where `launch` cannot? Can anyone but the Portal trigger the distribution callback? |
| Share math & Vault | Do the shares ever sum to more than the reserve? Does `CrowdTaxVault` balance-delta `_sync()` resist reentrancy and double-counting? What is lost to rounding in the worst case? |
| Replay | Can a proof, nonce, or claim be used twice? |
| Flap rules | Factory spec version (`lf-v1` / `pl-v1`), beacon, Guardian-only upgrade, salt lock, floor, `vaultUISchema()`, 9/9 pre-audit checks |
<!-- Updated: Validation Session 1 - Removed parallel-project team reference; added EIP-712/Vault/Flap 9/9 checklist items -->

## Related Code Files

- Create: `scripts/check-no-amount-leak.ts`, `scripts/check-decrypt-denied.ts`
- Create: `evidence/testnet-run-1/*`, `evidence/testnet-run-2-refund/*`, `evidence/testnet-run-3-abort/*`
- Create: `docs/threat-model.md`, `docs/limits.md`
- Modify: `README.md`
- Create: `contracts/test/unit/Inference.t.sol` (gas and revert behaviour must not depend on the amount where we control it)
- Create: `.github/workflows/ci.yml` (build, unit tests)

## Implementation Steps

1. **6-7 Jan.** Leak-check script, tested first on a deliberately leaky dummy contract so we know it can fail. Inference tests.
2. **7-8 Jan.** Contract review by the second person against the checklist. Findings fixed or written into `docs/limits.md`.
3. **8 Jan.** Redeploy the final contracts to BSC testnet; verify on the explorer; update the deployments file and the app.
4. **9 Jan.** Evidence run 1: five wallets, hosted app, screen recording. Then the leak check and the decrypt-denied check. Evidence run 2: refund. Evidence run 3: abort and refund (script-driven; it waits out the 24 hours, so start it on 8 Jan).
5. **10 Jan.** Threat model and README from the architecture document and the review. Timings table from the run.
6. **11 Jan.** CI green on a fresh clone. A second machine reproduces the quick start. Fix what breaks. Freeze at the end of 12 Jan; after that only fixes for broken submission items.

## Success Criteria

- [ ] Run 1 complete: launch, five claims (incl. `claimTo` & EIP-712 relay), swap tax generation, and `CrowdTaxVault` claim on BSC testnet, hashes in `transactions.md`.
- [ ] Dual-chain (56 & 97) 9/9 Flap pre-audit fork suite passes 100% (`evidence/fork-suite.txt`).
<!-- Updated: Validation Session 1 - Added Vault, EIP-712, and dual-chain fork success criteria -->
- [ ] Leak check passes on run 1 and fails on the leaky dummy. Decrypt-denied check passes.
- [ ] Run 2 complete: refund path, balances restored.
- [ ] Run 3 complete: abort path, balances restored.
- [ ] Review checklist filled, with each finding fixed or listed as a limit.
- [ ] Contracts verified on the explorer; addresses in the README.
- [ ] A fresh clone builds, tests pass, and the quick start works on a second machine.

## Risk Assessment

| Risk | Signal | Response |
|---|---|---|
| The review finds an inference leak (for example gas differs when the limit zeroes a contribution) | Inference test or reviewer | Fix if it is in our code; if it is inside the token or Zama's library, document it as a limit with the size of the leak |
| Zama's testnet or Flap's Portal is down on the evidence day | Run fails for reasons outside our code | The run is recorded, not live: try again on 10 or 11 Jan; keep the Phase 3 script run as backup evidence |
| Testnet funds run out during repeated runs | Wallets empty | Keep a reserve from Phase 1 for exactly two full runs; reuse refunded funds |
| Hardening turns into new features | New code after 9 Jan | Only fixes after the evidence run; anything else goes to "next milestone" in the README |

Rollback: if the final redeploy on 8 Jan misbehaves, use the Phase 3 deployment for the evidence run and say which commit it was built from.
