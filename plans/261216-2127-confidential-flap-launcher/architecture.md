# Architecture

## System view

```
 Contributor wallet                   BSC testnet (chain 97)                  Off chain
 ──────────────────                   ──────────────────────                  ─────────
 1 wrap the quote asset  ─────────►   Confidential quote token (cQUOTE)
   (public amount, any size, early)   ERC-7984 wrapper over WBNB or a test ERC-20
                                                │ encrypted transfer
 2 encrypt amount in the browser                ▼
   one transfer-with-callback  ────►  ConfidentialCrowdLauncher  ◄─ created by  Flap Portal
                                        encrypted per-wallet ledger           newLauncher()
                                        encrypted running total
 3 close() after the deadline  ────►    total marked publicly decryptable
                                                │ handle  ────────────────►   Zama relayer,
 4 finalize(total, proof)  ◄─────────── plain total + proof  ◄────────────    key holders
                                        unwrap total cQUOTE to the quote asset
 5 launch()  ──────────────────────►  Portal.launchTaxTokenV2(total as poolQuote)
                                        token + PancakeSwap V2 pool, LP burned
                                        reserved tokens return to the launcher
                                        launcher wraps them into cTOKEN
 6 claim()  ───────────────────────►    encrypted share = contribution x reserved / total
                                        paid as an encrypted cTOKEN balance
 7 unwrap cTOKEN when the holder chooses (that amount becomes public then)
```

## Components

| Component | Where | Responsibility |
|---|---|---|
| `ConfidentialCrowdLauncher` | Contract, one per raise (beacon proxy) | Encrypted ledger, close, reveal of the total, launch, claim, refund |
| `ConfidentialCrowdLauncherFactory` | Contract | Extends Flap's `LauncherFactoryBase` (`factorySpecVersion()` returns `lf-v1`, `contracts/src/flap/LauncherFactoryBase.sol:88`); creates launchers when the Portal calls it; exposes the creation form schema |
| Confidential quote token (cQUOTE) | Contract | OpenZeppelin `ERC7984ERC20Wrapper` over the quote asset. Deployed once by us |
| Confidential share token (cTOKEN) | Contract, one per raise | The same wrapper over the launched token; created right after launch. Wrapper path only (decision D7); on the ledger path the launcher holds the shares itself |
| `CrowdTaxVault` & `CrowdTaxVaultFactory` (P1) | Contract | Extends Flap's `DirectLaunchVaultBase` / `DirectLaunchVaultFactoryBase` (`pl-v1`, `vaultUISchema()`); receives the token's trading tax in BNB, wraps/tracks into `cQUOTE`, and pays contributors pro-rata encrypted dividends via `claimTo` or EIP-712 gasless relay |
| `apps/web` | Browser | Create, contribute, close and launch, claim (direct & EIP-712 `claimTo`), vault dividends, Flap's `Launcher` component, plus 30s Judge Sandbox, live dual-chain Portal telemetry, in-browser `0x7777` salt miner, and Plaintext vs Commit-Reveal vs FHE leak comparator |
<!-- Updated: Validation Session 1 - Promoted CrowdTaxVault to P1, added EIP-712 claimTo, Judge Sandbox, and flagged factorySpecVersion verification -->
| `scripts/keeper` | Node | Runs the public steps after the deadline (close, finalize, finalise the unwrap, launch, or abort after 24 hours). Anyone may run it; nothing in it is trusted |
| `scripts/mine-salt` | Node | Finds a salt so the token address ends in `7777`, as Flap requires |

External systems we use and do not change: Flap Portal `0x000042108465206185A077Edc3F3fd2b49060000` (testnet), Zama Protocol on BSC testnet (ACL, input verifier, key management, hosted relayer `relayer.testnet.zama.org`), PancakeSwap V2 on testnet.

## Raise lifecycle

