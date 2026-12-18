# Competitor comparison: Flap "Privacy-Powered Token Launches" track

Sources: HackQuest project pages, the competitors' public GitHub READMEs and docs, Flap's Pool Launch docs, and our own contracts (`contracts/src`) and `docs/audit-phase3.md`. Read on 2026-12-17. Nothing here comes from running the competitors' code, so every competitor claim is "as stated by the team" unless marked *inferred*.

## What the track asks for

Provisional criteria (HackQuest): Flap Pool Launch integration, privacy design (what is protected and how), originality and utility for issuers or participants, and a working end-to-end prototype. $5,000 total. The brief names "confidential auctions, private fundraising, anonymous participation or privacy-preserving rewards". Zama's separate $10,000 track names "sealed-bid token sales" and requires FHE on BNB testnet. Deadline 2027-01-15.

## The field at a glance

| Project | Core idea | What hides the amount | Amount public after reveal? | Portal integration evidence | Live deployment |
|---|---|---|---|---|---|
| **CipherRaise (us)** | Capped crowd raise; caps and totals computed on encrypted values | Zama FHE (`euint64`), encrypted for the whole life of the raise | **No.** Only the pool total is decrypted | Real `launchTaxTokenV2`; 10 of 10 fork checks on BSC 97 and 56; live `0x7777` launch, claims, swap tax and vault dividends on chain 97 | BSC Testnet, verified run |
| VeilLaunch for Flap | Sealed-bid book, uniform deposit, one clearing price | Hash commitment | Yes, at reveal | `launchTaxTokenV2` via a **mock** Portal (21 Foundry tests) | None; labelled simulation |
| Blind Launch (SealedFlap) | Top-N sealed-bid auction, uniform lowest-winning price | Hash commitment | Yes, at reveal | Own README: Portal wiring "not claimed as done yet" | Factory and sample auction on chain 97 |
| ShadowFlap | Blind commit, relayed reveal, stealth claim and tax vault | Hash commitment (hides `stealthSigner`, salt, amount) | Amount yes at reveal (*inferred*: the commitment includes it) | Fork tests against the real Portal on 56 and 97, 10 of 10; no live launch described | Studio demo site; contracts verified by fork tests |
| SignalX Private Launch | Commit-reveal launchpad, pro-rata fill | Hash commitment | Yes, at reveal | Hardhat 9 of 9; front end read-only, never signs | Factory and demo launcher on chain 97 |
| Poodfun | 1-click launch plus a Groth16 shielded pool for **post-launch buys** and creator vesting | ZK proof (Groth16) | Not applicable: there is no sealed raise | Real Flap base contracts; 30 contracts on chain 97 with Sourcify exact match | BSC Testnet, live relayer claims |
| Velumi | General privacy pool and private trading; private Flap dividend positions | ZK proofs, shielded notes | Deposits and withdrawals are public | Not a launch tool; reads Flap dividend vaults | BNB and Robinhood Chain mainnet (unaudited) |

## How each competitor works

### Commit-reveal family: VeilLaunch, Blind Launch, ShadowFlap, SignalX

All four share one shape. A bidder locks a **uniform deposit** and posts `keccak256(bidder, amount, salt)`. After the window, each bidder **reveals** the amount and salt, the contract checks the hash, and a **uniform price** is computed. The hidden thing is therefore the *order and size of bids while the book is open*. Once revealed, every individual amount is public and permanent.

- **VeilLaunch for Flap** (`simsue-labs/veillaunch`). Commit hash covers (chainid, launcher, amount, nonce). `reveal(amount, nonce, claimTo)` must send exactly `amount`; `claimTo` may differ from the sender so a relayer can reveal for a wallet that never appears. Finalize makes the revealed total `poolQuote` and calls `launchTaxTokenV2`; reserved half returns through `IStrategy.initializeDistribution`. Price is `targetRaise * amount / totalRevealed`. Unrevealed deposits are forfeited. 64-commitment cap. Best-written threat model of the group. Its own limits: the deposit equals the bid on the Four.meme variant (leaks size), mempool reveal visible, no ZK range proof, unaudited, simulation only.
- **Blind Launch / SealedFlap**. A real auction: top bids win a fixed number of slots, everyone pays the lowest winning bid or the reserve. Unrevealed bids pay a 10% penalty. Bounded to 64 bidders because `finalize()` sorts on chain. Honest README: wallet addresses public, bid amounts public after reveal, Portal call "next milestone".
- **ShadowFlap**. The most complete commit-reveal entry. Four contracts on Flap's `LauncherBase` and `DirectLaunchVaultBase`: blind `commit`, permissionless relayed `reveal` that seeds the V2 pool, EIP-712 `claimToStealth()` sending the reserved 50% to a fresh address, and a `StealthClaimVault` that takes 80% of trading tax in BNB and pays it out gasless to stealth wallets (relayer tip 0 to 500 bps). Includes `finalizeLaunchAfterRevealDeadline()` and refunds. Verified by fork tests on mainnet and testnet. Workbench with a `0x7777` salt miner, commit builder, front-run lab and dual-chain Portal telemetry.
- **SignalX**. Uniform ticket plus hash; reveal refunds the excess; pro-rata claim; unrevealed commits refund minus 5%; missed target refunds in full. Front end is explicitly read-only; creating a launcher goes through the factory by hand. "Honest limits" section states the committing wallet is public and amounts become public at reveal.

### Poodfun

Not a crowd raise. A creator launches a fixed 1B supply: 80% to a V2 pool with burned LP, 15% to trader loyalty rewards, 5% to creator vesting (7 to 365 days, global release cap of 2% of pool depth per 24h). Privacy is on the **buy side after launch**: a depth-16 Poseidon Merkle pool, a Groth16 proof generated in the browser (about 0.6s), and a gasless relayer so a buyer's wallet A never links to claim wallet B. It also supports Ondo tokenized stock pairs. Honest caveats in its README: wallet A's initial shielded deposit is visible, the trusted setup was a local testnet ceremony, one relayer. It competes on "private trading and rewards", not on "private fundraising".

