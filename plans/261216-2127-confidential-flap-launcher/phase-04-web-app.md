---
phase: 4
title: "Web app"
status: in-progress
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
- Functional: claim, then "My share" (decrypt), then unwrap part or all of it, supporting `claimTo(recipient)` and EIP-712 gasless relayed claim signing (no tip; the signature names the address allowed to submit it, Phase 10) to a fresh recipient address, plus a `CrowdTaxVault` dividend panel (reads `vaultUISchema()`, decrypts claimable `cQUOTE` dividends, and executes `claimTo` / EIP-712 relay). On the ledger path (Phase 3) there is no claim step: "My share" reads the launcher's ledger and the unwrap screen runs the two-step withdrawal instead.
- Functional: 30-second Judge Sandbox (zero-wallet interactive walkthrough): simulates commit/contribute/reveal/launch/claim without needing wallet funds, runs live dual-chain (`56` & `97`) Flap Portal `eth_call` telemetry (`version()`, `SALT_LOCK_FEE()`, `featureFlags()`), exposes the in-browser `0x7777` CREATE2 salt miner & EIP-712 front-run tamper tester, and renders a side-by-side **Privacy Leak Comparator** (Plaintext Presale vs Commit-Reveal vs CipherRaise Zama FHE calldata/events).
<!-- Updated: Validation Session 1 - Added claimTo/EIP-712, CrowdTaxVault panel, and 30s Judge Sandbox -->
- Functional (added 18 Dec, done by 2 Jan): the Create page reads Flap's current minimum liquidity for the chosen quote asset and refuses a minimum raise below that figure plus 30%, with the reason shown. Nothing on chain enforces this (`ConfidentialCrowdLauncher.sol:230`), so the page says the check is the app's, not the contract's. No Portal view returns the floor in quote units, so the figure is the base measured in spike F1 ($1,500 at a 50% pool share, `spike/f1-flap-launch/NOTES.md:24-26`) times the live `launcherFactoryMultiplier` for our factory (`IPortal.sol:235`), shown with its date. The page's own preset must change with the check: it sets a minimum of 1,600 (`apps/web/src/pages/Create.tsx:74`), which the check would refuse at 1,950. The Phase 5 abort run needs a total below the floor, so it is created by script, not through this form.<!-- Updated: Red Team Session 3 - Where the floor figure comes from; the preset must pass the check -->
- Functional (added 18 Dec, done by 2 Jan): the Create page warns when the wallet limit is close to the hard cap. The contract allows them to be equal (`:230`), and then one wallet's accepted or refused contribution tells it the running total. The copy names a ratio as guidance, never as a guarantee.
- Functional (changed 18 Dec, done with the 3 Jan redeploy): the relayed-claim panels (`ClaimPanel.tsx`, `VaultPanel.tsx`) have no tip field. The owner chose to remove the tip from the contracts (Phase 10), so the typed data drops `relayerFeeBps` and names the submitting address, and the panel says that nothing on chain pays the relayer.<!-- Updated: Validation Session 4 - Tip removed, replacing the zero-default task -->
- Functional (added 18 Dec, done with the 3 Jan redeploy): the Create page has the two creator-vesting fields (`creatorBps`, at most 20%, and `vestingDuration`). The Create and Raise pages say, before anyone contributes, what share of the reserved tokens goes to the creator, over what period, and that contributors fund it.<!-- Updated: Validation Session 4 - Creator vesting fields and disclosure -->
- Functional (added 18 Dec): the Create and Raise pages show the auditor as final. It can no longer be changed after the raise is created (Phase 10).<!-- Updated: Validation Session 4 - Auditor fixed at creation -->
<!-- Updated: Red Team Session 2 - Three Create and claim tasks added -->
- Functional (added 18 Dec, done before the first recorded run): no screen reports success for a reverted transaction. Today the app waits for a receipt at 23 places in `apps/web/src` and reads its status at none, so a revert prints "completed" (`apps/web/src/pages/Raise.tsx:211-212`, `apps/web/src/lib/post-deadline-steps.ts:223-225`). One wait helper that throws on a reverted receipt, used at every one of those places, with a unit test for the revert case. `scripts/e2e-testnet.ts:219-221` already checks.
<!-- Updated: Red Team Session 3 - Reverted transactions were shown as success -->
- Functional: a launch page in the style of Flap's launcher. As built this is our own component (`apps/web/src/components/FlapLauncher.tsx:1-9` imports only our libraries), not code from Flap's template; every document calls it ours.<!-- Updated: Red Team Session 3 - The component is ours, not Flap's -->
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
- Create: `apps/web/src/lib/post-deadline-steps.ts`. It is not shared with `scripts/keeper.ts`, which imports `keeper-decision.ts` (`keeper.ts:16`). The two files reach the same decision for the abort case (`post-deadline-steps.ts:83-99`, `keeper-decision.ts:49-51`); they are separate code, so a change to one must be made in the other.<!-- Updated: Red Team Session 2 - Not shared with the keeper --><!-- Updated: Red Team Session 3 - They agree; the earlier note said they differ -->
- Create: `apps/web/src/workers/salt.worker.ts`
- Create: `apps/web/src/pages/{Home,Sandbox,Create,Raise,Wallet,Visible}.tsx`
- Create: `apps/web/src/components/{ContributeSteps,MyAmount,RaiseStatus,ClaimPanel,VaultPanel,PortalTelemetry,LeakComparator,FlapLauncher}.tsx`
<!-- Updated: Validation Session 1 - Added Sandbox, VaultPanel, PortalTelemetry, and LeakComparator components -->
- Create: `apps/web/e2e/flow.spec.ts` (Playwright with a test wallet on testnet)

