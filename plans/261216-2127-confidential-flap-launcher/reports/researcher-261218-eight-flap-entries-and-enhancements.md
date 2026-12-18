# Eight rival Flap entries: analysis and enhancements for CipherRaise

Date: 2026-12-18. Extends [the 17 Dec report on ShadowFlap, SealedFlap and Velumi](./researcher-261217-competitors-shadowflap-sealedflap-velumi.md) to all eight entries you pasted.

## Verdict

Every rival hides something only until a reveal step, or hides a destination after a public deposit. CipherRaise is the only one that keeps each amount encrypted for the whole life of the raise, needs no reveal step from contributors, and has launched a real token through the live Flap Portal on BSC testnet (two recorded runs). The rivals most likely to win votes or judges' attention are Poodfun and CloakFlap, and both are weaker on the part judges can check: neither shows a real Portal launch of a crowd raise. The biggest risks to us are not cryptographic. They are cost per contribution, setup friction for FHE, and rivals' polish on things we have not built: price discovery, anti-dump vesting and fresh-address claims.

## How much to trust this

- Source: one Exa Agent run (about 10 searches, $0.28) that read each project's HackQuest page, GitHub contracts, README and demo. Every project was found. Findings carry source URLs in the run output.
- I re-read two repositories myself, Poodfun and SealedLaunch, and their READMEs match what Exa reported.
- The other six I did not re-read. Treat their details as reported, not verified.
- Nothing on the rivals' side was run, signed or called on chain. Claims such as "live", "verified" or "audited" are the projects' own unless stated.
- The number beside each name in your paste (Poodfun 581, CloakFlap 500, ShadowFlap 295, VeilLaunch 240, Blind Launch 221, Velumi 141, SignalX 122, SealedLaunch 120) I read as vote counts. Say so if that is wrong.

## At a glance

| Entry | Primitive | What stays hidden | Real Flap launch shown? | Biggest strength | Main weakness |
|---|---|---|---|---|---|
| Poodfun (581) | Groth16 ZK notes, Poseidon Merkle pool | Link between buyer and claim wallet | Reported on a test portal harness, not an official launch | Circuit source, 30 contracts reported Sourcify-verified, honest threat model | Not a crowd raise: public V2 launch first, privacy is for buyers after. Deposit and exit amounts public; setup is a testnet beacon |
| CloakFlap (500) | Salted commitments, blinded claim leaves | Ticket preimage and recipient until reveal | No: mock Portal | Closest to our shape (raise + tax vault, pl-v1 + lf-v1) | Fixed ticket, 64 commit cap, reveal and claim public, mock Portal only |
| ShadowFlap (295) | Domain-bound hash, relayed reveal, EIP-712 stealth payout | Payout address and gas link before disclosure | Fork tests only | Fresh-address delivery plus recurring tax claims | Funding value public; unlinkability unproven; no live contracts found |
| VeilLaunch (240) | Hash of amount and nonce, uniform deposit | Amount before reveal | No: local mock | Clean split of escrow, proportional settlement and reserve callback | Reveal exposes everything; claim beneficiary not bound; no live deployment |
| Blind Launch (221) | Hash + uniform escrow, fixed-slot auction | Bid before reveal | No: proceeds are withdrawn, no token launch | Small auditable surface, pull refunds | Not a Flap launcher in practice; no token delivery |
| Velumi (141) | Browser ZK notes, broadcaster | Funding-wallet to trade link | Dividends only, no launcher | Private repeated trading and dividends, mainnet claimed | Source not public; it is not capital formation |
| SignalX (122) | Wallet-bound hash, uniform ticket | Demand until reveal | No: hosted demo is simulated | Simple pro-rata rule, honest labels | No lasting privacy; demo proves nothing about Flap |
| SealedLaunch (120) | Wallet-bound hash, uniform escrow | Price and quantity until reveal | Partial: factory and commit/reveal through the real Portal; token launch reverted in simulation | Only real price discovery, tie handling, frank threat model | 128-bidder cap, one bidder in the live test, launch unproven |

