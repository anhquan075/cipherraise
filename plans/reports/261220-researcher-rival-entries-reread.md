# Rival Flap-track entries: re-read, 20 Dec 2026

## Outcome

Most of the eight rows in the plan's "What we claim" table still hold. Four facts around the table need changing:

1. **The numbers are likes, not votes.** Each HackQuest project page stores the figure as `"likes":581` (Poodfun). The page data has no vote field. CloakFlap has moved from 500 to 514; the other seven are unchanged.
2. **The sentence "We saw none of them in the eight entries' own material" is wrong as written.** Several rivals have claim-to-another-address, a per-wallet cap, private dividends or vesting. None of them uses encryption for these, and none applies a cap under encryption. The claim survives only if it says "under encryption" or "with amounts encrypted".
3. **A new rival, FogLaunch, combines Zama FHE with a real Flap Portal launch on BSC testnet.** That is the space CipherRaise claims for itself. Its HackQuest page exists but is not submitted yet (`"isSubmit":false`, no hackathon linked, created 18 Dec). Its launched token is a clone of the same Flap tax-token implementation as our run 1 token, which strongly suggests it went through the live Portal. If it submits, our "Yes: real Portal launch" and "only FHE entry" positioning is no longer unique.
4. **Two rival repositories are gone.** The GitHub accounts behind ShadowFlap (`webinstudio-plugins`) and VeilLaunch (`simsue-labs`) return 404, and Wayback has no copy. Their rows now rest on our 17 Dec source read (ShadowFlap), the 18 Dec research run (VeilLaunch) and each entry's own HackQuest description, which I read today.

Verdicts by row: Poodfun CONFIRMED. CloakFlap PARTLY. ShadowFlap UNREADABLE (the HackQuest text agrees with our row). VeilLaunch CONFIRMED from its HackQuest text, with the repository unreadable. Blind Launch CONFIRMED. Velumi CHANGED. SignalX PARTLY. SealedLaunch CONFIRMED.

## Method

- **HackQuest pages.** I fetched each entry's page with curl and read the project object in the server-rendered payload: likes, creation date, repository link and description. I did not run any rival code. Solidity and READMEs were read as text from raw.githubusercontent.com or through `gh api`.
- **On-chain checks.** Read-only `cast call` / `eth_getCode` against public BSC RPCs, for SignalX's demo launcher, FogLaunch's tokens and our own run 1 token.
- **Finding new entries.** HackQuest's public GraphQL `listProjects` filtered by the hackathon ID, plus two web searches.

## Per-entry tables

### Poodfun (581 likes)

