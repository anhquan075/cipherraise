# Research Report: Four.meme and Flap tracks, and the open hackathon questions

Conducted 16 Dec 2026, 21:00-22:00 (Vietnam time). Inline, no subagents. Web search through exa (budget lifted by the user), primary sources read with `gh api`, two facts checked on chain with `cast`.

## Executive Summary

**Four.meme ($5,000; 3,000 / 2,000): do not enter as the main project.** Seven entries were public within 36 hours for two prizes. Every idea in the track brief already has at least one entry. Nobody can integrate with production OpenFour during the hackathon: module and preset registration is done by OpenFour after an audit. The best real integration available to anyone is a private fork of the Registry on BSC testnet.

**Flap ($5,000, split pending): there is a real gap, worth building as our primary Flap + Zama entry.** Four privacy entries exist. All use hash commit-reveal plus stealth-address claims, and none shows a real launch through the live Portal. Two things are open: (1) amounts that stay hidden after the sale, which needs encryption (Zama FHE on BSC testnet) and not a hash; (2) an end-to-end launch on BSC testnet with transaction hashes. On testnet the Portal does not require Flap to enable a factory first (checked on chain). The same build fits Zama's track, whose idea list names "sealed-bid allocations for token sales and launchpads".

**Hackathon rules.** Editing after submit: yes, until the deadline (HackQuest guide). Several tracks for one project: not stated for this event, but BNB Chain's previous HackQuest event allowed it in writing and entries here already list two tracks. Team size: no limit published. Zama's bonus pool does not apply to this team.

## Research Methodology

- Sources: about 17 exa searches and page fetches, about 12 `gh api` reads of OpenFour and Flap source, 5 `cast` calls on BSC mainnet and testnet.
- Dates of material: Jun 2024 (HackQuest guide) to 16 Dec 2026.
- Terms: OpenFour Hub, OpenFour Boost, TradeModule, proof hook, Flap Pool Launch, Launcher Factory, creation floor, sealed-bid, Zama Season 6, routing report, multi-track, HackQuest edit submission.

## Key Findings

### 1. Hackathon rules (answers to the open questions)

| Question | Answer | Evidence | Confidence |
|---|---|---|---|
| Can a submission be edited after submit? | Yes, before the deadline | HackQuest step-by-step guide: "you can edit your submission before the deadline", "Save and resubmit" (2024 guide; UI may have changed) | Medium-high |
| One project in several tracks? | Not stated for this event. Likely allowed | BNB Bangkok (BNB Chain on HackQuest, 25-27 Nov 2026): "Select at least one track ... select any sponsor challenges you want to enter". Here: Juice lists Four.meme + Nym; Duga lists "Zama (primary), Four.meme". Against: this event says "Choose a partner track" and "its selected track" | Medium |
| Several projects from one builder? | Happens in practice | One builder has four entries in four tracks (VeilFour, ShadowFlap, BowPayroll BNB, HinkalDesk BNB). HackQuest blog: "You are allowed to submit multiple projects" | High |
| Team-size limit? | None published | Not on HackQuest, the BNB blog or BNB event terms. Another HackQuest event sets 1-5, so limits are per organiser | Low (absence of evidence) |
| Zama bonus pool (10,000 cUSDT)? | Not for this team | "Who is eligible: anyone who submitted a project in a previous season of the Zama Developer Program", matched by GitHub username | High |
| Flap final requirements? | Still "preliminary" | Flap's Bangkok track (Nov 2026) required: launch through a Launcher Factory, full flow on BSC testnet, own launch UI from Flap's template. Expect the same | Medium |
| Four.meme extra step? | Yes | "The partner guide lists a Partner submission form"; VeilFour states it filed an "OpenFour Partner Builder Form" | High |

Still only answerable by the organisers: the multi-track rule and team size. Message to post in the BNB Hack Telegram is in the plan.

### 2. Four.meme track: what OpenFour really allows

Source: `four-meme-community/openfour-docs` (developer guide, `OpenFourTypes.sol`, `IOpenFourCore.sol`, fork-deploy and register guides).