## Per-entry analysis

### Poodfun: strongest technically, different product

- What it is: a launchpad. Token supply goes to public V2 liquidity (800M, LP burned), with 150M trader rewards and 50M creator vesting, then buyers can shield purchases with a Groth16 proof and claim to a fresh wallet. It is not a sealed crowd raise.
- Strengths: real circuit and verifier source, domain-separated nullifiers, relayer with a fee cap, an honest threat-model section, a stated testnet-only trusted setup and a vesting rule tied to pool depth.
- Weaknesses (from its own README): the shielding deposit is public, anonymity depends on how many comparable notes exist, the proving keys come from a local beacon, and the Flap integration runs on a test portal harness.
- Why it matters to us: it will be the entry people call "real ZK". Our answer is that it solves a different problem (who bought after launch) and leaves the raise itself fully public.
- Worth learning from: the threat model layout, the Sourcify exact-match claim for every contract, and the anti-dump vesting idea.

### CloakFlap: nearest rival on structure

- What it is: fixed-ticket raise, commit then reveal then claim, plus a tax vault with blinded claims and a relayer.
- Strengths: it implements the Flap vault schema and launcher JSON, has a timeout escape and states its privacy boundary clearly.
- Weaknesses: tickets are uniform, so it hides intent only by making everyone put in the same amount; reveal and claim are public; the launch runs against a mock Portal.
- Why it matters to us: 500 votes and the same product shape. Judges comparing the two will ask what is real. Our recorded launches are the answer, so they must be easy to find and check.

### ShadowFlap

- Reports fresh-address payouts with sponsored delivery and a tax vault, and fork tests against real protocol contracts.
- The funding transaction and its value are public, so the fresh address is a convenience, not unlinkability. No live contracts were found.
- Learn: fresh-address claiming is a clear, explainable feature. We already have `claimTo` and a gasless relayed claim but do not present it as a guided step.

### VeilLaunch, SignalX, Blind Launch: three commit-reveal variants

- All three hide amounts only until reveal, then publish the full book. VeilLaunch and SignalX ration the reserve pro rata. Blind Launch ranks fixed slots and never actually launches a token.
- None shows a live Portal launch. SignalX's hosted demo says it is simulated, which is honest.
- Shared failure: strategic non-reveal, public participation, no Sybil defence. Slashing prices it but does not stop it.

### SealedLaunch

- The only entry with genuine price discovery: descending-price fills, ties shared pro rata, one clearing price. Its README is the most candid threat model in the set.
- It created launchers through the real Portal, committed and revealed live and completed one cancel-and-refund cycle. The real token launch was not broadcast because the simulation reverted inside the Portal path.
- Learn: how it separates "proven on chain" from "proven only on a mock" in its README. Also a 128-bidder cap exists because finalize loops over bids; ours does not loop.

### Velumi

- Private repeated trading and private dividends, reported as live on BSC mainnet and unaudited. Source was not found.
- Not a launcher. Its relevance is the user experience of private claims after launch, which overlaps our encrypted dividends.

## Where CipherRaise is ahead (checked against our own code and records)

1. Amounts stay encrypted through the whole raise and after it. Only the total is revealed. Contributors never have to come back and reveal, so there is no non-reveal griefing and no slash to tune.
2. No bidder cap from a finalize loop; claims are constant cost per wallet.
3. Real Portal launch: two recorded runs on BSC testnet through the live Portal (`0x00004210...0000`), launched token, two wallets, 2,000 cUSD revealed.
4. Encrypted share (`cTOKEN`) and encrypted tax dividends through the vault, claimable to another address with a relayed signature.
5. An encrypted per-wallet limit and hard cap, which no hash-based entry can enforce without revealing.

## Where we are exposed, stated plainly

