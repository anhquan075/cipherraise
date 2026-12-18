# Prior art for CipherRaise: who has built this before, and pros and cons

Date: 2026-12-18. Inputs: `plans/261216-2127-confidential-flap-launcher/plan.pdf` (55 pages; the copy in `~/Downloads/CiperRaise_plan.pdf` is byte-identical; I read pages 1 to 6, the overview, "What we claim", deliverables, criteria mapping and success criteria), the earlier report `261217-2105-researcher-competitor-comparison.md`, one Exa Agent run (25 projects, $0.53) and four Exa searches.

Evidence labels: **[read]** I read the primary page this session. **[agent]** reported by the Exa Agent with a source link, not re-read by me. Anything from a project's own README is "as stated by the team". Nothing here comes from running anyone's code.

## Bottom line

Nobody I found has built the whole thing: public addresses, encrypted per-wallet limit and hard cap, total-only reveal, a real Flap `launchTaxTokenV2` launch, encrypted claims, and encrypted trading-tax dividends. **The combination is still unclaimed. Every single piece has been built before**, and the closest pieces sit in your own hackathon, on BSC testnet, in the Zama track. The plan's comparison table only lists ShadowFlap, SealedFlap and Velumi, so it understates the FHE competition. That matters most for the Zama track.

## Where the plan's claims stand

| Plan claim | Verdict from this research |
|---|---|
| Nobody else hides amounts in a Flap launch | Holds for the Flap track. All four Flap entries I found use hash commit-reveal or stealth routing [agent + earlier report]. |
| Nobody else keeps amounts hidden after the sale | **Partly weaker.** Covalent, VeilBid and privacy.MEME also keep individual amounts encrypted after settlement [read + agent]. You are not alone in the Zama track. |
| Encrypted per-wallet limit and hard cap | Not found anywhere else. SealPad has a per-user cap but its deposits are public and it opens each contribution at settlement [read]. |
| Encrypted tax dividends (`CrowdTaxVault`) | Not found anywhere. ShadowFlap and VeilFlap route tax to stealth addresses, which hides the recipient, not the amount [agent]. |
| Live Flap launch on testnet | Rare. Most Flap entries use mocks or fork tests only [earlier report]. |

## Closest prior art, FHE family (the Zama track rivals)

| Project | Status | What it does | Overlap with us | Gap versus us |
|---|---|---|---|---|
| **PrivacyPad** (github.com/PrivacyPad/PrivacyPad) [read] | Sepolia prototype | Encrypted cWETH presale, decrypt the total, add Uniswap V3 liquidity, claim cTokens | **Highest.** Same shape: hidden contributions, total reveal, launch to a DEX | Uniswap not Flap; no tax dividends; no encrypted caps in the README; no BSC |
| **privacy.MEME** (HackQuest) [agent] | BSC testnet, Dec 2026 | Encrypted orders, confidential pro-rata fills and refunds; reports 3 test sales, 21 transactions | Same chain, same hackathon, encrypted payouts | Uniform test-credit escrow, no pooled Flap launch, no dividends |
| **VeilBid** (github.com/wallechj/veilbid) [read] | BSC testnet demo | Sealed-bid uniform-price auction with cUSDC escrow; only 4 aggregate values opened | Same hackathon and track, minimal disclosure | Auction price discovery, not a capped raise; no Flap launch; no tax vault |
| **SealedBid Launchpad** (xadro23) [read] | BSC 97, one contract | Encrypted bid and price, aggregate demand revealed | Same hackathon | ERC-7984 payment is listed as future work, so nothing real is escrowed |
| **Covalent** (0xNana) [read] | Mock tests (49) | Encrypted donations, total-only reveal | Clean precedent for your core accounting | Donations, not a token sale |
| **SealPad** (YanYuanFE) [read] | Sepolia | Fixed-price and Dutch sales with a public deposit pool | Per-user cap, soft and hard cap, pro-rata scaling | Deposits are public and each contribution is **opened at settlement** |
| **Zama Public Auction** [read] | Ethereum mainnet, Jan 2026 | $118.5M committed, 11,103 bidders; encrypted quantity, public price | Production proof that ERC-7984 bidding works at scale | Price public; shielding amounts public; one event, not a launcher |

## Closest prior art, other approaches