| State | Entered by | What can happen |
|---|---|---|
| Open | Launcher created through the Portal; salt locked | Contributions, by transfer-with-callback on cQUOTE |
| Closing | `close()` after the deadline; anyone | Total is marked publicly decryptable |
| Refunding | `finalize(total, proof)` with total below the minimum | `refund()`: each contributor gets their encrypted amount back |
| Unwrapping | `finalize(total, proof)` with total at or above the minimum | The launcher asks cQUOTE to unwrap the total |
| Launched | `launch()` once the quote asset has arrived | `claim()` |
| Refunding (from Unwrapping) | `abortLaunch()` by anyone, if the quote asset has arrived and no launch succeeded within 24 hours of `finalize` | The launcher wraps the quote asset back into cQUOTE; `refund()` as above |

`finalize` checks the proof on chain with `FHE.checkSignatures`, so a wrong total cannot be submitted. Each step is callable by anyone, so the creator cannot stall a raise.

`abortLaunch()` exists because a launch can become impossible after the total is revealed: Flap's liquidity floor is set in dollars and moves with the price of the quote asset, the Portal can be paused, and a quote pair can be disabled. Without this exit the funds would be stuck. One case has no exit: while an unwrap waits for Zama's decryption, the funds sit in the wrapper and nobody can move them. That wait is a stated limit.

**Proxies and FHE setup.** Flap requires launchers to be beacon proxies, and a proxy never runs the constructor in which Zama's config contract normally wires up the FHE library. The launcher therefore calls `FHE.setCoprocessor(...)` inside `initialize`, with the BSC testnet addresses. Zama's Solidity config page lists only Ethereum, Sepolia and local networks, so the addresses may have to come from Zama's BSC testnet address list. Spike F2 runs through a proxy for this reason.

## Contract shape

Shape only, not final code. Names of FHE functions are from Zama's current Solidity guide.

```solidity
// One raise. Extends Flap's LauncherBase; starting point is Flap's CrowdLauncher.sol.
// A contributor sends one transaction to the token, not to the launcher:
//   cQUOTE.confidentialTransferAndCall(launcher, encAmount, inputProof, "")
// The token moves the funds and then calls this function with the amount that really moved
// (zero if the balance was too small). No operator approval is needed.
function onConfidentialTransferReceived(
    address, address from, euint64 amount, bytes calldata
) external returns (ebool ok) {
    if (msg.sender != address(cQuote)) revert OnlyQuoteToken();   // nobody else may credit
    if (state != State.Open || block.timestamp >= saleDeadline) revert SaleClosed();

    euint64 next = FHE.add(contributions[from], amount);
    euint64 nextTotal = FHE.add(totalRaised, amount);
    // Encrypted limits: per wallet, and a hard cap on the whole raise.
    ok = FHE.and(FHE.le(next, walletCap), FHE.le(nextTotal, hardCap));

    // Over a limit: credit nothing and return false. The token then sends the funds back.
    // Nothing reverts, so an observer learns nothing.
    contributions[from] = FHE.select(ok, next, contributions[from]);
    totalRaised = FHE.select(ok, nextTotal, totalRaised);

    FHE.allowThis(contributions[from]);
    FHE.allow(contributions[from], from);     // the contributor can read their own amount
    FHE.allowThis(totalRaised);
    FHE.allowTransient(ok, msg.sender);       // the token must be able to read the answer
    emit Contributed(from);                   // no amount in the event
}

// After the deadline, anyone: makePubliclyDecryptable(totalRaised).
function close() external;
// checkSignatures on the stored handle, then Refunding or Unwrapping.
function finalize(uint64 total, bytes calldata proof) external;
// Quote asset in hand: Portal.launchTaxTokenV2.
function launch() external;
// No launch within 24 hours of finalize: wrap the quote asset back and open refunds.
function abortLaunch() external;
// cTOKEN.confidentialTransfer(recipient, contribution x reservedUnits / total).
function claim() external;
function claimTo(address recipient) external;
// Gasless relayed claim: EIP-712 signature by contributor binds recipient, relayerFeeBps (0-500), nonce, deadline.
function claimToWithSig(address contributor, address recipient, uint16 relayerFeeBps, uint256 deadline, bytes calldata signature) external;
// cQUOTE.confidentialTransfer(msg.sender, contribution).
function refund() external;
```
<!-- Updated: Validation Session 1 - Added claimTo and EIP-712 claimToWithSig -->

