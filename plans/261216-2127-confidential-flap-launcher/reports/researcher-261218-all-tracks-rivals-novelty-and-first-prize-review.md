# CipherRaise against every rival: novelty, first-prize odds and what to change

Researched 18 Dec 2026 with Exa search and fetch, inline, no subagents. The owner was away, so no questions were asked; defaults are recorded in section 10.

**How to read the evidence labels.** "Read" means I fetched the page, README or source myself in this run. "Reported" means a HackQuest project page or a search summary said it and I did not open the code. "My reading" means I derived it from our own source and no test demonstrates it yet.

## Contents

1. Outcome
2. What the judges reward (rules and past winners)
3. Rivals, Flap track
4. Rivals, Zama track
5. Rivals, Four.meme and the other tracks
6. Novelty: what is ours and what is prior art
7. Our contract against published FHEVM failure patterns
8. Papers and data worth using
9. Enhancements, ranked
10. Defaults taken and decisions left to the owner
11. Next steps
12. Sources
13. Unresolved questions

## 1. Outcome

**Flap track ($5,000): a real first-place candidate, not a lock.** Among the nine Flap privacy entries found, CipherRaise is the only one that both launched a real token through the live Portal and hid amounts for the whole raise. Every other Flap entry uses commit-reveal, stealth addresses or a ZK pool, and most stop at a mock Portal or a factory with no launched token. Three things can still lose it: Flap's taste, which in November went to playful, consumer-facing mechanisms rather than to the most tested entry; the two-wallet live run, which is thin and leaks by subtraction; and the fact that Zama's mainnet on BNB Chain is a 2027 item, so Flap cannot take this entry to mainnet soon.

**Zama track (10,000 cUSDT, up to five winners): a top-five place is plausible, first place is not the base case today.** Zama's own post says "a sealed bid is worth nothing once it's visible" and lists "sealed-bid allocations for token sales and launchpads" as a direction. VeilBid and Quietfill build exactly that, with price discovery and stronger multi-bidder evidence. "Encrypted contributions with a public total" is also prior art among Zama's own past winners (Covalent, SealPad). Our Zama case has to rest on what those lack: a launch on a third-party protocol, encrypted dividends from trading tax, encrypted share claims that can be relayed, and the proof and honesty apparatus.

**Four.meme ($5,000): do not start Phase 7.** The field has at least eight entries, several with native OpenFour modules already live, and it would take time away from the two tracks where we have an edge.

**The most useful finding is against ourselves.** The hard cap is an oracle. A contribution is accepted only if it fits under the hard cap, and the contributor can decrypt their own result. Once the raise is within one wallet cap of full, anyone can bisect the remaining room with refused contributions that cost only gas, and so learn the running total and the size of a contribution made between two probes. This is not in the README, the Visibility page or the audits. Details are in section 7.

**Corrections after the red team, later on 18 Dec.** Four reviewers then read the plan and the source ([security](./red-team-261218-security-adversary.md), [failure modes](./red-team-261218-failure-mode-analyst.md), [assumptions](./red-team-261218-assumption-destroyer.md), [scope](./red-team-261218-scope-and-complexity.md)) and found things this report missed or got wrong. I checked each in source. They change the picture more than the cap oracle does:

- A relayed claim with a non-zero tip tells the relayer the claimant's share, and from it the contribution. The tip is a fixed fraction of the share (`ShareMath.sol:71-73`) and the relayer can decrypt what it is paid. Our recorded run used a 200 bps tip. This report praised relayed claims without seeing this.
- The keeper cannot launch and never aborts as built (`scripts/keeper.ts:275` sends 6,000,000 gas where the live launch used 7,867,633, and `:155-159` does not read the receipt status). This report listed the keeper as a strength.
- Our own deployment record names the test amounts in four transaction keys, and the README says no per-wallet amount was published. This report repeated the README's claim.
- A failed raise still reveals its total; in recorded run 2 that total is one wallet's amount.
- The auditor can calculate shares and dividends, not only read contributions, and the creator can name itself auditor.
- Nothing checks the minimum raise against Flap's floor, though the plan said so.
- "9/9 Flap pre-audit checks" has no list behind it; the suite is five fork tests per chain with FHE mocked.

Effect on the verdicts: unchanged for Flap, slightly worse for Zama until the disclosures are written, because Zama scores confidentiality design and three of these are confidentiality leaks to authorised parties. All seven are now tasks or owner decisions in `plan.md` (Red Team Review, Session — 2026-12-18). Sections 7, 9, 10 and 11 below are corrected in place and marked.

**The three highest-value moves, none needing a contract change:**