- **Commit-reveal on Flap** (VeilLaunch, Blind Launch, ShadowFlap, SignalX, VeilFlap): covered in the earlier report. Amounts become public at reveal. ShadowFlap and VeilFlap have the nearest tax-claim precedent, but their tax claims are routed to stealth recipients, not encrypted balances.
- **ZK**: Arcane Launchpad on Aleo mainnet [agent] hides the buyer field but the purchase amount is public. Aztec's own sale [read] used ZKPassport only for eligibility; wallets, bids and sizes were public on the dashboard. ZKGate is docs only.
- **TEE and MPC**: Tender on NEAR [read, README] seals price and size behind NEAR's MPC network, with public deposits and full public opening after close. Daosis, Kitty ICO, FUNDME, SecretAuctions, BlindBid and ShadowBid exist, mostly testnet prototypes or single-winner auctions. Legion's sealed-bid sale [agent] is encrypted to an operator, who publishes the key, so everything becomes public.
- **Fhenix / Inco / Sunscreen / Nillion**: sealed-bid auction demos for a single winner, not pooled raises.
- **Not evidence of private sales** (the agent's negative checks): Mind Network's public subscription, RAILGUN, Fjord, Echo and Sonar.

## Pros and cons for CipherRaise

**Pros (what this research supports)**
1. The full combination is unclaimed. Encrypted per-wallet limit and hard cap, plus encrypted tax dividends, appear nowhere else.
2. Real Flap integration is a differentiator. Most Flap rivals use a mock Portal or fork tests.
3. Total-only disclosure is the strongest privacy story: Covalent matches it, but SealPad, Legion and the commit-reveal family all expose amounts at the end.
4. Zama's auction proved the primitive at scale, which lowers the "is FHE real" objection.
5. Honest framing ("hides amounts, not addresses") matches how independent profiles describe Zama. That honesty is itself a credibility edge against rivals that over-claim.

**Cons and risks**
1. **The Zama track is crowded.** At least four same-hackathon FHE entries (VeilBid, privacy.MEME, SealedBid Launchpad, plus PrivacyPad as the closest design) overlap you. The plan's table doesn't list them. Re-check on 5 Jan as the plan already intends.
2. **Total-only reveal is weaker than it sounds with few contributors.** The plan already says so. With a small set, observers can back out the last amount from the total, and refunds or public claims can leak. privacy.MEME's own caveat is the same ("sparse outcomes can leak by inference") [agent].
3. **Shield and unshield amounts are public.** Zama's docs say shielding records the amount publicly [read]. Similar sums going in and out at similar times link wallets. Your design inherits this unless the deposit path avoids it.
4. **Trust sits with Zama's key committee**, not with the contracts. An independent profile [read] notes 13 key-share operators in secure hardware, coprocessors with no validity proofs per a 2025 audit note, a 6 Jan 2026 pause of about 84 minutes, and wrapper owners who can appoint observers. A Circle freeze in May 2026 locked a whole cUSDC pool [read, one secondary source]. Judges may probe this.
5. **Simplicity beats you on trust-minimisation.** Commit-reveal needs no extra network (the Even comparison makes this point against Zama) [read]. Your edge is persistence of privacy, not trust.
6. **Scope risk.** Phases 3 and 5 depend on spikes that were still unverified when the plan was written, and the deadline is 15 Jan.
7. **Zama is on BSC testnet only**, so "mainnet-ready" claims are off the table, which the plan already avoids.

## What to do with this

- Add PrivacyPad, VeilBid, privacy.MEME, SealedBid Launchpad, Covalent and SealPad to the plan's comparison table, ahead of Velumi, which is not a launcher.
- Lead the pitch on the three things nobody has: encrypted per-wallet limit and hard cap, a live Flap launch, and encrypted tax dividends. Do not lead on "amounts stay hidden after the sale", because three rivals can say that too.
- Check how privacy.MEME and VeilBid handle the shield step and the few-contributor case, then state your own answer on the "What stays public" page.
- Before publishing any comparison, open the VeilBid, privacy.MEME and PrivacyPad pages yourself. I read VeilBid, SealedBid and PrivacyPad READMEs; privacy.MEME and the TEE/ZK rows rest on the agent's links.

## Unresolved questions

- Does PrivacyPad's deployed contract hide the payout amounts, or only the contributions? Its README does not say.
- Is privacy.MEME's "21 successful transactions" checkable on BscScan, and do its test credits matter to judges?
- Do the Flap and Zama tracks allow one build to win both, or only one prize?
- Which of these rivals will still be live on 5 Jan?
