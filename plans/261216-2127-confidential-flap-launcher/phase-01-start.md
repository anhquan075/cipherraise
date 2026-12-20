---
phase: 1
title: "Spike and go/no-go"
status: done
priority: P1
effort: "4d (17-20 Dec), role X"
dependencies: []
---

# Phase 1: Spike and go/no-go

## Overview

Five short experiments on BSC testnet answer the questions that can kill the design, with throwaway code. The phase ends with a written go/no-go decision on 20 Dec.<!-- Updated: Validation Session 1 - Standalone P1 project -->

## Requirements

- Functional: each spike produces a one-page note with the measured result and a pass, adjust or fail verdict.
- Functional: the quote asset (native BNB or a test ERC-20) and the pool share of supply are fixed by the end of the phase.
- Non-functional: spike code lives in `spike/` and is never imported by product code.
- Non-functional: testnet only. No mainnet transaction in this project.

## Architecture

What is already known (checked 16 Dec):

- On BSC testnet, `Portal.newLauncher` does not require Flap to enable the factory first. On mainnet it does (`LauncherFactoryNotEnabled`).
- Flap has enabled a hackathon team's factory on testnet before.
- Zama Protocol runs on BSC testnet behind the hosted testnet relayer; the SDK preset is `bscTestnet`; no API key.
- The confidential ERC-20 wrapper does not support tokens that take a fee on transfer.
- Flap's tax exemption list is temporary: it applies for `exemptWindow` seconds after launch (Flap's `IPortal.sol`). It cannot be the fix for a wrapper.
- Zama supports multiplying and dividing a ciphertext by a plain number, and comparing and selecting between ciphertexts.
- The confidential token has a transfer-with-callback; the receiver answers with an encrypted yes or no, and on no the token sends the funds back.
- Zama's Solidity config contract sets the FHE library up in a constructor, and its documentation lists Ethereum, Sepolia and local networks only. A beacon proxy does not run that constructor.
- Zama's `USDCMock` on BSC testnet has a public mint and an official confidential wrapper (`cUSDCMock`) in Zama's registry.

What is not known, and the design rests on it:

| Spike | Question | Days | Pass | Fail |
|---|---|---|---|---|
| F1 Flap launch | Can a launcher from our own, not yet enabled, factory complete `launchTaxTokenV2` on testnet? How much quote asset does the floor need? Which quote pairs are enabled: native BNB, a test ERC-20, Zama's `USDCMock`? | 17-18 Dec | One token launched from our factory; floor measured; quote asset chosen | Launch reverts on an enabled check and Flap does not answer by 24 Dec |
| F2 Zama round trip | On BSC testnet, **from a contract behind a beacon proxy**: FHE setup in `initialize`, wrap, transfer-with-callback, add, compare and select, reveal a total with proof, unwrap, and the 128-bit multiply and divide of the share calculation. How long does each decryption take? Does each transaction fit Zama's compute limit? | 17-19 Dec | Full round trip works through the proxy; decryption under 2 minutes; callback-sized and claim-sized transactions fit | FHE calls fail behind a proxy with no workaround; or decryption fails or takes over 10 minutes on three tries |
| F3 Tax token in the wrapper | Does Flap's tax token ever charge tax on a plain transfer (wallet to wallet, into a wrapper, out of a wrapper), **including after the exemption window has ended**? Do `antiFarmerDuration` or `antiSniperMode` restrict transfers by the launcher? | 19-20 Dec | Plain transfers are never taxed or blocked: the wrapper is safe | Any tax or block on plain transfers: no wrapper. Use the launcher's own encrypted share ledger (decision D7 fallback) |
| F4 Build and test setup | Do Flap's contracts (`^0.8.13`) and Zama's library (`^0.8.24`, Cancun) compile in one Foundry project? Can unit tests run with Zama's mock? | 18-19 Dec | One `forge build`, one mocked test green | Cannot be combined: split into two packages joined by interfaces |
| F5 Funds and contacts | Testnet BNB collected; Flap asked to enable the factory and to confirm the UI template; organisers asked about two tracks | 17-20 Dec | Enough quote asset for 3 launches; questions posted | No funds route by 20 Dec: use the test ERC-20 quote, or no-go |

## Related Code Files

All in this repository root (`ciperraise/`).