- **Six slots per token:** Token, Vault, Curve, Trade, Migrate, optional CustomData. `OpenFourCore` calls them in a fixed order.
- **A `bytes proof` argument passes through every trade:** `buy(token, amount, maxPay, options, proof)`, `buyByBudget`, `sell`. It reaches `CurveContext.proof`, `TradeContext.proof` and `TradeHookContext.proof`. This is the hook every privacy entry uses.
- **Trade and Curve modules are view-only.** A rejection returns `allowed = false` with `revertData`; it must not revert or write. State (nullifiers, per-buyer totals) can only be written in CustomData `afterHook`, after the trade.
- **No batch or auction step in Core.** Trades execute one at a time at the curve price. A sealed-bid or uniform-price sale cannot run inside Core; it has to sit in front of it (own contract that then buys through Core) or be a different curve.
- **Production registration is closed.** "Module registration is performed by OpenFour officials/governance. It is not a public entry point." The register guide forbids `chainId` 56.
- **What a builder can do:** `developer/fork-deploy` creates a developer-owned Registry and Core on BSC testnet that reuse the on-chain implementations. Register modules and a preset there, then create, buy, sell and migrate for real. `createToken` needs a signature from `Core.signer`, which on a fork is the builder.
- Addresses: Core mainnet `0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3`; testnet Core `0xd6DAC7815A3B007822E0829bcDB3f193041285Db`, Registry `0xE5014c0616e528B0ABF7CC120A58032c1FbE7060`.

Entries found (16 Dec):

| Entry | Mechanism | Privacy tech | OpenFour integration | Notes |
|---|---|---|---|---|
| Juice | Eligibility proof in Trade slot, nullifier quota, Whale Pass | Groth16 (BN254), Poseidon nullifiers; Nym for RPC | Own launch hub on BSC testnet, modules cloned; 5 real proof buys | Strongest. Also targets Nym |
| VeilFour | 3-phase sealed commit, stealth relayer, club pass | keccak commitments, EIP-712 | Modules written to the interfaces; fork tests; simulator | Same builder as ShadowFlap |
| VeilLaunch (newgodev) | Sealed genesis batch, uniform price | keccak commit-reveal, Merkle | Mock adapter, simulator | Same builder as VeilFlap |
| VeilLaunch (lumuti118) | Private allocation, commit-reveal-claim | keccak, Merkle | None (plain ERC-20 consumer), testnet | Same builder as a Nym entry |
| MemeVeil | Sealed trade intents, shuffled batch fill | keccak commit-reveal | Simulated curve, adapter planned | 16 tests, testnet |
| Duga Confidential | Encrypted prediction market on "will it graduate" | Zama FHE | Resolver reads token phase (simulated token) | Zama primary |
| PredictLaunch (Bangkok, Nov) | Prediction-market raise | none | Own OpenFour fork + preset, real testnet flow | Not a privacy entry; shows the real-integration pattern |

Assessment against the rubric (privacy and threat model 30, ecosystem fit 25, innovation 20, execution 15, UX 10): the innovation slot is taken for sealed launches, ZK eligibility, private allocation, sealed trading and encrypted predictions. Two prizes only.

### 3. Flap track: what Pool Launch really allows

Source: `docs.flap.sh` (Pool Launch pages), `flap-sh/FlapPoolLaunchVaultExample` (interfaces, `CrowdLauncher.sol`, test guide), on-chain calls.