**Share calculation.** After the total is public, a claim is `share = contribution x reservedUnits / total`, where `reservedUnits` and `total` are plain numbers. The contract widens the encrypted contribution to 128 bits, multiplies by the plain `reservedUnits`, divides by the plain `total` (Zama supports division by a plain number), and narrows the result back to 64 bits. No loop over contributors; each claim is one transaction. Rounding loses less than one token unit per claimant.

A simpler version, one plain multiplier `reservedUnits / total` computed once, was rejected as the default: it rounds down before multiplying, so it can strand several percent of the reserved tokens, and it pays everyone zero when the total is larger than the reserved units (easy to hit with a mintable test token as the quote asset). It stays as the fallback if the 128-bit operations exceed Zama's compute limit, and then the hard cap is set so the loss is under 0.1%.

**Number sizes.** Confidential tokens use 64-bit amounts with 6 decimals. For an 18-decimal asset the wrapper's `rate` is 10^12, so the smallest contribution step is 0.000001 of the quote asset. Token supply is 1,000,000,000 (not the 1,000,000 of Flap's example), so the reserved half is 5 x 10^14 units. The hard cap on the raise is a public parameter; with it, `contribution x reservedUnits` is bounded and fits in 128 bits with a wide margin.

## Launch parameters (Flap)

| Parameter | Value | Reason |
|---|---|---|
| Launch kind | `DIRECT_V2_POOL_TAX` through `launchTaxTokenV2` | The Pool Launch path the track asks for |
| `poolQuote` | The revealed total | All raised funds become pool liquidity |
| `poolToken` | 50% of supply (to be tuned in spike F1) | Sets the liquidity floor: floor = $750 x total supply / pool tokens |
| Distribution | `EXPLICIT`, strategy = the launcher, amount = reserved tokens | Reserved tokens come back to the launcher for claims |
| Minimum raise | Intended: Flap's creation floor plus a 30% margin. As built, neither the contract nor the Create form checks this; the form check is a Phase 4 task | Below the floor the Portal reverts `LaunchLiquidityTooLow`; the floor is in dollars and moves with the quote asset's price |
| Hard cap | Public parameter, checked on ciphertexts. The contributor can decrypt whether its own contribution passed, so the check answers "is the running total within my amount of the cap?" | Bounds the share calculation |
| Salt | Mined off chain so the token address ends in `7777`; locked in `initialize` with `lockSalt` | Flap rule |
| `exemptAddrs`, `exemptWindow` | Not relied on | Flap's tax exemption is temporary (it ends `exemptWindow` seconds after launch), so it cannot protect a wrapper for the token's whole life. See decision D7 |
| Launcher description | `targetRaise` reports the minimum raise | Flap's description struct assumes a fixed target; ours is unknown until the close |
| Tax | Buy 3%, sell 5% as in Flap's example; fee split to `CrowdTaxVault` (`pl-v1`, P1) | Within Flap's 10% limit |

## Design decisions