### Velumi

A general privacy pool already live on two mainnets: shield funds, trade with browser-generated proofs through a broadcaster, withdraw anywhere. Supports holding Flap dividend tokens as private positions. Deposits and withdrawals still show address, amount and timing, 0.5% platform fee, unaudited, upgradeable behind a 48-hour delay. It is a possible *complement* to a Flap launch, not a launch mechanism.

## How CipherRaise differs

From our contracts: `ConfidentialCrowdLauncher` holds each contribution as `euint64`, enforces the per-wallet cap and hard cap with `FHE.le`, `FHE.select` and `FHE.sub` on ciphertexts, and keeps `totalRaised` encrypted. `close()` marks only the total publicly decryptable; `finalize()` checks the Zama KMS signature on it. Contributors' reserved-token shares are wrapped into an encrypted share token, and `CrowdTaxVault` streams tax dividends as encrypted payouts with `claim`, `claimTo` and EIP-712 `claimToWithSig` (relayer tip capped).

### Where we are stronger

1. **No individual amount is ever revealed**, before or after launch. All four commit-reveal rivals publish every bid at reveal. This is the single clearest sentence for the "privacy design" criterion.
2. **Caps are enforced on hidden values.** Commit-reveal cannot check a per-wallet or hard cap without opening the bid. Ours rejects over-cap amounts under encryption, and an over-cap attempt is refunded without leaking the number (the verified run shows Alice's 500 over-cap attempt).
3. **Privacy outlasts the raise.** Share tokens and tax dividends stay encrypted, so the mechanism covers private fundraising and privacy-preserving rewards together. ShadowFlap covers the claim path by address hiding, but the amounts it pays are visible.
4. **Evidence is on a live chain**: a real `0x7777` token, claims, swap tax and vault dividends on BSC Testnet, plus the 10 of 10 dual-chain fork suite. VeilLaunch and SignalX tests use a mock Portal or a read-only front end. Blind Launch has not wired the Portal.
5. **Second track.** None of the six uses FHE, so none can enter Zama's $10,000 track. We can enter both.
6. **Failure handling is complete**: below minimum raise refunds, `abortStalledClose`, `abortLaunch`, refunds without revealing amounts, and a written audit (`docs/audit-phase3.md`).

### Where we are weaker

1. **Dependency on Zama's KMS.** Between `close()` and `finalize()` there is a 7-day `abortStalledClose` escape hatch, and a failed launch can be aborted after 24 hours. A stall while the pooled quote is being unwrapped has **no on-chain exit** (verified: `launch()` and `abortLaunch()` both need the unwrapped quote and the OZ wrapper has no cancel path). Disclosed in `docs/audit-phase3.md` and the sandbox threat model. Commit-reveal rivals have no off-chain dependency at all.
2. **Testnet only for FHE on BNB.** Zama's BNB deployment is testnet; mainnet readiness is not something we can show. Commit-reveal and ZK rivals can fork mainnet. Flap also needs to audit and enable any mainnet launcher factory, which applies to everyone.
3. **Guardian trust.** Beacon upgrades and quote-adapter allowlists sit with Flap's Guardian. ShadowFlap has the same pattern; it is not a differentiator either way.
4. **Addresses are still public.** Anyone can see which wallets sent a confidential transfer, and `contributorCount` counts every callback including rejected ones, so participation is visible. Our docs already say this. A competitor selling "stealth" claims may look stronger on wallet unlinking even though we also support `claimTo` and relayed claims.
5. **Number type**: 64-bit, 6-decimal units bound a raise at about 18.4 trillion quote units, which is not a practical limit; cap checks cannot overflow and tax-vault revenue reverts first. FHE operations still cost more gas than a hash check.
6. **Uniform price, not an auction.** The opening price is the total raised divided by the pool tokens, set by aggregate demand and the same for everyone, and each share is pro-rata. It has no per-bid competition. Blind Launch offers real competitive bidding; we do not, and neither do VeilLaunch or SignalX.
7. **Less to look at for a judge in two minutes.** Poodfun's trading terminal and ShadowFlap's lab are tangible. Our diagram sandbox addresses this, but the privacy gain (a number that never appears) is invisible by nature and needs a clear "what an observer sees" panel.

## What to borrow or answer

- Publish a **threat-model table** like VeilLaunch's (attacker, capability, what stops it, residual risk) next to the leak comparator. It is the clearest way to answer "explain what the mechanism protects".
- Be explicit about **who can decrypt what**, which Zama's track criteria ask for: the public total, each contributor for their own amount, an optional auditor, nobody else.
- Keep the honest limits visible; every serious competitor lists theirs, and a judge will compare.
- Consider whether a short note on **post-launch trading privacy** is needed. Poodfun and Velumi cover it. We do not claim it, and should say so.

## Not verified

- ShadowFlap's reveal exposing the amount is inferred from the commitment formula and the described flow, not read from the contract source.
- Poodfun, ShadowFlap and Velumi figures (constraint counts, test counts, deployment status) are the teams' own claims.
- A second repository named `newgodev/veillaunch` ("Sealed Genesis", stealth addresses, deposit tiers) appeared in results. It may be a different entry; not analysed.
- Exa's multi-step Agent mode (billable) was not used; findings come from search and page fetches.

## Unresolved questions

- Does the Flap track weigh mainnet readiness? The brief lists only integration, privacy design, originality and a working prototype.
- Should we enter the Zama track as well as the Flap track with one codebase? That needs a decision on submission wording and two videos.