1. Record a live raise with at least five wallets (already planned for 9 Jan), and state the two-wallet limit of the current run on the proof page until then.
2. Disclose the cap oracle and correct "encrypted per-wallet limit and hard cap" to "limits checked under encryption". The limits themselves are public values.
3. Ship a judge guide per track that maps each criterion to a file, a transaction or a test, and answers Zama's question "would the application break if the data were public?" in one paragraph.

## 2. What the judges reward

### Rules read on 18 Dec

- **Zama, Season 6 [read: zama.org post of 15 Dec and the HackQuest page].** Required: an app on the Zama Protocol deployed on BSC testnet, contract and frontend code, a working hosted demo, clear documentation, a 3-minute video pitch, an X thread or article. Judged on use case ("Does confidentiality unlock something that wasn't possible before? Would the application break if the data were public?"), confidentiality design, end-to-end functionality, UX, and mainnet readiness ("clean, well-tested, and documented"). Prizes 3,500 / 2,500 / 2,000 / 1,000 / 1,000 cUSDT; Zama may adjust.
- **Zama bonus pool [read].** A further 10,000 cUSDT is split among people who submitted in an earlier Zama season and now win any track of this hackathon with a project that integrates Zama, matched by GitHub username. Two consequences: experienced Zama builders have a reason to enter the Flap track with FHE, and Zama expects Zama-based projects in other tracks. It does not say one project may enter two tracks.
- **Video rule.** Season 5 required a "real-person pitch only. AI-generated video or voice will not be considered" [read]. The Season 6 post does not repeat it [read]. Treat it as in force: a human voice and face cost nothing.
- **Flap, this hackathon [read earlier, criteria still provisional].** Pool Launch integration, privacy design, originality and utility, a working prototype end to end.
- **Flap, BNB Hack Bangkok, 25 to 27 Nov [read: HackQuest page].** Hard requirements: launch through a Launcher Factory ("a standalone Vault does not qualify"), a complete token launch on BSC testnet, your own launch UI. First prize included a free Flap audit and help launching on mainnet.
- **Four.meme [read earlier, provisional].** Privacy and threat model 30%, ecosystem fit 25%, innovation 20%, execution 15%, UX 10%.

### Who actually won