| ID | Decision | Reason | Cost |
|---|---|---|---|
| D1 | Encrypt amounts with Zama FHE, not commit-reveal and not a zero-knowledge pool | Amounts stay hidden after the sale; the contract can add and compare them; live on BSC testnet | Trust in Zama's key holders; testnet only |
| D2 | Contributions arrive as confidential tokens, never as `msg.value`, through the token's transfer-with-callback | A native transfer shows its amount. The callback needs no operator approval; an operator could move all of a user's confidential tokens | One extra step for the user: wrap first. The callback must accept calls from cQUOTE only |
| D3 | Reveal only the total | Flap needs a plain number for pool liquidity; the total is the least we can reveal | Anyone who controls every other contributing wallet learns the remaining one's amount by subtraction. A creator can do this on purpose with their own wallets. No fix; stated in the app |
| D4 | Funds move at contribution time | Removes the walk-away problem of commit-reveal; no bonds | None |
| D5 | An over-limit contribution is sent back in full, encrypted, instead of reverting | A revert would reveal that the amount crossed a limit | The app must show the contributor their credited amount (they can decrypt it). The same decryption tells the contributor whether the hard cap was hit, so near the cap it can find the running total by trying amounts; each try costs gas only |
| D6 | Shares by 128-bit multiply, then divide by the plain total | Exact to one unit; no loops | More FHE work per claim; fallback is a plain multiplier with a tight hard cap |
| D7 | Claims paid as an encrypted balance of a wrapper over the launched token, only if spike F3 shows the token never taxes plain transfers (also after the exemption window). Otherwise: no wrapper; the launcher keeps an encrypted share ledger and pays plain tokens on request | A plain token payment at claim time would reveal each share at once. The standard wrapper breaks on tokens that take a fee on transfer, and Flap's exemption is temporary | Holder must unwrap before selling; that amount is public at that moment. In the fallback, each withdrawal is public and takes two transactions (request, then pay with a decryption proof) |
| D8 | Every post-deadline step callable by anyone | The creator cannot hold funds hostage | A keeper script and an app button |
| D9 | Quote asset behind a small adapter: native BNB (through WBNB) or an enabled test ERC-20. First choice for the ERC-20 is Zama's `USDCMock`, if Flap enables it as a quote: free to mint, and its confidential wrapper already exists | The choice depends on testnet funds and on Flap's answer, decided in spike F1 | Two short code paths |
| D10 | Start from Flap's `CrowdLauncher.sol` and base contracts (MIT) | Fastest correct integration; keeps Flap's factory rules (beacon proxy, Guardian-only upgrade) | Two compiler baselines to reconcile (Flap `^0.8.13`, Zama `^0.8.24`) |
| D11 | BSC testnet only | Zama is not on BSC mainnet until Q1 2027; Flap mainnet needs an audit | None for the hackathon: both tracks accept testnet |

## What stays visible (goes into the README and the app)

- Who contributed and when, and who claims to whom. Addresses are public: even with `claimTo(recipient)` or EIP-712 gasless relayed claims, the contributor and recipient addresses appear in calldata/signature verification (though a fresh zero-BNB recipient wallet can receive encrypted `cTOKEN`/`cQUOTE` without funding gas first), while contribution, share, and dividend *amounts* stay encrypted.<!-- Updated: Validation Session 1 - Clarified address visibility for claimTo and EIP-712 relay -->
- How much each wallet wrapped into the confidential quote token. Wrap earlier, in a round amount, or more than you contribute.
- The total raised, the launch, and all trading after it.
- Any amount a holder unwraps from cTOKEN back to the plain token. A holder who unwraps their whole share reveals the share, and from it their contribution (share x total / reserved, all public). A partial unwrap reveals a lower bound. The same applies to a dividend or a refund converted back to the plain quote token, and to a conversion made from the fresh recipient address: the amount shown leads back to the contribution by public arithmetic. The contract never reveals an amount; holders reveal their own when they exit.<!-- Updated: Red Team Session 3 - Dividend and refund conversions reveal as much as a share does -->
- With few honest contributors, the total gives amounts away. Whoever controls all the other wallets learns the last one's amount.
- Zama's key holders, acting together, can decrypt. This is a trust assumption, not a mathematical guarantee.
- The per-wallet limit and the hard cap are public numbers. What is encrypted is each amount and the check against them.
- Near the hard cap, a contributor can learn the running total before the close. It can decrypt whether its own contribution was accepted, and a refused one costs gas only, so within one wallet limit of the cap a few tries narrow the total down. A wallet limit well below the hard cap keeps this window small; a wallet limit equal to the hard cap (which the contract allows) opens it for the whole raise.
- A relayed claim with a non-zero tip tells the relayer the share. The tip is a fixed fraction of the share and the relayer can decrypt what it was paid. The signed claim does not name the relayer, so anyone who sees it can submit it and take the tip. A tip of zero avoids this.
- A raise that fails still reveals its total. With one contributor, that total is the contributor's amount. A raise that stalls after the close and is aborted leaves its total publicly decryptable too.
- The auditor learns more than contributions. From a wallet's contribution and the public total, reserve and revenue figures it can calculate that wallet's share and dividends. The grant cannot be withdrawn. The creator can name itself, and the creator or Flap's Guardian can change the auditor until the first contribution arrives.
- Flap's Guardian can upgrade every launcher at once, with no delay. An upgrade could grant decryption of every contribution in every raise. This is Flap's factory rule, and we state it as a trust assumption.
<!-- Updated: Red Team Session 2 - Six limits added from the 18 Dec red team -->
- The hosted app holds decryption material. It keeps the wallet's Zama decryption keypair and signed permit in the browser's storage, so whoever serves the app, or a script running on its origin, can read what that wallet can decrypt. Running the app from a local checkout removes this.
- Two descriptions stored on chain say more than the contracts do: the launcher's summary and the factory's description. They are fixed for the frozen deployment; `docs/limits.md` quotes them beside the accurate wording.
- The amounts of the two 18 Dec test runs are public. They were demonstration values, named in our own record and shown in the Sandbox. Runs recorded later publish no amount.
- Flap can change the floor multiplier, the enabled flag and the creation pause for our factory at any time, and Zama can change its BSC testnet contracts; the launcher's FHE addresses are fixed at the factory.
<!-- Updated: Red Team Session 3 - Four more limits from the second pass -->
- After the 3 Jan redeploy (Phase 10), three of the limits above apply to the previous deployment only: there is no relayer tip and the signed claim names its submitter; the auditor is final once the raise is created; the two on-chain descriptions are corrected. The auditor's ability to work out shares and dividends, and the Guardian's upgrade power, are unchanged.
- A creator may take a tranche of up to 20% of the reserved tokens, released over a stated period. The percentage, the period and every release are public, and contributors fund it: their share of the reserve is smaller by that percentage.
<!-- Updated: Validation Session 4 - Redeploy removes three limits; creator tranche added -->
- A zero contribution is possible and looks like any other. Taking part does not prove a stake.