- **Two things to build.** A **Launcher** (created by your Launcher Factory through the Portal) holds all logic before the token exists: presale, mint, auction, crowdfund. When its condition is met it calls `launchTaxTokenV2` once; one transaction creates the tax token, seeds a PancakeSwap V2 pool, burns the LP. An optional **Vault** receives a share of the trading tax and can hold reserved tokens.
- **The Launcher is free-form.** The Portal "does not read your Launcher's internal state; it only checks the launch itself". Any privacy scheme can live there.
- **Hard constraints at launch:** quote must be an enabled pair (native BNB or an ERC-20 Flap enabled); `msg.value` must equal `poolQuote + creatorBuyQuote`; token address must end in `7777` (mine a salt, lock it from the Launcher); tax at most 10%; `totalSupply - poolToken` must go to a strategy or the vault.
- **Liquidity floor:** `creationFloor = $750 x multiplier x totalSupply / poolToken`. All supply in the pool: $750. Half in the pool: $1,500 (about 2.5 BNB at $600). Below it the launch reverts `LaunchLiquidityTooLow`. Twice the floor marks the token graduated.
- **Mainnet is closed** until Flap audits and enables the factory. Checked: `newLauncher` with an unknown factory on mainnet reverts with `0xa8a3c683` = `LauncherFactoryNotEnabled(address)`.
- **Testnet is open at creation.** The same call on BSC testnet does not hit that error (it fails later, for an unrelated reason: the test factory was not a contract). Docs agree: "On BSC Testnet, you can test Launcher creation from its schema before the factory is enabled."
- **Flap does enable hackathon factories on testnet.** PredictLaunch's factory `0xFe9E...5623` reads `enabled = true, multiplier 10000`; an arbitrary address reads `false`. Enabling also binds the UI.
- Portal (both chains) `0x000042108465206185A077Edc3F3fd2b49060000`. Portal version `v1.1.2`. Examples: `MintLauncher`, `CrowdLauncher` + `CrowdVault`, each with fork tests on both chains.
- UI: Flap hosts a default creation form from `launcherDataSchema()`; the launch page needs a `Launcher` component from Flap's UI template.

Entries found (16 Dec):

| Entry | Mechanism | Privacy tech | Flap integration | Real testnet launch shown |
|---|---|---|---|---|
| ShadowFlap | Blind commit, relayed reveal, stealth token and tax claims | keccak, EIP-712 | Launcher and Vault on Flap's bases; fork tests | No (fork tests only) |
| VeilFlap | Fixed tickets bound to a stealth recipient; stealth tax claims | keccak | `IStrategy` + vault interfaces; studio page | No |
| Blind Launch by SealedFlap | Sealed-bid uniform-price auction in front of a launch | keccak commit-reveal | Adapter from the Portal ABI; auction on testnet | No (auction only) |
| PredictLaunch (Bangkok, Nov) | Prediction-market raise | none | Enabled factory, full testnet flow | Yes |

What commit-reveal does not give: every bid and amount becomes public at reveal; a bidder can walk away (priced with a bond); the deposit leaks a ceiling. None of the three hides anything after the sale.

### 4. Zama on BSC testnet (needed for the Flap gap)

- Zama Protocol is live on BSC testnet since 15 Dec 2026; mainnet Q1 2027. Same Solidity and SDK tooling as Ethereum.
- ERC-7984 confidential tokens; "any BEP-20 token ... can be wrapped into a confidential version" (OpenZeppelin Confidential Contracts). Balances and amounts are encrypted; **addresses, token contract and timing stay public**.
- Testnet assets: confidential token registry, `cUSDCMock`, `USDCMock`.
- Zama track: BSC testnet deployment, live web demo, 3-minute video, X thread; judged on use case, confidentiality design, function, UX, mainnet readiness; 3,500 / 2,500 / 2,000 / 1,000 / 1,000 cUSDT. Workshop 22 Dec, 10:00 UTC.
- Zama entries seen: Duga Confidential, Confidential Agent Treasury, CloakVault (includes a sealed-bid OTC pool), VeilBooks (sealed-bid RFP escrow), several payroll apps. No sealed-bid token launch on a real launchpad found.

### 5. Other tracks, as context

- **Nym:** Nymlane, Juice, Stealth RPC Agent. No new entries found. Nym published the judges' checklist: `nym.com/docs/developers/routing-report` (four parts, pass conditions, Node check needs 22.17+ or 24.2+, typical latency: setup 4-30 s, first request to a host several seconds, later 0.6-2.6 s).
- **Privacy Pools:** BowPayroll BNB (builds calldata, reads live endpoints; no private flow shown), GajiSenyap (simulator). No entry found that completes a real private flow. No BSC testnet deployment exists: production is BSC mainnet, development is Sepolia.

## Comparative Analysis

| Option | Prize | Entries found | What we would add | Main risk | Verdict |
|---|---|---|---|---|---|
| Confidential launcher, Flap (+ Zama) | $5,000 (+ up to 3,500 cUSDT) | 4 on Flap, none encrypted, none launched | Amounts hidden for good; real testnet launch | FHE design work; testnet BNB for the floor; Flap UI template | Primary entry (Flap + Zama) |
| Four.meme | $5,000 (2 prizes) | 7 | Nothing clear | Crowded; production integration impossible | Skip as a main entry |