## Implementation Steps

1. **29-30 Dec.** Scaffold; wallet connection; chain guard; SDK config. Prove one encrypt and one user decrypt against the Phase 2 testnet deployment from the browser.
2. **31 Dec-1 Jan.** Wallet page: wrap, unwrap, confidential balance. Contribute steps on the Raise page. "My contribution".
3. **2 Jan.** Create page: schema-driven form, salt worker, `newLauncher`. Home list from events.
4. **3-4 Jan.** Post-deadline steps (the same decisions as the keeper, in separate code); "Close and launch" button with progress and resume, including the abort-and-refund case.
5. **5 Jan, scope checkpoint (X and Y).** Confirm `CrowdTaxVault` + EIP-712 UI wiring and Judge Sandbox polish, and decide Phase 7 (Four.meme) go or no-go. Re-read Flap's track page for final requirements.
6. **5-6 Jan.** Claim (`claimTo` & EIP-712 relay), `CrowdTaxVault` dividend panel, Judge Sandbox (live dual-chain Portal telemetry + Privacy Leak Comparator), and "My share" against the Phase 3 deployment (ready 4 Jan). Flap's `Launcher` component from the template branch Flap confirmed; "What stays visible" page; empty, loading and error states; copy pass.
<!-- Updated: Validation Session 1 - Standalone checkpoint + Sandbox & Vault UI integration -->
7. **7 Jan.** Deploy to static hosting. Playwright flow on testnet: create, two contributions, close and launch, claim. One person outside the project tries it cold and their stumbles are fixed.

## Success Criteria

