---
phase: 4
title: "Web app"
status: pending
priority: P1
effort: "10d half time (29 Dec-7 Jan), role Y"
dependencies: [2]
---

# Phase 4: Web app

## Overview

A web app that lets a person create a raise, contribute an encrypted amount, see their own credited amount, trigger the public steps after the deadline, claim tokens & `CrowdTaxVault` tax dividends via `claimTo(recipient)` or EIP-712 gasless relay, and convert their share back to a plain token — PLUS a 30-second zero-wallet Judge Sandbox with live dual-chain Portal telemetry and an interactive Privacy Leak Comparator. It also carries the launch-page component Flap asks for and the page that states what stays visible.<!-- Updated: Validation Session 1 - Added P1 CrowdTaxVault + EIP-712 claimTo UI and 30s Judge Sandbox -->

## Requirements

- Functional: create a raise. The form is built from the factory's `launcherDataSchema()`; the app mines the salt in a Web Worker and sends `Portal.newLauncher`.
- Functional: contribute in two guided steps: wrap the quote asset, then send the encrypted contribution (one transfer-with-callback on the confidential token; no approval step). The app explains why wrapping earlier and in a different amount is better.
- Functional: "My contribution" decrypts the wallet's own credited amount through the Zama SDK (the user signs a decryption request). If it did not grow after a contribution, the app says a limit or the balance was the cause and that the funds came back.
- Functional: the raise page warns when there are few contributors: whoever controls all the other wallets can work out the remaining one's amount from the total.
- Functional: the unwrap screen says that converting a whole share to plain tokens shows its size, and from it the contribution.
- Functional: raise page: state, deadline, number of contributors, minimum raise, and after the reveal the total. Never an individual amount.
- Functional: after the deadline, one "Close and launch" button runs the same steps as the keeper, for anyone.
- Functional: claim, then "My share" (decrypt), then unwrap part or all of it, supporting `claimTo(recipient)` and EIP-712 gasless relayed claim signing (`0-500 bps` relayer tip) to a fresh recipient address, plus a `CrowdTaxVault` dividend panel (reads `vaultUISchema()`, decrypts claimable `cQUOTE` dividends, and executes `claimTo` / EIP-712 relay). On the ledger path (Phase 3) there is no claim step: "My share" reads the launcher's ledger and the unwrap screen runs the two-step withdrawal instead.
- Functional: 30-second Judge Sandbox (zero-wallet interactive walkthrough): simulates commit/contribute/reveal/launch/claim without needing wallet funds, runs live dual-chain (`56` & `97`) Flap Portal `eth_call` telemetry (`version()`, `SALT_LOCK_FEE()`, `featureFlags()`), exposes the in-browser `0x7777` CREATE2 salt miner & EIP-712 front-run tamper tester, and renders a side-by-side **Privacy Leak Comparator** (Plaintext Presale vs Commit-Reveal like ShadowFlap/SealedFlap vs CipherRaise Zama FHE calldata/events).
<!-- Updated: Validation Session 1 - Added claimTo/EIP-712, CrowdTaxVault panel, and 30s Judge Sandbox -->
- Functional: Flap's `Launcher` component from Flap's UI template, so the raise renders on a Flap-style launch page.
- Functional: a "What stays visible" page with the text from the architecture document.
- Non-functional: BSC testnet only; the app refuses other chains.
- Non-functional: no backend. Static hosting. The Zama SDK uses the `bscTestnet` preset and the hosted testnet relayer.
- Non-functional: every waiting state (encryption in the browser, decryption by the network) shows progress and can be resumed after a reload.

## Architecture

```
apps/web
  wagmi + viem (chain 97)  ── wallet
  @zama-fhe/sdk  createConfig({ chains: [bscTestnet],
                                relayers: { [bscTestnet.id]: web() } })
        encrypt input ── contribute
        user decryption ── my contribution, my share
        publicDecrypt ── close and launch, finalise unwrap
  salt worker ── mines a salt for the 7777 suffix
  flap launcher component ── reads launcher.description()
```

Screens: Home (list of raises from factory events), Judge Sandbox (30s zero-wallet demo, live dual-chain Portal telemetry, `0x7777` salt miner, Privacy Leak Comparator), Create, Raise (contribute, status, close and launch, claim & `claimTo`, `CrowdTaxVault` dividends), Wallet (wrap, unwrap, balances), What stays visible.<!-- Updated: Validation Session 1 - Added Judge Sandbox & Vault screens -->

The app holds no secret. A reload reads the launcher's state from the chain and continues.

## Related Code Files

