---
phase: 2
title: "Confidential raise contracts"
status: done
priority: P1
effort: "8d (21-28 Dec), role X"
dependencies: [1]
---

# Phase 2: Confidential raise contracts

## Overview

Build the raise itself: encrypted contributions, the per-wallet limit and hard cap checked under encryption (the limit values themselves are public), closing, the reveal of the total, and the refund path.<!-- Updated: Red Team Session 2 - The limit values are public; the check is encrypted --> The launch through Flap comes in Phase 3; here the contract ends in a state that is ready to launch or ready to refund.

## Requirements

- Functional: `ConfidentialCrowdLauncher` extends Flap's `LauncherBase` and is created only through the factory, by the Portal. `initialize` locks the salt with `lockSalt`, as Flap's example does.
- Functional: `initialize` also sets up the FHE library (`FHE.setCoprocessor` with the BSC testnet addresses). A beacon proxy does not run the constructor that normally does this; without it every encrypted operation fails.
- Functional: a contribution is one `confidentialTransferAndCall` on cQUOTE to the launcher. The launcher's `onConfidentialTransferReceived` credits the amount the token reports as moved, not what was asked. No operator approval.
- Functional: the callback accepts calls from the cQUOTE contract only. Any other caller reverts; otherwise anyone could credit themselves.
- Functional: a per-wallet limit and a hard cap on the whole raise are applied on ciphertexts. A contribution over either limit is credited as nothing, the callback answers an encrypted "no", and the token returns the funds. Nothing reverts.
- Functional: `close()` works for anyone after the deadline and marks the total publicly decryptable.
- Functional: `finalize(total, proof)` verifies the proof with `FHE.checkSignatures` against the stored handle, stores the plain total once, and moves to Refunding or Unwrapping.
- Functional: `refund()` returns each contributor's encrypted amount once.
- Functional: each contributor can decrypt their own credited amount; nobody else can. The contract keeps access to every value it must reuse.
- Functional (P2): `setAuditor(address)` by the creator before the first contribution; the auditor may decrypt contributions.
- Non-functional: no contribution amount in any event, revert reason or plain storage slot.
- Non-functional: no loop over contributors anywhere.
- Non-functional: unit tests run offline with Zama's mock.

## Architecture

```
Portal.newLauncher(factory, abi.encode(RaiseConfig))
        │
factory.createLauncher ── beacon proxy ── launcher.initialize{value: SALT_LOCK_FEE}
                                                │ FHE.setCoprocessor(BSC testnet config)
                                                │ lockSalt(salt, DIRECT_V2_POOL_TAX)
wallet ── cQUOTE.confidentialTransferAndCall(launcher, ciphertext, proof, "")
cQUOTE ── launcher.onConfidentialTransferReceived(operator, from, amount, data)
           ── only cQUOTE may call ── limits on ciphertexts ── credit or refuse
close ── makePubliclyDecryptable(total)
finalize(total, proof) ── checkSignatures ── total < minRaise ? Refunding : Unwrapping
refund ── cQUOTE.confidentialTransfer(contributor, contribution)
```

`RaiseConfig`: name, symbol, metadata URI, salt, minimum raise, hard cap, per-wallet limit (plain numbers, public), sale duration, quote adapter, optional vault factory.

Access control on ciphertexts, the part most easily got wrong:

| Value | Who may use it | How |
|---|---|---|
| A wallet's contribution | The launcher, that wallet, the auditor if set | `allowThis`, `allow(value, wallet)` after every update |
| Running total | The launcher only, until `close` | `allowThis` after every update |
| The callback's encrypted answer | The token, for that call only | `allowTransient` |
| Amount handed to the token for a refund or claim | The token, for that call only | `allowTransient` |
| Total after `close` | Everyone | `makePubliclyDecryptable` |

Replay and ordering: `finalize` accepts one proof for the one stored handle, once. A contribution after `close` reverts, so the handle that was revealed is the final total.

## Related Code Files

