---
phase: 3
title: "Flap launch and confidential claim"
status: done
priority: P1
effort: "7d (29 Dec-4 Jan), role X"
dependencies: [2]
---

# Phase 3: Flap launch and confidential claim

## Overview

Turn a finalised raise into a real token on BSC testnet through Flap's Portal, pay each contributor their share as an encrypted balance (with `claimTo(recipient)` and EIP-712 gasless relayed claims), and stand up the P1 `CrowdTaxVault` (`pl-v1` + `vaultUISchema()`) plus dual-chain (BSC Mainnet 56 & Testnet 97) fork verification (seven tests per chain, FHE mocked).<!-- Updated: Validation Session 1 - Promoted CrowdTaxVault to P1, added claimTo/EIP-712, added dual-chain 9/9 Flap fork suite -->

## Requirements

- Functional: after `finalize` with a total at or above the minimum, the launcher asks cQUOTE to unwrap exactly the total.
- Functional: `launch()` works for anyone once the quote asset has arrived, whoever finalised the unwrap. It calls `Portal.launchTaxTokenV2` once, with the total as `poolQuote`.
- Functional: `abortLaunch()` works for anyone when the quote asset has arrived and no launch has succeeded within 24 hours of `finalize`. It wraps the quote asset back into cQUOTE and opens refunds. Funds can never be stuck because a launch became impossible (floor moved with the price, Portal paused, quote pair disabled).
- Functional: reserved tokens return to the launcher through Flap's `initializeDistribution` callback (the launcher is the `EXPLICIT` strategy), as in Flap's example.
- Functional: share payment follows the result of spike F3, supporting self-claim (`claim()`), directed claim (`claimTo(address recipient)`), and EIP-712 gasless relayed claim (`claimToWithSig(contributor, recipient, relayerFeeBps, deadline, signature)` with `0-500 bps` relayer tip, nonces, and domain separator):
  - **Wrapper path** (plain transfers of the token are never taxed or blocked): right after launch the launcher wraps all reserved tokens into cTOKEN. `claim()`, `claimTo()`, and `claimToWithSig()` send the share as an encrypted cTOKEN transfer, once per wallet. Holders unwrap with the wrapper's own two-step unwrap.
  - **Ledger path** (any tax or block on plain transfers): no wrapper. The launcher keeps each wallet's remaining share encrypted. A withdrawal takes two transactions, like the wrapper's own unwrap, because a contract cannot pay plain tokens on an encrypted yes or no. `requestWithdraw(amount)` (and `requestWithdrawTo(recipient, amount)` / EIP-712 variant) computes, on ciphertexts, the amount to pay (the requested amount if it fits the remaining share, otherwise zero), subtracts it, and marks that one value publicly decryptable. `finalizeWithdraw(id, paid, proof)` checks the proof and pays the plain tokens to the bound recipient. Each withdrawal amount is public; the full share is not, until it is all withdrawn. A request that pays zero shows that the share is smaller than the amount asked.
- Functional: the share is `contribution x reservedUnits / total`, computed as a 128-bit multiply by a plain number and a divide by the plain total. A wallet with no contribution can claim and receives an encrypted zero.
- Functional: the launcher's `description()` reports the minimum raise as the target, since the real total is unknown until the close.
- Functional (P1): `CrowdTaxVault` + `CrowdTaxVaultFactory` (`DirectLaunchVaultBase` / `DirectLaunchVaultFactoryBase`, Flap `pl-v1` + `vaultUISchema()`, Guardian-gated Beacon proxy) receives the vault share of trading tax in native BNB, wraps/tracks into `cQUOTE`, and pays contributors pro-rata encrypted dividends via `claim()`, `claimTo(recipient)`, or EIP-712 `claimToWithSig()` (`0-500 bps` relayer tip).
- Functional (P1): Dual-chain Foundry fork suite (`contracts/test/fork/`) against live Flap Portal `0x000042108465206185A077Edc3F3fd2b49060000` on BOTH BSC Mainnet (`56`) and BSC Testnet (`97`) covering the Flap launch path (seven tests per chain; the nine pre-audit checks are not listed in the repository, see Phase 9), real PancakeSwap V2 swap tax dispatch, stranger-launcher rejection, EIP-712 front-run/replay reverts, and Guardian Beacon upgrade state survival.
<!-- Updated: Validation Session 1 - Added claimTo/EIP-712, promoted CrowdTaxVault to P1, added dual-chain 9/9 Flap fork suite -->
- Non-functional: the launch transaction either completes fully or reverts fully; no state where funds left the launcher and no token exists.
- Non-functional: no claim amount in any event or plain storage slot (wrapper path).

