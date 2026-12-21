# CipherRaise threat model

Who can see what, who can do what, and what we rely on. This page is the map. [`docs/limits.md`](./limits.md) holds every limit in full with the code lines behind it, and the pages below the table link there instead of repeating it.

**What is protected: the amount of each contribution, each share and each dividend. What is not: addresses, timing and the total.** Zama FHE hides amounts. It does not make a wallet anonymous, and nothing here should be read that way.

This is a self-assessment. An external audit is still outstanding (see [mainnet readiness](./mainnet-readiness.md)).

## Assets

| Asset | Why it matters |
|---|---|
| A contributor's amount | Reveals position size, and with the public total, share and dividends |
| A contributor's share and dividends | Derived from the amount; a conversion to the plain token shows their size |
| The funds in the launcher and the tax vault | Held until launch, refund or claim |
| The raise's liveness | A raise must reach launch or refund and must not stall |

## Who can see or do what

Each row says what the party can do and which test or script shows it. Source lines are in `limits.md` where it covers the row.

| Party | Sees | Can do | Shown by |
|---|---|---|---|
| Anyone watching the chain | Addresses, timing, wraps, the total after close (unless `minContributors` fails), the launch, all trading | Send the public lifecycle steps (close, confirmCrowd, finalize, unwrap, launch, abort) and contribute; cannot change any amount | `check-no-amount-leak.ts`, `Contribute.t.sol`, `MinCrowd.t.sol` |
| A contributor | Their own amount, and whether a contribution was accepted | Learn the running total near the hard cap by probing | `Cap.t.sol` `test_hardCapIsAnOracle_refusedProbesRevealTheRunningTotal` |
| A stranger asking Zama to decrypt | Nothing | Nothing | `check-decrypt-denied.ts`: refused for the contribution (user and public decryption) and the share |
| The auditor, if named | Every wallet's running contribution and refunds | Derive each wallet's share and dividend from public figures. Fixed when the raise is created | `Access.t.sol`; live `verify` in `keeper-live-raise.ts` |
| The raise creator | Public data only | Name an auditor once; take a stated, vested tranche up to 20%; contribute like anyone | `CreatorVesting.t.sol` |
| A relayer of a signed claim | The claim's contributor, recipient and deadline | Submit only the claim that names it. No tip, so it learns no amount | `Eip712Claim.t.sol` (the launcher's relayed claim); the vault's relayed claim ran live on 19 Dec |
| The keeper | Public data only | Send close, finalize, unwrap, launch and the aborts, which anyone may send | `keeper-decision.test.ts`; live run, 19 Dec |
| Zama's key holders | Everything, acting together | Decrypt; stall an unwrap | A trust assumption, not a property of the code |
| Flap's Guardian | Everything it chooses to grant itself | Upgrade the launcher and vault implementations with no delay | A trust assumption: Flap's factory rule |
| Whoever serves the web app | What the signed-in wallet can decrypt | Read the keys the browser stores | Run from a local checkout to remove it |

## Attacks considered

| Attack | Outcome |
|---|---|
| Read an amount from calldata, an event or storage | Amounts are ciphertext handles. `check-no-amount-leak.ts` scans a run for them. It does not see amounts passed between contracts inside one call |
| Learn from reverts, gas or event order whether an amount was accepted | An accepted, a wallet-limit-refused, a hard-cap-refused and an uncovered contribution run the same FHE operations and emit the same events: `Inference.t.sol`. Gas is not compared, because the mock's gas depends on stored values |
| Credit an amount that was refused, or return and credit the same funds | Only the quote token may call the contribution callback, and a refused amount is credited as zero: `Contribute.t.sol`, `Cap.t.sol` |
| Replay or redirect a signed claim | The signature binds contributor, recipient, submitter, nonce, deadline, chain and contract: `Eip712Claim.t.sol`. A vault signature cannot be withdrawn before its deadline (a limit) |
| Claim more than the reserve | Shares are computed from the revealed total and cannot sum above the reserve: `ShareMath.t.sol` (`testFuzz_proRataShareConservation`, two wallets); the tranche split is checked in `CreatorVesting.t.sol`. No Echidna property reaches `finalize` or the shares |
| Strand the funds | `abortStalledClose` after 7 days (in `CheckingCrowd` or `Closing`) and unified `abortLaunch` after 24 h (re-wrapping completed unwraps OR calling `cancelUnwrap` on `CancellableConfidentialQuoteToken` v2 wrappers) return funds. Immutable third-party ERC-7984 wrappers and legacy `v3.0.0`/`v1.3.0` wrappers still carry the unwrap stall risk | `AbortLaunch.t.sol`, `CancellableUnwrap.t.sol`, `CloseFinalize.t.sol`, `MinCrowd.t.sol`; Raise B live `abortStalledClose` eligible 26 Dec 2026 08:54 UTC |
| Take the creator's tranche early or redirect it | Owned by the creator, linear release: `CreatorVesting.t.sol` |
| Many wallets controlled by one party | Funded Sybils paying `>= minCountedUnit` can still satisfy `minContributors` (raises Sybil cost floor; not Sybil-proof). Dust (1-wei) probes do not increment `nonzeroCount` | `MinCrowd.t.sol` |
| A tiny crowd gives amounts away | On `v3.2.0`/`openfour-v1.4.0` raises with `minContributors > 0`, `confirmCrowd()` seals `totalRaised` and sets `crowdFailed = true` / `Refunding` when fewer than `minContributors` material wallets participated. When `minContributors == 0`, the app's privacy-floor meter warns only | `MinCrowd.t.sol` |
| App-RPC IP correlation & claim recipient link | Opt-in fail-closed Nym Mixnet covers app-originated RPC reads only (MetaMask broadcasts & Cloudflare-fronted Zama relayer remain clearnet). ERC-5564 stealth `claimTo` uses WebCrypto PBKDF2+AES-GCM keystores across all 3 claim panels, but `Claimed(contributor, recipient)` is public on-chain and stealth unwrap requires independent gas | `nym-transport.test.ts`, `stealth.test.ts`, `nym-routing.spec.ts`, `evidence/nym-routing-report.json` |

## Misuse

| Risk | In this design |
|---|---|
| Insiders take most of the allocation | The per-wallet limit and hard cap are checked under encryption. The creator buys nothing at launch but may contribute. The creator's tranche is public and shown before contributing |
| A creator stalls after the sale | Every step after the deadline is public and anyone may send it; the refund path covers a missed minimum |
| Hidden amounts used to hide the source of funds | Addresses and wraps are public. The tool hides amounts inside one raise only |

## Not covered

- Flap's own contracts (`contracts/src/flap/`) are taken as correct.
- No Echidna run covers the `finalize` path or the tax vault's revenue accounting, and neither Slither nor Echidna runs against the real Zama stack.
- Zama's decryption service, its key management and its testnet contracts.
- The browser, the wallet and the machine of whoever uses the app.