- Create: `contracts/src/ConfidentialCrowdLauncher.sol`
- Create: `contracts/src/ConfidentialCrowdLauncherFactory.sol` (extends `LauncherFactoryBase`; `launcherDataSchema()` for Flap's default creation form)
- Create: `contracts/src/quote/IQuoteAdapter.sol`, `NativeQuoteAdapter.sol` or `Erc20QuoteAdapter.sol` (the one chosen in spike F1 first)
- Create: `contracts/src/flap/*` (Flap's base contracts and interfaces, copied with attribution and licence header)
- Create: `contracts/test/unit/Contribute.t.sol`, `Cap.t.sol`, `CloseFinalize.t.sol`, `Refund.t.sol`, `Access.t.sol`
- Create: `contracts/test/mocks/PortalMock.sol`
- Create: `contracts/script/Deploy.s.sol`, `contracts/deployments/bsc-testnet.json`
- Create: `scripts/e2e-testnet.ts` (first half: contribute, close, finalize, refund)

## Implementation Steps

1. Project setup from spike F4: compiler, EVM version, remappings, pinned package versions, Flap's base contracts under `src/flap/`. FHE setup in `initialize`, as proven in spike F2, with a test that an encrypted operation works through the proxy.
2. Tests first for the contribution callback with the mock: two wallets, amounts credited, total equals the sum, event carries no amount, balance too small credits zero, a direct call to the callback from any address but cQUOTE reverts.
3. The callback, then the limits and their tests: at the per-wallet limit, one unit over (funds return to the sender), two contributions that cross it together, the contribution that crosses the hard cap.
4. Access tests: the contributor can decrypt their own value; a stranger cannot; the launcher can reuse values across transactions.
5. `close` and `finalize` with tests: before the deadline, twice, wrong total, proof for another handle, below and above the minimum.
6. `refund` with tests: once only, zero contribution, state other than Refunding.
7. Factory on Flap's base: beacon proxy, spec version, schema, salt lock fee forwarded exactly.
8. Deploy to BSC testnet. Run the first half of `e2e-testnet.ts` with three wallets: contribute, close, decrypt with the SDK, finalize. Run it once more into the refund path.
9. Gas and compute report for a contribution, `close`, `finalize`, `refund`; compare with the limits measured in spike F2.

## Success Criteria

- [x] Unit suite green offline; contribute, limit, close, finalize, refund and access paths are covered. (`40/40 PASS`)
- [x] Live testnet: multiple wallets contribute, the total is revealed and verified on chain, and it equals the sum the script knows. (Verified in `scripts/e2e-testnet.ts` Run 1: `0xA379fB1eD945acd2859D83678e77009dC05D7bFa`)
- [x] Live testnet: a raise below its minimum refunds contributors cleanly (`refunded(alice) == true`, verified in `scripts/e2e-testnet.ts` Run 2: `0x0e71826416D9eC5C011211DD0c28B7d5D5619207`; exact balance conservation fuzz-checked across 256 runs).
- [x] A search of the run's transactions, events and storage finds no individual contribution amount in the clear (negative public decryption checks denied on `contributions`, `shareToken`, and `CrowdTaxVault` balances).
- [x] A launcher cannot be created except through the Portal and the factory.

## Risk Assessment

| Risk | Signal | Response |
|---|---|---|
| A ciphertext loses its access grant between transactions | "Not allowed" reverts on the second contribution or at claim | Grant after every write; the access test suite exists for this |
| A contribution exceeds Zama's compute limit (the token's own work plus our callback run in one transaction) | Revert on the limit in live runs only | Drop the per-wallet limit first (keep the hard cap, which the share calculation needs); if still over, fall back to an operator-based `contribute` in two transactions |
| The FHE library is not set up behind the proxy | Every encrypted call reverts on first use | Covered by spike F2 and by the first test in step 1; the fix is the `initialize` call |
| Mock and live network behave differently | Unit tests green, live run fails | The live script runs at the end of every working day from 24 Dec, not only at the end of the phase |
| A wrong total is accepted | Test with a forged value passes | `checkSignatures` against the stored handle only; the handle is fixed at `close` |
| Flap's base contracts change during the hackathon | Upstream commits to the example repo | Pin the commit; re-check on the 5 Jan checkpoint |

Rollback: the phase is additive. If the per-wallet limit or the auditor view is unstable on 28 Dec, both are switched off by configuration and Phase 3 starts on the plain raise.