1. Addresses are public. So are theirs, except Poodfun and Velumi after shielding. We say so on the Visibility page. Keep saying it.
2. FHE is testnet-only on BNB Chain. Zama mainnet on BNB is announced for 2027. Every rival except Velumi is also testnet, but we cannot claim a mainnet path.
3. Trust assumptions in the Zama stack (key management, gateway, relayer) are heavier to explain than "hash and escrow". Rivals list their trust assumptions; we should list ours as concretely.
4. Cost and friction: FHE operations cost more gas than a hash commit, and the user needs the Zama SDK flow. We have not published a per-contribution gas figure or a many-wallet test.
5. Features rivals have and we do not: price discovery (SealedLaunch), anti-dump vesting and LP burn (Poodfun), more quote assets such as USDT and USD1 (Poodfun), a guided fresh-address claim (ShadowFlap, Poodfun).
6. We have not confirmed that our contracts are source-verified on an explorer. Poodfun advertises 30 of 30.

## Enhancements, ranked

### Must (cheap, and decide how judges read the comparison)

1. **A proof ledger page.** One page that lists what is proven on chain and what is only simulated: the launch transactions, the Portal address, the token, the tests. Each line links to an explorer or a file. Reason: this is what separates us from five entries that run on mocks. Phase 8 already owns evidence; this is the front door to it.
2. **Contracts source-verified, with links.** Verify every deployed contract on BscScan or Sourcify and link each from the proof ledger. Reason: Poodfun makes this a headline.
3. **A trust-assumptions section** on the Visibility page or in the threat model: what Zama's key and gateway services can and cannot do, what the keeper and relayer can and cannot do, what the Flap Guardian can do. Reason: rivals state theirs; ours is the least familiar.
4. **Publish gas numbers.** Per-contribution gas, and cost with 10, 50 and 100 wallets, for contribute, finalize and claim. Reason: it answers the obvious objection to FHE and exposes any cliff before judges do.

### Should (already in Phase 8; the research raises their priority)

5. **Privacy-floor meter** on the Raise page: what an outside observer can learn right now (how many wallets tried, which amounts appear at wrap, when wrapping a whole share gives it away). No rival shows a live leakage indicator, and this is the honest-privacy feature that is easiest to demonstrate.
6. **Hosted keeper with failover.** Close, finalize, launch, abort and revenue sync for every launcher, not one address. Reason: liveness and recovery were the weakest point across every entry reviewed.
7. **Guided claim to a fresh address.** A step in the claim flow: choose a new address, sign, relay. Present it with the honest limit: funding and exits can still correlate. Reason: ShadowFlap and Poodfun lead with this and we already have the contract support.

### Could (new scope; decide after the 5 Jan checkpoint)

8. **Optional creator vesting or LP lock** exposed as a creator choice, if Flap's distribution options allow it. Check first what `launchTaxTokenV2` and the vault schema already support; do not copy Poodfun's depth-linked rule without understanding it.
9. **More quote assets** such as USDT or USD1 confidential wrappers, if Zama wrappers exist on testnet.
10. **A sealed-bid mode with price discovery** using encrypted comparisons. It is the one real gap against SealedLaunch and would be a large piece of work. The plan lists an auction as not building; keep it that way unless time remains.
11. **A short side-by-side in the submission video or README**, limited to facts we checked: what each entry hides, when, and whether a real Portal launch is shown. Link sources. Do not rank rivals by claims we have not verified.

### Do not do

- Do not claim wallet anonymity or "unlinkable" anything. Poodfun and Velumi claim it with a proof system; we do not.
- Do not call a rival's launch fake. Say what its own repository says: mock Portal, simulated demo, fork tests.

## Unresolved questions

- Are the numbers beside each name in your paste vote counts, and is there a deadline for voting that changes how much the comparison matters?
- Are our contracts already source-verified anywhere?
- Do Flap's distribution options include vesting or an LP burn we can offer to creators without touching `contracts/src/flap/`?
- Are Zama confidential wrappers for USDT or USD1 available on BSC testnet?
- Should the comparison appear in the product at all, or only in the submission materials?