| Event | Winners | What it tells us |
|---|---|---|
| Flap track, Bangkok, 23 entries [read: Flap's X thread of 28 Nov] | 1st MORE (tokenised-stock leverage, tax funds an insurance vault); 2nd Tug Of War Launch; 3rd hodl island. Honourable mentions: Kabal Kult, PredictLaunch, Open Studio Protocol, Uniform Launch (one-price batch auction), Tap Fun Live, Covenant | Flap rewards a new launch mechanism a user can feel, with tax revenue doing something. Covenant reported 398 tests and a review by Flap's audit bot and got a mention only. Test count does not win this track. An auction with price discovery got a mention only |
| hodl island's README [read] | Has a section "Against the Flap track's three criteria" with a table of where each UI lives | A third-place entry used a criterion-to-evidence map. So did Disclosure Gate in the Zama track |
| Zama Season 2, 234 entries [read] | Builder track included Covalent ("every contribution amount stays encrypted onchain, while the campaign total remains verifiable"); special bounty included SealPad (confidential token sales) | Our base mechanism has already won here once. It will not read as new on its own |
| Zama Season 3 [read] | Confidential Safe Wallet first; bounty "judged primarily on UX and frontend quality" | Frontend quality is a stated tie-breaker |
| Zama Season 4 [read] | SaveTogether, CachePot, confipool. Brief asked for "a working product rather than a proof of concept"; SaveTogether was praised for removing the claim step | Fewer steps and fewer disclosures per user action are rewarded |
| Zama Season 5 [read] | Criteria asked "Would the game break if the state were public?" | The same test is in Season 6. Repeat winners exist, so the field is experienced |

## 3. Rivals, Flap track

Vote counts are HackQuest community votes on 18 Dec. Whether votes affect judging is not stated anywhere I read.

| Entry | Votes | Approach | Pros | Cons | Evidence |
|---|---|---|---|---|---|
| Poodfun | 581 | Groth16 shielded pool around a launch | Most votes; claims 30 of 30 contracts as Sourcify exact match; own test portal; relayer | Amounts inside the pool are hidden by unlinking, not by encryption; launch runs on its own portal, not shown through Flap's live Portal | Reported |
| CloakFlap | 500 | Private participation with a mock Portal | Votes; polished pitch | Mock Portal, disclosed by the author | Reported |
| ShadowFlap | 295 | Commit-reveal with a stealth claim vault | Fork tests on chains 56 and 97; Flap pre-audit checklist | `msg.value` is public at commit, so amounts are visible; reveal links commit to claim | Read (source, earlier session) |
| VeilLaunch for Flap | 240 | Launcher with hidden participation | 21 Foundry tests | Mock Portal, "no deployment" | Reported |
| Blind Launch by SealedFlap | 221 | Commit-reveal blind launch | 30-second no-wallet demo | Reveal publishes every amount at the end | Read (earlier session) |
| Velumi | 141 | Launch plus dividend vault | Tax-dividend story | Amounts public | Read (earlier session) |
| SignalX Private Launch | 122 | Factory and demo launcher on testnet | 9 of 9 Hardhat tests | No launched token shown | Reported |
| SealedLaunch | 120 | Real Portal launchers | Uses the live Portal | `launchTaxTokenV2` reverted in simulation; no token | Reported |
| VeilFlap (new since the eight-rival table) | not recorded | Stealth ticket commitments of 0.1, 0.5 and 1.0 BNB plus a stealth reward vault for tax revenue | Fixed denominations hide amounts by making them equal; 6 Foundry tests with fuzz | No live Portal launch shown; amount choice limited to three sizes | Read (README) |
| **CipherRaise** | not recorded | FHE amounts, real Portal launch, encrypted share token, encrypted tax dividends | Only entry with a launched token ending 7777 through the live Portal and amounts kept as ciphertext on chain from contribution to claim; `claimTo` any address; proof page; trust table; Sourcify match on 11 addresses | Corrected: a relayed claim with a tip tells the relayer the share, our own record named the test amounts, and the keeper's launch path does not work as built. Live run has two wallets; depends on Zama's testnet service; mainnet waits for Zama in 2027; UI is serious where Flap's past winners were playful; BscScan not verified; the repository has one commit and about fifty uncommitted changes, so most of the work is not yet visible to a judge | Read (our repo) |

**Where we stand.** On Flap's Bangkok hard requirements (Launcher Factory, a complete testnet launch, own UI, a working vault), we pass all four and most privacy rivals fail the second. Our launcher also follows the build guide's rules that I could check in source: salt locked from the launcher (`ConfidentialCrowdLauncher.sol:282`), creator shown through `encodeCreator` (`:651`), a `_description()` (`:615`), `launcherDataSchema()` on the factory, Guardian-only upgrade, and `vaultUISchema()` on the vault.

**What could beat us.** A rival that reaches a real Portal launch before 15 Jan with a more approachable product, or a prior-season Zama builder entering Flap with FHE to collect the bonus pool. Neither exists yet in what I read.

## 4. Rivals, Zama track

| Entry | Approach | Pros | Cons | Evidence |
|---|---|---|---|---|
| VeilBid | Sealed-bid launchpad plus allowlisted OTC dark pool; encrypted price tick and lots; uniform-price clearing computed on ciphertext | Matches Zama's idea list directly; one transaction per bid; every bid touches every tick so gas is uniform; only four aggregates decrypted; branchless claim; zero-balance defence; live lifecycle reported with 7 bidders | 4 commits (ours has one, so this is no edge for us yet); sells its own ERC-7984 token, no third-party launch; no stated small-crowd guard | Read (README) |
| Quietfill | Sealed-bid sale with clearing price on ciphertext | Minimum of 3 bidders or the sale is cancelled and nothing is decrypted; 3-day decryption-outage cancel; 15 tests including 12 random sales against a plain model; HCU budget published against the 20M and 5M limits; fork check against the real stack; app rounds wrap deposits up to blur them; honest limits section | One live sale with three bids; no launch integration | Read (README) |
| privacy.MEME | Uniform 45-credit deposit, encrypted orders, pro-rata fill | No reveal round; equal deposits remove the wrap leak | 3 test sales, 2 wallets; admits small-group inference | Reported |
| SealedBid Launchpad | Encrypted amount and price, aggregate demand revealed | Simple | Proven with one bid; claim is a record, no token escrow | Read (README) |
| SealedClear, VeilClear, SealedBid FHE | Vickrey auctions | 13 to 16 tests; phantom-bid defence in VeilClear | SealedClear does not escrow bids; small demos | Read / reported |
| Disclosure Gate | Gate that refuses aggregate releases which would reconstruct an individual | Ships a criterion-to-evidence file and a novelty review; attacks the exact leak we only warn about | A component, not an end-user finance app | Read (README) |
| Payroll cluster (SealedPay, PayVeil, SealedPayroll, VeilBooks, others) | Confidential payroll | SealedPayroll reports 24 tests, two adversarial rounds and a minimum audit cohort of 3; VeilBooks meters HCU | Eight similar entries split attention; a payroll app won Season 1's bounty already | Reported |
| OblivionPool, Duga, Darkstop, CloakVault, others | Dark pool, prediction market, stop-loss, agent treasury | Variety; OblivionPool claims exact-match verification | Several not deployed | Reported |
| **CipherRaise** | Confidential crowd-raise, real launch, encrypted dividends | A full product on someone else's protocol; cash flow stays encrypted after the sale; claims to any address; auditor view; proof page; three audit rounds, Slither and Echidna | Corrected: relayed claims with a tip leak the share to the relayer; the auditor can derive shares and dividends; the keeper is not yet working end to end. No price discovery; base mechanism is prior art; weaker answer to "would it break if public"; two-wallet run; tests use hand-written mocks, not Zama's harness; no HCU figures | Read (our repo) |

**The honest gap.** A fixed-price raise still works with public amounts; Flap's own example launcher is one. A sealed bid does not. Zama's judges ask that exact question, so VeilBid and Quietfill start ahead on "use case". We can narrow the gap by arguing what does break: with public amounts the refused-contribution signal, the cap table at launch and every holder's dividend are all readable, and the cap table is the main input for snipers and copy traders (section 8 has the numbers). We cannot close it without price discovery, which the plan rules out.

## 5. Rivals, Four.meme and the other tracks

**Four.meme.** VeilFour (native OpenFour modules, 12 Foundry tests with forks), ShadowCurve OpenFour (official trade module, live testnet batch clear), MemeVeil (commit, reveal, settle with a verifiable shuffle, 16 tests, live), SealLaunch (one full live round), BlindCurve (commitments with Schnorr OR proofs, 85 tests, offline), plus three simulators. All reported from HackQuest pages. Pros of entering: our raise logic would port. Cons: at least eight entries for two prizes, native-module entries already live, and the rubric weighs ecosystem fit at 25%, where an adapter scores below a native module.

**Other tracks, for completeness.** Privacy Pools: SenyapPay, BowPayroll BNB, SaltoPay, GajiSenyap, VeilPool, Foldfare. NEAR Intents: StealthRoute BNB, Confidential Agent Allowance, VeilPay Agent. Shielded Labs: NoirFuel BNB, ZecTopUpBNB. Nym: CloakAgent. AnomaPay: Hushfold, Edgeveil, Private Gifting, Sealed Invoice (an FHE entry filed under AnomaPay). None competes with us for a prize, and none of these tracks fits our product without a rebuild.

**A pattern worth knowing.** Four builders account for about fifteen entries across tracks (ShadowFlap, VeilFour, BowPayroll and NoirFuel share one author; VeilFlap, VeilClear, VeilPool and VeilLaunch another; SealedLaunch, SealedClear, SealLaunch and Edgeveil a third; CloakFlap and ShadowCurve a fourth). Their entries are wide and thin on live proof. Depth on one entry is the counter.

## 6. Novelty: what is ours and what is prior art

| Claim | Status | Basis |
|---|---|---|
| Contributions stay encrypted and only the total is revealed with a proof | **Prior art.** Covalent does this with the same shape: `confidentialTransferAndCall`, a receiver callback, `FHE.add`, a proof-checked reveal, 49 tests | Read (Covalent README) |
| Encrypted contributions with a hard cap, a soft-cap refund path and vesting | **Prior art.** SealPad's fixed-price sale scales every participant pro rata on oversubscription and recovers on a missed soft cap, 43 tests | Read (SealPad README) |
| The raise ends in a real token launch on a third-party launch protocol, with pool liquidity equal to the proven total | **Ours.** No Zama entry, past or present, that I read launches through an external protocol | Read |
| Tax revenue from trading paid to contributors as encrypted dividends | **Ours** among entries read. Velumi, ShadowFlap and VeilFlap pay tax rewards in the clear or to stealth addresses | Read / reported |
| Encrypted share token, claim to any address, claim relayed with an EIP-712 signature | **Ours in combination.** Each piece exists elsewhere | Read |
| A proof page that separates testnet-proven from fork-only from unproven, and a who-can-do-what table | **Ours in this field.** Quietfill's limits section and Disclosure Gate's evaluation file are the nearest | Read |
| "Encrypted per-wallet limit and hard cap" | **Overstated as worded.** `minRaise`, `hardCap` and `walletCap` are `uint64 public` (`ConfidentialCrowdLauncher.sol:112-114`). What is hidden is the outcome of the check | Read (our source) |

One sentence for both write-ups: other projects hide what you put in; this one keeps the amount hidden through a real launch on Flap and through every dividend afterwards, and shows the proof for each step.

## 7. Our contract against published FHEVM failure patterns

Patterns come from OpenZeppelin's FHEVM security guide (Dec 2025), its CMTAT and Confidential Contracts audits (2026), ePrint 2026/2771, and the rivals' own findings.

| Pattern | Our status | Basis |
|---|---|---|
| **Accept-or-refuse oracle on a shared limit** | **Open and undisclosed.** `ok` is the AND of the wallet check and `amount <= hardCap - totalRaised` (`:328-331`), and the contributor may decrypt their own updated contribution (`:336`). From a fresh wallet, an amount up to the wallet cap is accepted exactly when it fits the remaining room. A refused probe is refunded in the same transaction, so it costs gas only. When the remaining room is below the wallet cap, the room can be bisected, which gives the running total; two bisections around someone else's transaction give that contribution. When the remaining room is above the wallet cap, probes are accepted and commit real funds, so the leak is limited to the last wallet-cap of room | My reading; no test demonstrates it |
| Sum revealed over a small set | **Open, disclosed.** `close()` makes the total public with no minimum count (`:347-355`). The live run has two wallets (1,250 and 750 of a 2,000 total), so each learns the other's amount. Quietfill and SealedPayroll enforce a minimum of 3 | Read |
| Arithmetic wrap-around | Closed: checks use `cap - current`, never an unchecked add (`:328-331`) | Read; `CapTest` |
| Phantom contribution | Closed: credit happens only in the token's callback and any other caller reverts (`:306`) | Read |
| Disclosure through a helper view | Closed: `getContributionForTaxVault` is vault-only with transient access (`:559-565`) | Read |
| Stateless decryption callback replay | Closed: `finalize` is state-gated and checks signatures (`:362-382`) | Read |
| Permission to decrypt is permission to share, and grants cannot be revoked (ePrint 2026/2771) | **Open, not stated.** The auditor gets a persistent grant on every contribution (`:338`). The trust table says the auditor can decrypt; it does not say the auditor can re-share or publish, or that the grant is permanent | Read (`TrustAssumptions.tsx:25-28`) |
| Public wrap and unwrap amounts | Open, disclosed (README, Visibility page). Quietfill's app rounds deposits up to blur this | Read |
| Decryption service outage | Partly covered: `abortStalledClose` after 7 days for `Closing`; no exit from `Unwrapping` (disclosed) | Read |
| Compute budget | **Not measured, low risk.** No HCU figure anywhere in the repo. Zama's limits are 20,000,000 HCU per transaction and 5,000,000 of depth, and a block-level limit can also revert a transaction [read: docs.zama.org]. Our tests run on hand-written mocks (`contracts/test/mocks/FheMocks.sol`), so they cannot report HCU; Zama's `@fhevm/forge` can (`lastHCU()`). Corrected twice. The contracts have no loops and the types that have run live succeeded, so this is a figure to publish for mainnet readiness. But not every type has run live: the vault's relayed claim with a tip, `abortLaunch`, a refund after an abort and a share converted back have not, and `abortStalledClose` is fork-tested only. Phase 5 runs the first four | Read |
| **Amount paid to a third party as a fixed fraction of a secret** (added after the red team) | **Open, undisclosed.** The relayer's tip is `grossShare × bps / 10000` (`ShareMath.sol:71-73`), sent by confidential transfer to the relayer (`ConfidentialCrowdLauncher.sol:548-551`; the vault does the same, `CrowdTaxVault.sol:262-270`). The relayer decrypts its tip and divides. The signed claim (`:522-524`) does not name the relayer, so a front-runner can take both the tip and the knowledge | Read (our source), after the security reviewer |
| **Reveal on the failure path** (added) | **Open, undisclosed.** `close()` makes the total public whether or not the minimum was met (`:347-355`). Recorded run 2 had one contributor | Read |
| **Derivation by an authorised reader** (added) | **Open, misstated.** The auditor holds each contribution and the share is contribution × `reservedUnits` / `revealedTotal`, all public; dividends follow from the public `accRevenuePerUnit`. `setAuditor` stays open to the creator and the Guardian until the first contribution (`:287-291`) | Read |
| **Leak through our own records** (added) | **Open.** Four transaction keys in both copies of `bsc-testnet.json` state the test amounts; `/proof` cites them | Read |

## 8. Papers and data worth using

- **Sniping on BSC (Cernera et al., "The Blockchain Warfare", ACM TOIT, Aug 2025) [read earlier].** 35.1% of BSC liquidity pools were sniped in block 0 or 1; snipers bought on average 25% of purchased tokens; in 21.8% of BSC pools snipers were the majority of investment; only 37.5% of BSC snipes were profitable. Use: the opening problem statement in both write-ups. A pre-launch raise at one price with a hidden cap table removes the block-0 race for raise participants.
- **Bundles and insiders (Bitquery, Oct 2026; pumpdata.fun) [read earlier].** On pump.fun, 38% of 8.2 million coins had a non-developer buy in block 0, and the 5.5% most-bundled launches produced 53% of graduations. Use: why a visible cap table is an attack surface.
- **Aggregate disclosure (NIST SP 800-226; ABS and UK GSS disclosure control; Dinur and Nissim 2003; OpenZeppelin's CMTAT audit finding on sequential supply disclosures) [read earlier].** Statistical offices refuse to publish a sum over fewer than 3 to 5 contributors, and refuse when one contributor dominates. Use: the basis for the privacy-floor meter's threshold and for the minimum-contributor option.
- **Query auditing (Kenthapadi, Mishra, Nissim 2005) [read earlier].** A refusal is itself an answer. This is the theory behind the cap oracle in section 7.
- **Batch privacy (SoK: Programmable Privacy, ePrint 2024/982) [read earlier].** "This provides no protection if the batch contains a single swap, and limited protection when there are few other swaps." Use: quote it next to our small-set limit; it shows the limit is general, not ours alone.
- **Sealed-bid auctions on chain (FACT, Cryptobazaar, ZeroAuction and others) [read earlier].** Commit-reveal needs two transactions and a deposit and reveals at the end; threshold FHE avoids the reveal. Use: the comparator page already makes this point; cite one paper there.
- **FHE in contracts (SoK ePrint 2025/527; ePrint 2026/2771) [read earlier].** Metadata (who, when) stays public; decryption rights can be passed on. Use: trust table wording.

## 9. Enhancements, ranked

Contracts freeze on 4 Jan; evidence runs start 6 Jan; submission is 15 Jan.

Corrected after the scope review. Worth doing as listed: items 2, 3, 5, 7, 9 and 10. Item 1's proof-page line already exists (`proof-ledger.ts` has an open row for a raise with more than two wallets), so only the run remains. Item 4 was already Phase 6's job and is now written into it. Item 6 is reduced to a count on paper. Items 8 and 13 are gold plating before this deadline. Items 12 and 14 and closing Phase 7 are the owner's decisions. Items 15 to 19 are new, from the red team.

| # | Change | Why | Cost | Contract change |
|---|---|---|---|---|
| 1 | Live raise with five or more wallets, and a line on `/proof` that the current run has two | Closes the biggest evidence gap against VeilBid (7 bidders); two wallets is a demonstrated leak | Already in Phase 5 for 9 Jan; the proof-page line is minutes | No |
| 2 | Disclose the cap oracle in README, Visibility page and threat model; add a test that shows it | A judge who finds it first will read every other claim with suspicion. Found and stated, it becomes evidence of rigour | Half a day | No |
| 3 | Reword "encrypted per-wallet limit and hard cap" everywhere to "limits checked under encryption; the limits are public" | The source contradicts the current wording in one click | One hour | No |
| 4 | Judge guide per track: criterion, evidence link, known limit. Include the "would it break if public" paragraph | Two rivals and a November Flap winner did this | Half a day, in Phase 6 | No |
| 5 | Trust table: the auditor can re-share or publish what it can decrypt, and the grant is permanent | Completes the confidentiality-design answer Zama asks for | One hour | No |
| 6 | HCU per transaction for contribute, finalize, claim and vault claim, against the 20M and 5M limits | Quietfill and VeilBooks publish this; "mainnet readiness" asks for it. Needs a test on Zama's `@fhevm/forge` stack or a paper count from the cost table, labelled as such | One day | No |
| 7 | Show Flap's own pages rendering our factory and vault: the default creation form at `/create/launcher?chain=bnb-testnet&factory=<ours>` and the launcher listing from our `description()` | Proves integration depth in Flap's own UI; no rival shows it | Two hours, screenshots in the Flap write-up | No |
| 8 | App rounds wrap amounts up to a round figure and keeps the change wrapped | Blurs the public wrap step; Quietfill does it | Half a day, UI only | No |
| 9 | Real person on camera and voice in the video | Rule in Season 5, silent in Season 6 | None | No |
| 10 | Ask Flap, in the Telegram group, whether they will run their audit bot on the factory or enable it on their testnet preview | Covenant and Cypher Run got this in November | One message | No |
| 11 | BscScan verification and Sourcify exact match | Poodfun and OblivionPool claim exact match | Needs an explorer API key from the owner | No |
| 12 | Minimum contributors enforced on chain before the total is decrypted | Removes the two-wallet leak by rule, as Quietfill and SealedPayroll do | Phase 8 item 6: redeploy, re-record, 1,671 B of headroom; default no-go stands | **Yes** |
| 13 | Replace all-or-nothing acceptance with accept-all then pro-rata scale-down at close | Removes the cap oracle and first-come advantage; SealPad's fixed-price model | A redesign of contribution, claim and refund math before 4 Jan | **Yes** |
| 14 | Sealed-bid price discovery | The one feature that would put us level with VeilBid and Quietfill on Zama's "use case" | Weeks; ruled out in the plan | **Yes** |
| 15 | Repair the keeper: simulate, read the receipt status, give `launch` enough gas, test that a revert reaches the abort branch, then drive one live raise | Two documents say the keeper launches and aborts; it does neither | One to two days, before 4 Jan | No |
| 16 | Relayed-claim tip: default 0 in the app with a warning, and disclose | A leak in a feature we advertise | Two hours for the app and text. The contract fix (no percentage tip, relayer bound in the signature) is an owner decision | App: no. Fix: **yes** |
| 17 | Rename the amount-named transaction keys in both copies of the deployment record and correct the README sentence | Our own files contradict "no per-wallet amount published" | Half a day; ten consumers of the record | No |
| 18 | Create page: refuse a minimum raise below Flap's floor plus 30% | The plan said this existed; it does not | Half a day | No |
| 19 | Run tooling for five wallets, refund and abort, writing to the deployment record | The current script cannot do the planned evidence runs | Two days, before 4 Jan | No |

## 10. Defaults taken and decisions left to the owner

Defaults I took because no contract or user decision changes: items 1 to 11 are recommended and go into the plan as tasks in the phases that own them. Phase 7 (Four.meme) is recommended closed now rather than on 5 Jan.

Decisions that reverse or reopen something the owner already decided. I changed none of them.

| Earlier decision | New evidence | Options |
|---|---|---|
| Minimum contributors on chain: default no-go, decide 5 Jan | Two rivals ship a minimum of 3; our only live run has two wallets; statistical practice refuses sums under 3 | (a) Keep no-go, rely on the meter and the five-wallet run. (b) Go on 5 Jan if the prototype fits. My recommendation is (a): the redeploy risk outweighs a rule that sybil wallets can satisfy anyway |
| Hard cap enforced per contribution under encryption | The cap oracle (section 7) | (a) Disclose and keep. (b) Redesign to pro-rata at close before 4 Jan. My recommendation is (a), plus guidance in the Create page to set the wallet cap well below the hard cap, which shrinks the leaky window |
| No auction with price discovery | It is the main gap on the Zama track | (a) Keep. (b) Build. My recommendation is (a): there is no time, and the Flap track does not reward it |
| Phase 7 kept as optional, decide 5 Jan | Eight Four.meme entries, several native and live | (a) Close now. (b) Keep the checkpoint. My recommendation is (a) |
| Relayer tip of 0 to 500 bps (added after the red team) | The tip tells the relayer the share | (a) Keep, default to zero in the app, disclose. (b) Remove the percentage tip or make it a flat public fee, and name the relayer in the signed claim. My recommendation is (b) if any redeploy happens, otherwise (a) |
| Auditor settable until the first contribution (added) | Front-running window; creator may be the auditor; the auditor derives shares | (a) Disclose. (b) Fix the auditor at `initialize`. My recommendation is (b) if any redeploy happens, otherwise (a) |
| Total revealed at every close (added) | A failed raise reveals its total | (a) Disclose. (b) Reveal only whether the minimum was met. My recommendation is (a) |

The date for these moved: the contracts freeze on 4 Jan, so a 5 Jan decision on a contract change is too late. `plan.md` proposes 27-28 Dec, after the contract review closes on 26 Dec.

Corrected by the second red-team pass (18 Dec, [security](./red-team-261218-pass2-security-adversary.md), [failure modes](./red-team-261218-pass2-failure-mode-analyst.md), [assumptions](./red-team-261218-pass2-assumption-destroyer.md), [scope](./red-team-261218-pass2-scope-and-complexity.md)): in the relayer-tip row, "a flat public fee" is not a sound option, because subtracting it from an encrypted share can underflow or reveals whether the share exceeds the fee; the option is to remove the tip and bind the submitting address, in the launcher and the vault both. In the failed-raise row, option (b) is incomplete without a rule keeping the wallet limit at most the hard cap less the minimum. The minimum-contributors option brings back the refusal-count leak. Item 7 in section 9 (Flap's own pages) is untested and may fail without our exact salt fee. The corrected table is in `plan.md` under "Session — 2026-12-18 (second pass)".

## 11. Next steps

1. Apply the wording fix and the two disclosures (items 2, 3, 5) this week; they are text and one test.
2. Corrected: the two-wallet line is already on `/proof`. Build the run tooling before 4 Jan and record the five-wallet run on 7 to 9 Jan.
3. Write the two judge guides during Phase 6 from the proof page, with the sniping figures as the opening.
4. Corrected: count HCU on paper from Zama's cost table and publish it as a count. It is not a freeze risk.
4a. Repair the keeper and prove it on one live raise before 4 Jan. Corrected: do not rename the amount-named keys; state in the README that the two 18 Dec runs used public demonstration amounts. Default the relayer tip to zero in the app. Make the web app fail visibly on a reverted transaction.
5. Post the two questions in the BNB Hack Telegram: may one project enter two tracks, and will Flap review a testnet factory.
6. On return, the owner answers the four decisions in section 10 and supplies an explorer API key if BscScan verification is wanted.

## 12. Sources

Read in this run:

- Zama, "Zama Developer Program Mainnet Season 6: Build Confidential Finance on BNB Chain", 15 Dec 2026: https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain
- Zama, Season 5 post (video rule and criteria), 9 Nov 2026: https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming
- HackQuest, BNB Privacy Hackathon: https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon
- BNB Chain blog, hackathon announcement, 15 Dec 2026: https://www.bnbchain.org/en/blog/introducing-the-bnb-chain-privacy-hackathon-with-65-000-in-base-prizes
- HackQuest, BNB Bangkok (Flap track requirements): https://www.hackquest.io/hackathons/BNB-Bangkok
- Flap, winners thread, 28 Nov 2026 (read through a mirror): https://x.com/flapdotsh/status/2126537806667460869
- Flap docs, "Build on the Pool Launch Protocol": https://docs.flap.sh/en/flap/v2/developers/pool-launch/build-on-pool-launch
- Zama docs, HCU limits, costs per operation, and measuring HCU in Foundry: https://docs.zama.org/protocol/solidity-guides/fhe-computation-costs/hcu , https://docs.zama.org/protocol/solidity-guides/fhe-computation-costs/costs , https://docs.zama.org/protocol/solidity-guides/foundry/guides/testing/measure-hcu
- Repositories: https://github.com/0xNana/covalent , https://github.com/YanYuanFE/sealpad , https://github.com/wallechj/veilbid , https://github.com/thanhhuy1999/quietfill , https://github.com/xadro23/sealedbid-launchpad , https://github.com/newgodev/veilflap , https://github.com/hampaci/bnb-disclosure-gate , https://github.com/zacdoteth/hodlisland-flap
- Our source: `contracts/src/ConfidentialCrowdLauncher.sol`, `apps/web/src/components/TrustAssumptions.tsx`, `apps/web/src/data/bsc-testnet.json`, `contracts/test/mocks/FheMocks.sol`

Read earlier in this session and cited by title; links were not re-fetched for this report:

- Zama Season 2, 3 and 4 winner posts on zama.org.
- OpenZeppelin, "A Developer's Guide to FHEVM Security" (18 Dec 2025); CMTAT Confidential audit (July 2026); Confidential Contracts v0.5 diff audit (June 2026).
- ePrint 2026/2771, 2025/527, 2024/982, 2024/189 (https://eprint.iacr.org/ followed by the number).
- Cernera et al., "The Blockchain Warfare", ACM Transactions on Internet Technology, Aug 2025.
- Bitquery pump.fun report, 10 Oct 2026; Ding et al., SSRN 5953738; arXiv 2610.39458 and 2609.10246.
- NIST SP 800-226; Dinur and Nissim 2003; Kenthapadi, Mishra and Nissim 2005.
- Earlier reports in this repo: `plans/reports/261218-0007-researcher-prior-art-and-pros-cons.md` and `./researcher-261218-eight-flap-entries-and-enhancements.md`.

## 13. Unresolved questions

1. May one project enter both the Flap and the Zama track? Asked on 17 Dec, no answer recorded.
2. Do HackQuest votes count in judging for any track?
3. Did the owner's GitHub account submit in an earlier Zama season? If so, a Flap win also earns a share of the bonus pool.
4. Does Season 6 enforce Season 5's real-person video rule? The post is silent.
5. Does the cap oracle behave on testnet as it reads in source? It needs one test with a fresh wallet near the cap.
6. What are the HCU figures for our four heaviest transactions, and does the block-level limit ever bite on BSC testnet?
7. Six of the eight original Flap rivals, and most Zama payroll entries, are still "reported" only. Any row used in the video or a write-up needs its repository read first.
8. Is Flap's final criteria list for this hackathon published yet? It was provisional on 18 Dec.