- Create: `apps/web/src/lib/zama.ts` (SDK config, encrypt, user decrypt, public decrypt)
- Create: `apps/web/src/lib/contracts.ts` (ABIs and addresses from `contracts/deployments/bsc-testnet.json`)
- Create: `apps/web/src/lib/post-deadline-steps.ts` (shared with `scripts/keeper.ts`)
- Create: `apps/web/src/workers/salt.worker.ts`
- Create: `apps/web/src/pages/{Home,Sandbox,Create,Raise,Wallet,Visible}.tsx`
- Create: `apps/web/src/components/{ContributeSteps,MyAmount,RaiseStatus,ClaimPanel,VaultPanel,PortalTelemetry,LeakComparator,FlapLauncher}.tsx`
<!-- Updated: Validation Session 1 - Added Sandbox, VaultPanel, PortalTelemetry, and LeakComparator components -->
- Create: `apps/web/e2e/flow.spec.ts` (Playwright with a test wallet on testnet)

## Implementation Steps

1. **29-30 Dec.** Scaffold; wallet connection; chain guard; SDK config. Prove one encrypt and one user decrypt against the Phase 2 testnet deployment from the browser.
2. **31 Dec-1 Jan.** Wallet page: wrap, unwrap, confidential balance. Contribute steps on the Raise page. "My contribution".
3. **2 Jan.** Create page: schema-driven form, salt worker, `newLauncher`. Home list from events.
4. **3-4 Jan.** Post-deadline steps shared with the keeper; "Close and launch" button with progress and resume, including the abort-and-refund case.
5. **5 Jan, scope checkpoint (X and Y).** Confirm `CrowdTaxVault` + EIP-712 UI wiring and Judge Sandbox polish, and decide Phase 7 (Four.meme) go or no-go. Re-read Flap's track page for final requirements. Search HackQuest for new Flap and Zama entries.
6. **5-6 Jan.** Claim (`claimTo` & EIP-712 relay), `CrowdTaxVault` dividend panel, Judge Sandbox (live dual-chain Portal telemetry + Privacy Leak Comparator), and "My share" against the Phase 3 deployment (ready 4 Jan). Flap's `Launcher` component from the template branch Flap confirmed; "What stays visible" page; empty, loading and error states; copy pass.
<!-- Updated: Validation Session 1 - Standalone checkpoint + Sandbox & Vault UI integration -->
7. **7 Jan.** Deploy to static hosting. Playwright flow on testnet: create, two contributions, close and launch, claim. One person outside the project tries it cold and their stumbles are fixed.

## Success Criteria

- [ ] From a clean browser profile, a user creates a raise, contributes, and after the deadline launches and claims, on BSC testnet.
- [ ] "My contribution" and "My share" show the right values to their owner and nothing to anyone else.
- [ ] No screen, network request or console log shows another wallet's amount.
- [ ] A reload during any waiting state resumes correctly.
- [ ] The raise renders in Flap's launcher component.
- [ ] Judge Sandbox runs the end-to-end simulation, live dual-chain (`56` & `97`) Portal telemetry, `0x7777` salt miner, and Privacy Leak Comparator cleanly in under 30 seconds with zero wallet connected.
- [ ] `claimTo(recipient)` and EIP-712 gasless `claimToWithSig()` work for both token shares and `CrowdTaxVault` tax dividends.
- [ ] The Playwright flow passes twice in a row.<!-- Updated: Validation Session 1 - Added Sandbox & Vault/EIP-712 success criteria -->

## Risk Assessment

| Risk | Signal | Response |
|---|---|---|
| The SDK's browser encryption is heavy or slow | First encrypt takes tens of seconds | Load and warm it on page open; progress text; measured time goes into the README |
| Wallets reject or mangle the decryption signature request | User decrypt fails on one wallet | Support and test two wallets (MetaMask, Rabby); document the rest as untested |
| Flap's UI template branch is unclear or changes | No answer from Flap by 2 Jan | Use the branch named in Flap's November track; keep our own page as the primary UI |
| Wrap-then-contribute confuses users | The cold tester stalls | One guided panel with both steps; wrap stays a separate transaction on purpose, with the reason shown |
| Judge Sandbox claims look synthetic | Judge confuses sandbox with live chain | Label Sandbox mode clearly (`SIMULATED`), link directly to live BSC Testnet explorer hashes and live dual-chain Portal `eth_call` telemetry |
<!-- Updated: Validation Session 1 - Replaced parallel-project staffing risk with Judge Sandbox clarity risk -->

Rollback: the script-driven flow from Phase 3 is the fallback demo. An unfinished app screen is hidden, not shipped half-working.