20 Dec: the wallet-free five-step test in `e2e/flow.spec.ts` passed against [production](https://cipherraise.vercel.app/sandbox) in 7.7 seconds using the release's test suite. [All nine routes and 65 assets](../../docs/submission/hosted-run.md#before-signing) matched the published build. This does not cover a real extension or prove the later PRs are deployed.

- [x] From a clean browser profile, a user creates a raise, contributes, and after the deadline launches and claims, on BSC testnet. (19 Dec 2026, `evidence/testnet-run-3-app`: two fresh profiles with injected test wallets in headless Chromium, through the app alone. Not a wallet extension, not a hosted app, not recorded.)
- [x] "My contribution" and "My share" show the right values to their owner and nothing to anyone else. (19 Dec 2026, run 3: each wallet decrypts its own contribution; the two shares are non-zero and in the ratio of the contributions to within the share formula's rounding; the other wallet's amount is not on its page. A string check; the public total lets a wallet subtract.)
- [x] No screen, network request or console log shows another wallet's amount. (run 3: page text, console, network responses and wallet calls of both sides searched for the other's amount in four forms. Dedicated-worker traffic may not be captured.)
- [x] A reload during any waiting state resumes correctly. (Reloads were run during the sale wait (run 3), while the raise was Closing, while it was Unwrapping, and after launch. Run 4 (`evidence/testnet-run-4-full-flow`) reloaded during Closing. On 19 Dec a new live run of `e2e-live/full-flow.spec.ts` (raise `0x7ae9F8a6313893Bd8dF2Dc26681eeAA3e9d2D60F`, token `0x8C7eA7e74a539f5F5C06b68b879D13eF11E87777`, 4.9 min, 1 passed) also reloaded wallet B's page the first time the test saw state 3 (Unwrapping) and clicked "Close and launch" again: the raise reached Launched, the page showed "Token launched on Flap Portal.", and the three launcher events after that reload were all sent by B. On chain, wallet B's nonces 14 to 17 are exactly close, finalize, finalizeUnwrap (on the cQuote contract) and launch, all successful, with no reverted duplicate and no other transaction from B to the launcher or cQuote; the Unwrapping window lasted about 14 s. It is not recorded whether the reload came before or after finalizeUnwrap was mined. Limits: the run is one pass, not a repeat. The sender check covers only the launcher's own events (from `launch`), not `finalizeUnwrap`, which runs on the cQuote contract, and it cannot tell the reloaded page from the page before the reload, since both are wallet B. No reload was done in the middle of a single transaction: if a reload lands after a transaction was sent but before it mined, a click may send a second one that reverts (not run). How the page resumes, read from `apps/web/src/lib/post-deadline-steps.ts`: `inspectLauncherStep` picks the next step from chain reads only, and `runAllPostDeadlineSteps` re-reads at the start of each pass, but for finalize and finalizeUnwrap a decryption wait sits between that read and the write; a reload sends nothing by itself. A unit test was tried and dropped because `node --test` cannot load the module (imports without `.ts` extensions, a JSON import without an attribute, and `wagmi.ts` reading Vite's `import.meta.env`).)
- [x] The raise renders in our Flap-style launcher component. (`apps/web/e2e/flow.spec.ts:114` asserts the `flap-launcher-card` tab shows "Confidential Crowd Raise" on a launched raise. It loads a live testnet raise; it is not part of run 4 and not a recorded run.)
- [x] Judge Sandbox runs the end-to-end simulation, live dual-chain (`56` & `97`) Portal telemetry, `0x7777` salt miner, and Privacy Leak Comparator cleanly in under 30 seconds with zero wallet connected. (19 Dec: `e2e/flow.spec.ts` "sandbox walks through five steps…" runs against a production build served by `vite preview`, with no wallet. It opens all five steps and plays the contract diagram, opens the Design comparison tab (leak comparator), waits for the Web Worker to return a mined `0x…7777` address (the result block, not the button label), and for each of BSC Testnet (97) and BSC Mainnet (56) requires a live Portal read with a version, a block number, no error and no "unavailable". It fails if the whole walk takes 30 s or more. It passed in 6.4 s. The reads go to public RPCs, so a slow RPC can fail it. An Opus review of the first version found a miner check that passed without mining and a mainnet check that would pass on a failed read; both are fixed here. The Portal reads v1.3.0 on testnet and v1.3.1 on mainnet.)
- [x] `claimTo(recipient)` and EIP-712 gasless `claimToWithSig()` work for both token shares and `CrowdTaxVault` tax dividends. (Token share: `claimTo(recipient)` and a relayed `claimToWithSig`. Vault: `syncRevenue`, `claim()` to the own address and a relayed `claimToWithSig`; the vault's `claimTo(recipient)` to another address was not run through the app. Run 4, `evidence/testnet-run-4-full-flow`, through the app: `claimTo` to a third address, a relayed `claimToWithSig` for the token share, the vault `syncRevenue` and `claim`, and a relayed vault `claimToWithSig`. The size of the dividend was not decrypted.)
- [x] Create page refuses a minimum raise below Flap's floor plus 30%, and warns when the wallet limit is close to the hard cap. (Floor: the page test checks that a minimum of 100 turns the help text into an error; the floor-plus-30% boundary is covered by `tests/creation-floor.test.ts`, and the deploy button being refused is not driven. Warning: `walletLimitWarning` with unit tests, and the page test checks it at 2500 and 3000 against the default 3000 cap and not at the 1500 default.)
- [x] Relayed claim has no tip field, and a signature submitted by any address other than the one it names fails. (run 3: the voucher has five fields and no tip; `Eip712Claim.t.sol::test_onlyTheNamedSubmitterMayRelay` covers the wrong-submitter case)
- [x] A raise with a creator tranche shows the percentage, the vesting period and who pays for it before the contribute step. (Run 4: the Open raise states 10%, 30 days, public and that contributors share the rest, inside the Contribute block, before any contribution. The page test `create-and-tranche.spec.ts` checks it on a launched tranche raise too.)
- [x] A reverted transaction shows an error on every screen that sends one; a unit test covers the wait helper. (Audited by code reading, not driven screen by screen: every `writeContract` in VaultPanel (3 writes), Wallet (6), Raise (2) plus `post-deadline-steps.ts` (4), ContributeSteps (5), ClaimPanel (2) and Create (1) is followed by `waitForSuccess` inside a `try/catch` that calls `describeError`; `wait-for-success` unit tests cover a reverted receipt.)
- [x] The Create page's own preset passes its floor check. (run 3: the default preset deployed through the Portal)
- [x] The Playwright flow passes twice in a row. (19 Dec 2026: 20 of 20 twice, on Linux Chromium via `PLAYWRIGHT_CHROME_PATH`. These specs read the app and chain with no wallet connected. The wallet-driven run is `pnpm test:live` (`e2e-live/`); it spends gas and is not part of that suite.)<!-- Updated: Validation Session 1 - Added Sandbox & Vault/EIP-712 success criteria -->

## Risk Assessment

| Risk | Signal | Response |
|---|---|---|
| The SDK's browser encryption is heavy or slow | First encrypt takes tens of seconds | Load and warm it on page open; progress text; measured time goes into the README |
| Wallets reject or mangle the decryption signature request | User decrypt fails on one wallet | Support and test two wallets (MetaMask, Rabby); document the rest as untested |
| Flap's UI template branch is unclear or changes | No answer from Flap by 2 Jan | Use the branch named in Flap's November track; keep our own page as the primary UI |
| Wrap-then-contribute confuses users | The cold tester stalls | One guided panel with both steps; wrap stays a separate transaction on purpose, with the reason shown |
| The floor cannot be read from the Portal in the quote asset's units | No view function returns it | Use the base measured in spike F1 times the live `launcherFactoryMultiplier`, show its date, and say it may have moved |
| Judge Sandbox claims look synthetic | Judge confuses sandbox with live chain | Label Sandbox mode clearly (`SIMULATED`), link directly to live BSC Testnet explorer hashes and live dual-chain Portal `eth_call` telemetry |
<!-- Updated: Validation Session 1 - Replaced parallel-project staffing risk with Judge Sandbox clarity risk -->

Rollback: the script-driven flow from Phase 3 is the fallback demo. An unfinished app screen is hidden, not shipped half-working.