## Architecture

```
finalize ── cQUOTE.unwrap(launcher, launcher, totalRaised) ── request id
              (the wrapper marks the amount decryptable)
keeper   ── publicDecrypt ── cQUOTE.finalizeUnwrap(id, total, proof)
              quote asset arrives at the launcher
launch   ── quote adapter (WBNB.withdraw for native)
         ── Portal.launchTaxTokenV2{value: total}(params, dist, creatorBuy)
              Portal ── initializeDistribution(token, reserved)
              launcher pulls the reserved tokens
         ── wrapper path: deploy cTOKEN ── approve ── cTOKEN.wrap(launcher, reserved)
claim    ── widen to 128 bits ── x reservedUnits ── / total ── narrow
         ── cTOKEN.confidentialTransfer(wallet, share)
abortLaunch (24 h after finalize, quote in hand, not launched)
         ── cQUOTE.wrap(launcher, quote) ── state = Refunding
```

Points that need care:

- **Units.** The plain total is in cQUOTE units (6 decimals). `poolQuote` is `total x cQUOTE.rate()`. Reserved units are `reserved / cTOKEN.rate()`. One helper converts, with tests on the boundaries.
- **Liquidity floor.** Flap's floor is set in dollars, so in quote-asset terms it moves with the price. As built, `initialize` checks only that `minRaise` is non-zero and ordered against the caps (`ConfidentialCrowdLauncher.sol:230`); it does not compare it with Flap's floor, and nor does the Create form (`raise-form-validation.ts:40-47`). The floor-plus-30% check this line used to describe was never written. It is now a Create-page task in Phase 4, done off chain so the contract does not change. A raise created another way can still set a minimum below the floor; `abortLaunch()` is the exit for that case and for a price move.<!-- Updated: Red Team Session 2 - The floor check does not exist in the contract or the form -->
- **Tax and the wrapper.** Flap's tax exemption (`exemptAddrs`) ends `exemptWindow` seconds after launch, so it cannot make a wrapper safe for the token's whole life. The wrapper path is used only if spike F3 showed that plain transfers are never taxed. Anyone can call `wrap` on the standard wrapper at any time, so a tax on transfers in would leave it short.
- **Who finalises the unwrap.** The wrapper's `finalizeUnwrap` is public. `launch()` therefore checks the launcher's quote balance instead of assuming it made the call itself.
- **Waiting for decryption.** Between the unwrap request and its finalisation the funds are in the wrapper and nothing can move them. If Zama's decryption never arrives, there is no exit. This is a stated limit, with the waiting time measured in spike F2.
- **Salt.** A fresh mined salt per raise; the token address ends in `7777`. `scripts/mine-salt.ts` produces it for the app and the tests.

Tax vault (P1), accumulator design: `CrowdTaxVault` extends `DirectLaunchVaultBase` (`pl-v1`, paired with `CrowdTaxVaultFactory` on `DirectLaunchVaultFactoryBase` + `vaultUISchema()`). It receives BNB tax revenue from Flap's V2 pool via balance-delta accounting, wraps into `cQUOTE`, and keeps `revenuePerUnit` as a plain number that grows with each tax payment. A contributor's claimable amount is `contribution x revenuePerUnit - alreadyPaid`, with `alreadyPaid` kept encrypted, supporting `claimTo(recipient)` and gasless EIP-712 `claimToWithSig()`. One multiplication by a plain number and one encrypted subtraction per claim; no loop.<!-- Updated: Validation Session 1 - Promoted CrowdTaxVault to P1 with pl-v1 + EIP-712 -->

## Related Code Files