## Implementation Recommendations

### If the team builds the Flap entry: confidential crowd launcher

1. **Launcher (new):** contributors send an encrypted amount of a confidential wrapper of WBNB (ERC-7984 wrapper we deploy on testnet). The Launcher adds ciphertexts. At close it requests public decryption of the **total only**, unwraps that total to BNB and calls `launchTaxTokenV2` with it as `poolQuote`.
2. **Allocation:** each share is `contribution x reserved / total`, computed on ciphertexts (division by the now-public total). Paid as a confidential balance of a wrapper over the launched token; the holder unwraps when they choose.
3. **Vault (optional):** tax revenue shared pro rata to the encrypted contributions.
4. **What stays private:** each contributor's amount, during and after the sale. **Public:** who took part, the total, the launch.
5. **Reuse for Four.meme (only if multi-track is confirmed):** the same raise contract buys a whole sale through a forked OpenFour Core, as PredictLaunch did.

Three spikes before committing (2 days): (a) deploy Flap's `MintLauncher` example on BSC testnet and launch once, to confirm an un-enabled factory can launch and to measure the BNB the floor needs; (b) wrap, confidential transfer, aggregate and decrypt a total on BSC testnet with Zama; (c) ask Flap in the Telegram to enable the factory on testnet and for the UI template branch.

### Common pitfalls

- Claiming anonymity. Zama hides amounts, not addresses. Say so.
- Fork tests presented as a launch. Judges of the last Flap track asked for a real testnet launch.
- Wrapping BNB in the same transaction as contributing: the wrap amount is public and would leak the contribution. Wrap first, in another amount.
- Testnet BNB: one launch with half the supply in the pool needs about $1,500 of quote at Flap's configured price.

## Resources & References

- https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon
- https://www.bnbchain.org/en/blog/introducing-the-bnb-chain-privacy-hackathon-with-65-000-in-base-prizes
- https://www.hackquest.io/hackathons/BNB-Bangkok (multi-track wording; Flap and OpenFour track rules, Nov 2026)
- https://www.hackquest.io/blog/A-Step-by-Step-Guide-for-Linea-Dev-Cook-Off (edit before deadline)
- https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain
- https://www.zama.org/post/zama-is-now-multichain-bringing-confidentiality-to-the-bnb-chain-ecosystem
- https://github.com/four-meme-community/openfour-docs (developer guide, `contracts/libraries/OpenFourTypes.sol`, `developer/fork-deploy`, `developer/skills/openfour-developer/register.md`)
- https://openfour.dev/ , https://four-meme.gitbook.io/four.meme/about-four.meme
- https://docs.flap.sh/en/flap/v2/developers/pool-launch/build-on-pool-launch
- https://docs.flap.sh/en/flap/v2/developers/pool-launch/basic-and-mechanism
- https://docs.flap.sh/en/flap/v2/developers/deployed-contract-addresses
- https://github.com/flap-sh/FlapPoolLaunchVaultExample
- https://nym.com/docs/developers/routing-report , https://github.com/nymtech/nym/pull/7514
- https://docs.privacypools.com/deployments , https://docs.privacypools.com/deployments/bnb
- Entries: hackquest.io/projects/VeilFour, /ShadowFlap, /Blind-Launch-by-SealedFlap, /MemeVeil, /BowPayroll-BNB; github.com/123456ganz/juice, newgodev/veilflap, newgodev/veillaunch, lumuti118/bnb-fourmeme-veillaunch, Emnirex/memeveil, profit44/duga-confidential, Chomtana/predictlaunch

## Unresolved Questions

1. Multi-track for one project, and team-size limit: only the organisers can confirm. Evidence points to "allowed".
2. Can a Launcher from a factory Flap has not enabled complete `launchTaxTokenV2` on testnet? Creation is open (checked); the launch step is not yet checked. Spike (a).
3. How much testnet BNB does the creation floor need at Flap's configured testnet price, and is there an enabled test stablecoin that can be minted?
4. Zama on BSC testnet: decryption latency, and whether a confidential wrapper over WBNB works with the published wrapper contract unchanged. Spike (b).
5. Flap's final requirements and prize split are still "preliminary" and "pending".
6. Entry counts are what search found on day 2. More exist that are not indexed yet.