## Misuse risks (required by the Four.meme brief, useful for all tracks)

| Risk | Mitigation in this design |
|---|---|
| Insiders quietly take most of the allocation | A per-wallet limit checked on chain under encryption (the limit is a public number; the amount and the check are encrypted). It does not stop one party using many wallets. The creator buys nothing at launch (`creatorBuyQuote` is fixed at 0, `ConfidentialCrowdLauncher.sol:650`), but can contribute like anyone else. The auditor view helps only when the auditor is not the creator |
<!-- Updated: Red Team Session 2 - Removed the claim that the creator's allocation is a public parameter -->
| A creator stalls after the sale | Every step after the deadline is public; refund path when the minimum is missed |
| Hidden amounts used to hide the source of funds | Addresses stay public; wraps are public; the tool hides amounts inside one raise only |

## Repository layout

```
ciperraise/
  contracts/
    src/ConfidentialCrowdLauncher.sol, ConfidentialCrowdLauncherFactory.sol,
        quote/NativeQuoteAdapter.sol, quote/Erc20QuoteAdapter.sol,
        vault/CrowdTaxVault.sol, vault/CrowdTaxVaultFactory.sol (P1),
        adapters/OpenFourRaiseAdapter.sol (P3)
    src/flap/            Flap's base contracts and interfaces, copied with attribution
    test/unit/           FHE mock + Portal mock (incl. EIP-712 claim & vault tests)
    test/fork/           Dual-chain BSC Mainnet (56) & Testnet (97) fork suite, seven tests per chain, FHE mocked
    script/              Deploy.s.sol, deployments/bsc-testnet.json
  apps/web/              Vite + React, @zama-fhe/sdk, viem, Flap launcher component, 30s Judge Sandbox & leak comparator
  scripts/               keeper.ts, mine-salt.ts, e2e-testnet.ts, check-no-amount-leak.ts, check-decrypt-denied.ts
  evidence/              testnet-run-*/ (hashes, addresses, script output)
  docs/                  threat-model.md, decisions/, submission/
```
<!-- Updated: Validation Session 1 - Updated repo layout for ciperraise, P1 vault, dual-chain fork tests, and Judge Sandbox -->