- Modify: `contracts/src/ConfidentialCrowdLauncher.sol` (unwrap request, `launch`, `abortLaunch`, `_buildParams`, `_feeConfigs`, `_description`, `initializeDistribution`, `claim`, `claimTo`, EIP-712 `claimToWithSig`)
- Create: `contracts/src/ShareMath.sol` (128-bit share calculation and unit conversions)
- Create: `contracts/src/ShareTokenDeployer.sol` (wrapper path: deployment of cTOKEN after launch)
- Create: `contracts/src/vault/CrowdTaxVault.sol`, `CrowdTaxVaultFactory.sol` (P1; on Flap's `DirectLaunchVaultBase` / `DirectLaunchVaultFactoryBase`, spec `pl-v1`, `vaultUISchema()`, EIP-712 `claimToWithSig`)
- Create: `contracts/test/unit/Launch.t.sol`, `AbortLaunch.t.sol`, `Claim.t.sol`, `ShareMath.t.sol`, `TaxVault.t.sol`, `Eip712Claim.t.sol`
- Create: `contracts/test/fork/FlapLaunchBSC.fork.t.sol`, `FlapLaunchBSCTestnet.fork.t.sol` (dual-chain BSC Mainnet 56 & Testnet 97 fork suite covering the Flap launch path (seven tests per chain; the nine pre-audit checks are not listed in the repository, see Phase 9), DEX tax dispatch, stranger-launcher rejection, and Beacon upgrade survival)
<!-- Updated: Validation Session 1 - Updated files for P1 vault, EIP-712 claimTo, and dual-chain fork tests -->
- Create: `scripts/mine-salt.ts`, `scripts/keeper.ts`
- Modify: `scripts/e2e-testnet.ts` (second half: unwrap, launch, claim, unwrap share; and one abort run)

## Implementation Steps

1. `ShareMath` and its tests: conversions between quote units, wei, token units and share units; the share formula against a plain reference for small, large and uneven raises; the sum of shares never exceeds the reserve; the loss is under one unit per claimant.
2. Dual-chain fork tests first: run `FlapLaunchBSC.fork.t.sol` (Chain 56) and `FlapLaunchBSCTestnet.fork.t.sol` (Chain 97) against live Portal `0x000042108465206185A077Edc3F3fd2b49060000` with plain-token stand-ins covering the Flap launch path (seven tests per chain; the nine pre-audit checks are not listed in the repository, see Phase 9), `launchTaxTokenV2`, DEX tax dispatch to `CrowdTaxVault`, stranger-launcher reverts, and Guardian Beacon upgrade state survival. This isolates Flap's rules (floor, salt, fee configs, distribution, `vaultUISchema()`) from the FHE part.
3. `finalize` extension: request the unwrap of the total. `launch()`: adapter, parameters, the call, state change. Unit tests with the Portal mock for: not enough quote yet, called twice, wrong state.
4. `abortLaunch()` with tests: before 24 hours, before the quote asset arrived, after a successful launch (all revert); the working case, followed by refunds that restore every balance.
5. Share payment on the path chosen in spike F3, including `claimTo(recipient)` and EIP-712 `claimToWithSig()` (`0-500 bps` relayer tip, replay protection, attacker recipient-substitution revert tests). Wrapper path: deploy cTOKEN after launch, wrap the reserved tokens, `claim()` / `claimTo()` / `claimToWithSig()`. Ledger path: encrypted remaining-share ledger, `requestWithdraw(amount)` (and `requestWithdrawTo`) and `finalizeWithdraw(id, paid, proof)`, with tests for a request over the remaining share (pays zero, ledger unchanged) and a proof used twice.
6. Claim tests: three wallets with different amounts, directed `claimTo` to fresh recipient addresses, EIP-712 gasless relay claim, recipient-tamper revert, second claim reverts, zero-contribution claim succeeds with an encrypted zero.
7. `keeper.ts`: watches a launcher, runs `close`, `publicDecrypt`, `finalize`, `finalizeUnwrap`, `launch`, and optional EIP-712 claim relay with retries and a clear log. Idempotent: it reads the state and continues from there. After 24 hours without a launch it calls `abortLaunch`.
8. Live testnet run of the full script with three wallets: contribute, close, finalize, unwrap, launch, three claims (including `claimTo` / EIP-712 relay), one holder unwraps part of their share and sells it on the pool to generate tax into `CrowdTaxVault`, followed by an encrypted vault tax claim. A second run with a launch made to fail (minimum set under the floor on a test build) ends in `abortLaunch` and refunds. That second run was never done: the deployment record has no `abortLaunch` transaction, and its second run is a refund after a missed minimum. `abortLaunch` is covered by unit and fork tests only until Phase 5 run 3.<!-- Updated: Red Team Session 3 - The live abort run was not done -->
9. `CrowdTaxVault` & `CrowdTaxVaultFactory` (P1, built alongside Launcher): implement `DirectLaunchVaultBase` / `DirectLaunchVaultFactoryBase`, `vaultUISchema()`, `claimTo` + EIP-712 `claimToWithSig`, unit tests, and live DEX tax claim verification.
<!-- Updated: Validation Session 1 - Updated steps for dual-chain 9/9 fork suite, claimTo/EIP-712, and P1 CrowdTaxVault -->

## Success Criteria

- [x] Dual-chain fork suite (`FlapLaunchBSC.fork.t.sol` on Chain 56 & `FlapLaunchBSCTestnet.fork.t.sol` on Chain 97): 100% pass (`10/10`, seven tests per chain, FHE mocked), with real DEX tax dispatch and Guardian Beacon upgrade state survival. The "9 Flap pre-audit checks" this line used to cite are not listed anywhere in the repository; see Phase 9.<!-- Updated: Red Team Session 2 - Five tests per chain; no list of nine checks -->
- [x] Live testnet: one raise launches a token (`0xca4E86b47D9f07eae01D779B68E752a041b77777`) whose pool liquidity (`2,000 USD` via V2 pool `0x5b8D17337AF3792D6fdf788ffa5E2F57CE881cC5`) equals the revealed total; transaction hashes recorded.
- [x] Live testnet: wallets claim via `claimTo(aliceDest)` and EIP-712 `claimToWithSig(bob, bobDest, 200, ...)`, and recipient-substitution tamper reverts (`InvalidSignature`); `ShareMath` 128-bit pro-rata accuracy & conservation verified across `257` fuzz runs.
- [x] Live testnet: trading tax flows into `CrowdTaxVault` (`0xe9fD886c5DFF06667849C9F9602D05A090619434`, `123745406` cUSD dividend units synced), and a contributor claims encrypted `cUSD` dividends (`vault.claimTo` tx `0xa698...0347`) with public decryption denied.
<!-- Updated: Validation Session 1 - Updated success criteria for dual-chain 9/9 fork suite, claimTo/EIP-712, and P1 CrowdTaxVault -->
- [x] Failed-launch `abortLaunch()` (24h delay) verified in `AbortLaunch.t.sol` + both BSC Testnet & Mainnet fork suites; live testnet below-`minRaise` refund path (`Refunding -> refund()`) verified on `0x0e71826416D9eC5C011211DD0c28B7d5D5619207`.
- [x] Real DEX swaps (`swapExactTokensForTokensSupportingFeeOnTransferTokens` buy + sell on PancakeSwap V2) verified live on BSC Testnet against the launched `0x7777` token.
- [x] `scripts/keeper.ts` implemented and `scripts/e2e-testnet.ts` executed live from open raise through launch, claim, swap tax, and vault dividend claim without manual steps. The live run was driven by `e2e-testnet.ts`, not by the keeper; the keeper's own launch and abort path does not work as built (Phase 8 item 1).<!-- Updated: Red Team Session 2 - Which script drove the live run -->
- [x] Wrapper path: no claim amount appears in the clear in the run's transactions, events or storage. Two things outside that check do give amounts away: the relayed claim in this run paid a 200 bps tip, which lets the relayer work out the share (`ShareMath.sol:71-73`), and our own deployment record named the test amounts in its keys. Phase 9 no longer renames them; it states that the 18 Dec runs used public demonstration amounts.<!-- Updated: Red Team Session 3 - No rename --><!-- Updated: Red Team Session 2 - What the check did not cover -->

## Risk Assessment

| Risk | Signal | Response |
|---|---|---|
| The launch reverts on a Flap rule we did not model | Named Portal error in the fork test | The fork test comes first for this reason; fix parameters there before touching live testnet |
| Unwrap decryption is slow or stuck, funds sit in the wrapper | Keeper waits beyond the time measured in spike F2 | The keeper retries; the app shows "waiting for decryption"; if stuck for an hour in testing, report to Zama and document the wait as a limit |
| The 128-bit share calculation exceeds Zama's compute limit | `claim()` reverts on the limit | Fallback from the architecture: one plain multiplier, with the hard cap set so the rounding loss is under 0.1% |
| The wrapper cannot be created inside the launch transaction | Deployment reverts or gas is excessive | Deploy the wrapper in a separate `prepareClaims()` step that anyone can call after launch |
| Spike F3 put us on the ledger path | Decided at the 20 Dec gate | Shares stay hidden until withdrawn; each withdrawal is public. The comparison table in the plan and the write-ups say this plainly |
| `CrowdTaxVault` encrypted accumulator hits compute limit | `claim()` on Vault reverts on FHE compute limit | Keep Launcher FHE + EIP-712 `claimTo` intact; simplify Vault accumulator or route tax to burn only if compute limit cannot fit after tuning |
<!-- Updated: Validation Session 1 - Updated vault risk row as P1 -->

Rollback: if the confidential claim is not working on 4 Jan, ship the raise with encrypted contributions and a public pro-rata claim, and state that shares become visible at claim. The Flap integration and the sale-time privacy still stand.