- Create: `spike/f1-flap-launch/` (Flap's `MintLauncher` example deployed unchanged, then with our parameters), `NOTES.md`
- Create: `spike/f2-zama-round-trip/RoundTrip.sol`, `run.ts`, `NOTES.md` with a timing table
- Create: `spike/f3-tax-token-wrapper/`, `NOTES.md`
- Create: `spike/f4-toolchain/foundry.toml`, `NOTES.md`
- Create: `docs/decisions/2026-12-20-go-no-go.md`
- Create: repo skeleton: `foundry.toml`, `package.json`, `pnpm-workspace.yaml`, `LICENSE`, `README.md`<!-- Updated: Validation Session 2 - README.md was not created; Phase 9 creates it -->

## Implementation Steps

1. **Day 1 admin (X).** Initialize project scaffolding in `ciperraise` and create the HackQuest entry. Start collecting testnet BNB with every team wallet. Post to Flap: who we are, the factory address once deployed, the request to enable it on testnet, and which UI template branch to use. Ask the Hackathon organisers about entering both Flap and Zama with one project.
2. **F1 (days 1-2).** Clone `flap-sh/FlapPoolLaunchVaultExample`, run its fork tests against BSC testnet. Verify exact `factorySpecVersion()` (`lf-v1` vs `pl-v1`; resolved from source on 18 Dec: `lf-v1` for the launcher factory, `LauncherFactoryBase.sol:88`, and `pl-v1` for the vault factory, `DirectLaunchVaultFactoryBase.sol:147`) against the live Portal `0x000042108465206185A077Edc3F3fd2b49060000`. Deploy its `MintLauncher` factory to live testnet, mine a salt, create a launcher with `Portal.newLauncher`, and drive it to launch. Record: every revert and its error name, the quote asset the floor required, gas. Then read the Portal's quote configuration: is native BNB enabled, is the test token a November entry used (`0x190C989D5665a0e404B444b53CAE9AbCfb600157`) an enabled, mintable quote, and is Zama's `USDCMock` enabled? If `USDCMock` is not, ask Flap to enable it on testnet: it can be minted freely and already has an official confidential wrapper, which removes both the testnet BNB problem and our own quote wrapper. Try pool shares of 50% and 80% and note the floor for each. Note how the salt maps to the token address, and whether it depends on the launcher's own address (which is not known before creation).
<!-- Updated: Validation Session 1 - Standalone admin & Spike F1 factorySpecVersion check -->
3. **F2 (days 1-3).** One small contract, deployed behind a beacon proxy as Flap requires, and one script:
   - in `initialize`, set the FHE library up with `FHE.setCoprocessor` and the BSC testnet addresses; find out whether Zama's config library knows chain 97 or the addresses must be taken from Zama's address list;
   - use `cUSDCMock` and `USDCMock` from Zama's registry first, to separate our bugs from theirs; then an `ERC7984ERC20Wrapper` of our own if the quote asset will not be `USDCMock`;
   - wrap; from two wallets send `confidentialTransferAndCall` to the test contract;
   - in the callback: add, compare against a per-wallet limit and a hard cap, select, return the encrypted answer; check that an over-limit transfer comes back to the sender;
   - mark the total publicly decryptable, call the SDK's `publicDecrypt`, submit the value and proof, verify with `FHE.checkSignatures`;
   - unwrap the total and finalise the unwrap;
   - the share calculation: widen to 128 bits, multiply by a plain number, divide by a plain number, narrow.
   Time every decryption three times, at different hours. Record gas and whether any transaction hit the compute limit. Confirm how an unset encrypted value behaves in `FHE.add` (first contribution of a wallet).
4. **F4 (days 2-3).** One Foundry project that compiles Flap's base contracts and Zama's library together (compiler `0.8.24` or newer, EVM version Cancun). Run one unit test with Zama's Foundry mock. Decide the test split: mocked FHE for unit tests, a testnet fork for the Flap path, live testnet for the two together.
5. **F3 (days 3-4).** With a token launched in F1 with a short `exemptWindow` (or none): transfer tokens between two plain wallets, into a wrapper and out of it, and compare balances. Repeat after the exemption window and the anti-farmer period have ended. Any tax or block on a plain transfer at any time means the wrapper is unsafe for this token, and decision D7's fallback applies.
6. **Zama workshop (22 Dec, 10:00 UTC).** X attends and brings the open points from F2.
7. **Gate (X with the team, 20 Dec evening).** Fill the decision record: each spike's verdict with its number, the chosen quote asset and pool share, pinned versions, answers received from Flap and the organisers, and one of: go, go with a reduced claim, no-go.

## Success Criteria

Note, 20 Dec (audit): the boxes below were checked against `spike/f1`–`f4` NOTES, `evidence/`, `contracts/deployments/bsc-testnet.json` and `docs/`. One is met, four are partly met and one is not met. The phase stays marked done because Phases 2 and 3 were built and run live on these results. The missing pieces are the F5 note, the owner's agreement to the decision record, and an on-chain minimum-raise check (the Create page checks it; the contract does not). Not re-run in this audit: any test.

- [ ] Five spike notes exist, each with numbers and a verdict. Partly: F1–F4 notes exist with numbers and PASS verdicts. The F5 note was written 20 Dec (`spike/f5-funds-and-contacts/NOTES.md`): funds pass (the pool asset is mintable, the deployer holds 0.2858 tBNB), contacts are open (no message to Flap or answer is on file and the organiser questions are not yet posted, see TODO.md). The box stays open until the owner posts the questions and records the answers there.
- [x] A token launched on BSC testnet from a factory we deployed; transaction hash recorded. Live, not on the spike fork: factory 0x0E1265A330C048B074a93E33Ee24273F33f01342 (v3.0.0, deploy tx 0x5bc56a4dbf347aab2d5183452f0a98a5ed99671912805db3357bb127e17b5c8b), launch tx 0x3a8930c54c48d6eb5dd2b430cd12b6bbc44c9c7174dd2350af309f2a7ef4450d, token 0xE72059835D679906F7484A751703908de14a7777 (`evidence/testnet-run-1`, 19 Dec). The factory has not been enabled by Flap.
- [ ] An encrypted total revealed and verified on chain on BSC testnet; decryption times recorded. Partly: revealed and verified live (spike F2 Run 2, finalize 0xe8ff19d7e4328bf82a8786ec5a6db955955775254bdcbcd53d0445d310308692, total 6000000); times recorded are 5,292 ms and 5,926 ms (F2) and 3,935–5,630 ms across the live runs in `bsc-testnet.json`, all under 2 minutes, but the three tries at different hours were not done, and the 128-bit share math was checked on a fork only.
- [ ] Quote asset, pool share and minimum raise fixed, with the floor measured. Partly: floor measured ($1,500 at 50%, $937.50 at 80%, F1 notes); pool share fixed at 50% (`ConfidentialCrowdLauncher.sol` `POOL_TOKEN`); quote asset testnet USD 0x190C…0157 wrapped as cUSD (`plan.md` open question 3), with a native BNB adapter; the minimum raise is not fixed on chain: it is per raise (`minRaise`) and the contract does not check it against the floor. The Create page does (`apps/web/src/lib/creation-floor.ts`, measured floor scaled by the factory's Portal multiplier, plus 30%, USD quote only).
- [ ] One Foundry project builds both code bases; one mocked FHE test is green. Partly: one forge build of Flap ^0.8.13 + fhevm ^0.8.24 + OZ confidential ^0.8.27, 46 files, solc 0.8.27, Cancun (F4 notes); the spike has no mocked test (`F4Smoke.sol` has no test functions). Mocked FHE unit tests were later recorded green (`docs/audit-phase4.md`: 13 suites, 57 tests); not re-run in this audit.
- [ ] Decision record written and agreed on 20 Dec. Not met: a draft exists (`docs/decisions/2026-12-20-go-no-go.md`, 20 Dec, written by an agent); the owner has not agreed it.

## Risk Assessment

| Risk | Signal | Response |
|---|---|---|
| Testnet launch needs an enabled factory after all | F1: revert on an enabled check at launch time | Send Flap the factory address the same day; continue F2-F4 meanwhile; hard stop for the Flap track on 24 Dec without an answer |
| The floor needs more testnet BNB than we can get | F1: floor above collected funds | Test ERC-20 quote; a larger pool share; ask for funds in the hackathon channel |
| Zama's testnet relayer is unreliable in its first week | F2: timeouts, wrong-network errors | Try `cUSDCMock` first to rule out our contract; report to Zama's channel; re-test on 20 Dec before the gate |
| Spikes sprawl into product work | Day 3 and no notes | Notes first. A spike with no note counts as not done |
| The gate is passed on optimism | A verdict with no number | The decision record quotes the measurement for each line |

Rollback: nothing to roll back. A no-go costs four days of one person.