| | |
|---|---|
| **Our row** | Hides: "The link between the buyer and the claiming wallet, with Groth16 proofs. Not a sealed raise: the V2 launch is public first, and deposits, exits and pool trades are public". Launch: "A test-portal harness is reported; no official launch established" |
| **Found** | [README](https://github.com/123456ganz/poodfun) says "What is hidden on-chain: The cryptographic link between buyer **Wallet A** and holder/claimer **Wallet B**" and "Wallet A's initial shielded deposit into `PoodfunZkShieldedPool` is visible on-chain". `PoodfunZkShieldedPool.sol:72` declares `event TokensShielded(address indexed token, uint32 indexed leafIndex, uint256 indexed commitment, uint256 amount)`. `PoodfunGhostLauncher.sol` `contributeShielded` checks `if (msg.sender != creator && msg.sender != hub) revert Unauthorized();`, so this is not a crowd raise. Four tokens (POODG, AETHR, HLC, KSTL) are live on BSC testnet through its own `PoodfunTestnetPortal`, described in source as a "Full Flap-compatible `IPortal` interactive BSC Testnet Hub". The official Portal appears only in "12/12 Live Fork Tests … zero mocked Portal calls". It uses Groth16, not FHE. It has vesting ("Creator Private Vesting", "<= 2.00% / 24h" anti-dump), shielded fee rewards ("Pure Single-Asset ERC-4626 ZK Quote Rewards") and claims to a fresh Wallet B through a relayer with a "<= 1% fee cap". I saw no per-wallet cap. Last push was 2026-12-18 12:54 UTC. |
| **Verdict** | CONFIRMED |
| **Proposed cell** | Launch: "Tokens launched on BSC testnet through its own `PoodfunTestnetPortal`; the official Portal only in fork tests". How we know: "Own repository read (README and contracts), 20 Dec" |

### CloakFlap (514 likes, was 500)

| | |
|---|---|
| **Our row** | Hides: "Ticket contents and recipient until reveal. Deposit sender, value and timing, the reveal and the claim are public". Launch: "No: mock Portal". How: "Research run …; not re-read by us" |
| **Found** | [README](https://github.com/syk808/cloakflap-bnb): "This zero-cost hackathon prototype self-deploys `MockFlapDirectPortal` on BSC Testnet (97)"; liquidity is held with "`poolAddress = address(this)`, rather than creating a live PancakeSwap V2 pair". A token, `$CFLP`, was launched through that mock. `CloakFlapLauncher.sol:291` calls its own interface, `IFlapDirectPortal(hubPortal).launchDirectPool{value: acceptedSum}`. Commit: `msg.value != fixedDepositWei` reverts, then `emit BlindedCommitSubmitted(commitId, msg.sender, commitHash, msg.value)`. Reveal emits `maxContributionWei`, so the amount goes public at reveal. The recipient stays hidden behind `blindedLeafHash` until the claim: "Post-claim, `ticketId` links the revealed commit to the recipient" and "`claimSecret` appears in calldata". It uses hashes only, with no encryption. The cap is `MAX_COMMITS = 64` in total; I found no per-wallet check. The tax vault pays pro rata in plain amounts. |
| **Verdict** | PARTLY. The amount is hidden until reveal, but the recipient is hidden until the claim, not until the reveal. |
| **Proposed cell** | Hides: "The amount until reveal, behind a fixed deposit, and the recipient until claim. Depositor, deposit value and timing are public; the reveal publishes the amount, and the claim links ticket to recipient". Launch: "No: its own mock Portal, self-deployed on BSC testnet". How: "Own repository read, 20 Dec" |

### ShadowFlap (295 likes)

| | |
|---|---|
| **Our row** | Hides: "Which address receives the payout, until disclosure. The funding amount is public (`msg.value` in `Committed`)…". Launch: "Fork tests only". How: "Source read, 17 Dec" |
| **Found** | `github.com/webinstudio-plugins/shadow-flap-bnb` and the whole `webinstudio-plugins` account return 404 through both `gh api` and curl. Wayback has no snapshot, and `shadow-flap-bnb.pages.dev` refused TLS from here. The entry's own [HackQuest description](https://www.hackquest.io/projects/ShadowFlap) says: "Passed 10/10 live Foundry fork tests (5/5 BNB Chain Mainnet + 5/5 BNB Testnet) against deployed Portal"; "Phase 1 blind commit(bytes32) hides stealthSigner and salt"; "EIP-712 claimToStealth()"; and the vault "enables gasless relayed EIP-712 stealth dividend claims with configurable relayer tip (0-500 bps)". `deploymentDetails` is null. |
| **Verdict** | UNREADABLE. The source is gone; the HackQuest text agrees with the row. |
| **Proposed cell** | How: "Source read 17 Dec; repository deleted by 20 Dec; HackQuest text re-read 20 Dec" |

### VeilLaunch for Flap (240 likes)

| | |
|---|---|
| **Our row** | Hides: "An amount until reveal. The reveal publishes amount and beneficiary". Launch: "No: local mock Portal". How: "Research run; not re-read by us" |
| **Found** | `github.com/simsue-labs/veillaunch`, the `simsue-labs` account and `simsue-labs.github.io/veillaunch/flap.html` all return 404. The entry's own [HackQuest page](https://www.hackquest.io/projects/VeilLaunch-for-Flap) says: "No contract is deployed. This entry is a Foundry simulation against a mock Portal (21 tests)"; "a bidder escrows a uniform deposit against a hash of (chainid, launcher, amount, nonce); no amount is on chain"; the reveal "names claimTo, which need not be the wallet that sent the transaction"; and "claimFor(claimTo) always pays claimTo". It uses no encryption. |
| **Verdict** | CONFIRMED from the HackQuest text. The repository is unreadable. |
| **Proposed cell** | How: "Its HackQuest description, 20 Dec; repository deleted" |

### Blind Launch by SealedFlap (221 likes)

| | |
|---|---|
| **Our row** | Hides: "A bid until reveal. The full bid book is public afterwards". Launch: "No: `withdrawProceeds()` sends BNB to the beneficiary and no token launches" |
| **Found** | [Repository](https://github.com/azkaanugrah30-debug/blind-launch-sealedflap), last pushed 2026-12-16, so unchanged since our read. `SealedFlapAuction.sol` has `require(msg.value == deposit, "uniform deposit required")` and `event Revealed(address indexed bidder, uint256 bid)`, and `withdrawProceeds()` sends `beneficiary.call{value: amount}`. The README says "Portal call wiring is the next milestone below — not claimed as done yet". The repository also holds `FlapPoolLaunchAdapter.sol`, which calls `launchTaxTokenV2` but says of itself "this adapter is NOT yet a recorded Flap \"Launcher\"". It is not among the deployed addresses (factory `0x907D…B8dA`, sample auction `0x98f8…5BF1`). It uses no encryption. |
| **Verdict** | CONFIRMED |
| **Proposed cell** | No change. Optionally add: "an undeployed adapter to the Portal is in the repository" |

### Velumi (141 likes)

| | |
|---|---|
| **Our row** | Hides: "Post-launch trading and dividends, through private notes. Not a launcher". Launch: "None; source not found" |
| **Found** | [HackQuest page](https://www.hackquest.io/projects/Velumi-8pqfvT) says "a privacy layer for on-chain trading, live on BNB Smart Chain and Robinhood Chain mainnets"; "supported Flap and Pons dividend vaults let you keep a private position and claim rewards as private balances"; and "Deposits and withdrawals still show addresses, amounts and timing". `deploymentNetwork` is "mainnet" and `deploymentDetails` is `0x52D0A0225E110745b87a820727fFdE78BA6c81E1`; that address holds code on BSC mainnet but is not Sourcify-verified (I could not reach BscScan). The `openSourceLink` points to the app, not a repository. It is entered in two tracks, "Privacy Pools" and "Flap". It uses ZK proofs and a broadcaster. |
| **Verdict** | CHANGED. Velumi has a mainnet deployment and private dividend claims for Flap dividend vaults. It is still not a launcher, and its source is still not public. |
| **Proposed cell** | Launch: "Not a launcher. A privacy pool deployed on BSC mainnet (`0x52D0…81E1`, unverified) with private claims from Flap dividend vaults; no public source" |

### SignalX Private Launch (122 likes)

| | |
|---|---|
| **Our row** | Hides: "Demand until reveal". Launch: "No: the hosted demo is simulated". How: "Research run; not re-read by us" |
| **Found** | [README](https://github.com/Bombitcrypto/signalx-private-launch): "Buyers commit `keccak256(abi.encode(buyer, amount, secret))` plus a uniform ticket deposit"; "amounts become public at reveal"; the frontend "never signs and never sends a transaction". `PrivateLauncher.sol` declares `event Revealed(address indexed buyer, uint256 amount)` and allows "One commit per address" with `amount <= config.ticketCap`, which is a public per-wallet cap. A factory (`0xe7b6…6308`) and a demo launcher (`0x3a6d…C863`) are deployed on BSC testnet against the real Portal address, through `createLauncherDirect`, which the README calls a "testnet/demo-only path". Its contracts README warns these "may be rejected by the real Portal at launch time". I read the demo launcher on 20 Dec: `launched()=false`, `token()=0x0`, `totalRevealed()=0`. It uses no encryption. |
| **Verdict** | PARTLY. The launcher is deployed on testnet, but no launch has happened. |
| **Proposed cell** | Hides: "The amount until reveal, with one fixed ticket per wallet; the reveal publishes it". Launch: "No: a launcher is deployed on BSC testnet but has never launched (read 20 Dec); the hosted demo is simulated". How: "Own repository read and chain read, 20 Dec" |

### SealedLaunch (120 likes)

| | |
|---|---|
| **Our row** | Hides: "Bid price and quantity until reveal … The full book is public afterwards". Launch: "Partial: launchers created and commit and reveal run through the real Portal; the token launch reverted in simulation and was not broadcast" |
| **Found** | The repository is [ketong112/sealedlaunch-flap](https://github.com/ketong112/sealedlaunch-flap), which is the one HackQuest links. `spotlesssoul/sealedlaunch` is a different project. Last push was 2026-12-17 21:37 UTC, so it is unchanged. The README says "the factory and two demo launchers are live on chain 97 through the real Flap Pool Launch Portal, with live commit and reveal on both" and "The real Portal token launch itself is not proven: finalize on the second launcher was simulated first and reverted inside the Portal launch path, so it was not broadcast". It also allows "One commit per address, capped at 128 bidders" and has `event Revealed(address indexed bidder, uint256 price, uint256 quantity, bool valid)`. It uses no encryption. |
| **Verdict** | CONFIRMED |
| **Proposed cell** | No change |

### Claim beneath the table that needs rewording

| Our text | Found | Proposed |
|---|---|---|
| "We saw none of them in the eight entries' own material, and six of those entries were not re-read by us." | Six rivals have something close. Per-wallet cap: SignalX and SealedLaunch allow one fixed deposit per wallet, in the clear. Claim to another address: VeilLaunch `claimTo`, ShadowFlap `claimToStealth`, CloakFlap's blinded recipient, Poodfun's Wallet B. Private or relayed dividends: Velumi's private dividend claims, Poodfun's ZK fee rewards, and ShadowFlap's relayed stealth dividend claims with a 0–500 bps tip. All eight have now been re-read; ShadowFlap and VeilLaunch only through their HackQuest text. | "None of the eight checks a cap under encryption or keeps shares and dividends encrypted. Some offer a public per-wallet ticket (SignalX, SealedLaunch), claims to another address (VeilLaunch, ShadowFlap, CloakFlap, Poodfun) or private dividend claims through ZK notes (Velumi, Poodfun). All eight re-read 20 Dec; two repositories have since been deleted." |
| "The number beside each name is the count listed next to the entry on 18 Dec, read as votes." | HackQuest stores it as `likes`. | "The number beside each name is the entry's HackQuest like count on 20 Dec." Also change CloakFlap from 500 to 514. |

## New entries since 18 Dec

**Coverage limit.** The hackathon page reports `"projectCount":221`, but the public API returns only 55 projects. Poodfun, ShadowFlap, VeilLaunch, Blind Launch and Velumi are all missing from it, so this list is partial.

| Entry | Track(s) | Created | Likes | Uses FHE or encrypted amounts? | Real Portal launch? | Note |
|---|---|---|---|---|---|---|
| [FogLaunch](https://github.com/FogLaunch/FogLaunch) ([HackQuest](https://www.hackquest.io/projects/FogLaunch)) | None yet (`"isSubmit":false`, `"prizeTrack":[]`) | 2026-12-18 (repository and page) | 0 | **Yes.** "true bid commitment ratio (`0–100%`) and faction choice … are encrypted client-side as Zama `euint64` ciphertexts" on top of "an identical `0.1 tBNB` cover"; "Zama KMS signs public decryption of **only three aggregates**"; it also has `grantAuditorAccess(address)`. | **Very likely.** The README lists launch tx `0x657d8d8d…48ce8` and token `0x6c8039B8…C17777`. On chain, that token is an EIP-1167 clone of `0x7777c57f…`, the same implementation as our run 1 token `0xEf501ca2…347777`. The tx goes to `0xe140afe1…3f57`. My RPC did not return the receipt, so I have not seen the Portal event itself. | The most direct threat. It also has stealth claims (ERC-5564) to fresh addresses. Vault payouts are public: "The chain still exposes the paying contract, recipient address, and amount". UUPS-upgradeable. |
| [SealedTicker](https://github.com/nguyenhuuthang1206-byte/sealedticker) | Flap | 2026-12-20 | 539 | No. "Wallets and amounts are public. Only the token's identity is hidden." | No: "Tested on a local fork only. Not deployed to a public chain" | Hides the name and ticker until launch. High likes for a project one day old. |
| [WraithBNB](https://github.com/brouiht-ui/wraith) | Five tracks including Flap (the README says "Zama track") | 2026-12-19 | 348 | Yes: Zama ERC-7984; the agent allowance "limit is checked on the encrypted numbers" | Not a launcher | Private payments and agent wallets, not a raise. |
| [BlindRaise](https://github.com/Miqbana19/blindraise) | Flap (per README) | 2026-12-17 (repository) | Not visible (no HackQuest page found) | No: "salted SHA-256 commitment"; the public sees a "progress band" | No: "DEMO — testnet model, no real funds, no real launch" | Weak. |

Three Zama-track FHE token-sale entries matter for our Zama-track bid. They are not in the Flap track:

- Quietfill: 446 likes, created 12-16, "no bid is ever opened. Built with the Zama Protocol".
- privacy.MEME: 385 likes, created 12-17, "confidential token launchpad powered by Zama FHE".
- SealedClear: 52 likes, created 12-17, by the same author as SealedLaunch, "Sealed-bid allocation … with Zama FHE".

I did not open their repositories.

## Evidence log (running notes)

- **Repositories from the HackQuest pages:** Poodfun `123456ganz/poodfun`; CloakFlap `syk808/cloakflap-bnb`; ShadowFlap `webinstudio-plugins/shadow-flap-bnb` (404); VeilLaunch `simsue-labs/veillaunch` (404); Blind Launch `azkaanugrah30-debug/blind-launch-sealedflap`; SignalX `Bombitcrypto/signalx-private-launch`; SealedLaunch `ketong112/sealedlaunch-flap`. Velumi has no repository.
- **Likes and created dates on 20 Dec (UTC):**
  - Poodfun: 581 (12-17)
  - CloakFlap: 514 (12-18)
  - ShadowFlap: 295 (12-16)
  - VeilLaunch: 240 (12-17)
  - Blind Launch: 221 (12-16)
  - Velumi: 141 (12-15)
  - SignalX: 122 (12-17)
  - SealedLaunch: 120 (12-17)
- **HackQuest API used:** `POST https://api.hackquest.io/graphql` with `listProjects(where:{hackathonId:{equals:"84351643-c453-409b-a5f6-3fcc035cfaa8"}})`.
- **Web searches (2):** "Flap Pool Launch confidential raise Zama FHE BNB Privacy Hackathon HackQuest" and "HackQuest BNB Privacy Hackathon Flap track project encrypted contributions launcher". They found FogLaunch and BlindRaise. The rest of the results were the [BNB Chain blog](https://www.bnbchain.org/en/blog/introducing-the-bnb-chain-privacy-hackathon-with-65-000-in-base-prizes), the [HackQuest hackathon page](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) and news reposts.

## Unresolved questions

1. Will FogLaunch submit to the Flap track, the Zama track or both? Check its HackQuest page again on 5 Jan. If it submits, the plan needs a FogLaunch row. Our remaining differences would then be: contributions are encrypted amounts rather than a ratio of a public uniform cover; there is a per-wallet cap and hard cap under encryption; and shares and dividends stay encrypted. Its vault pays in public amounts.
2. Did FogLaunch's launch tx emit the Portal's launch event? The token's clone implementation matches ours, but I could not fetch the receipt. A BscScan look at tx `0x657d8d8d…48ce8` would settle it.
3. The HackQuest API lists 55 of 221 projects. A manual scan of the hackathon's project gallery in a browser may show more Flap-track entries.
4. Are ShadowFlap's and VeilLaunch's deleted accounts a withdrawal, or only a GitHub suspension? Their HackQuest pages are still up and submitted. Judges who follow the dead repository links will find nothing.
5. Is Velumi's mainnet contract `0x52D0…81E1` verified on BscScan? Cloudflare blocked my check.

Status: DONE_WITH_CONCERNS
Summary: All eight rows re-checked. Four are confirmed (VeilLaunch only through its own HackQuest text), ShadowFlap's repository is deleted but its HackQuest text agrees with our row, CloakFlap and SignalX need sharper wording, and Velumi changed: it has a mainnet deployment and private dividend claims for Flap dividend vaults. The figures are HackQuest likes rather than votes, and the sentence saying no rival has these features must be narrowed to "under encryption".
Concerns/Blockers: FogLaunch, which is not yet submitted, pairs Zama FHE with a live Flap Portal launch on BSC testnet and would erode our uniqueness claim. The new-entry search is partial because the HackQuest API returns only 55 of 221 projects.
