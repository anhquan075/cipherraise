# Red team, 18 Dec 2026: security adversary review of the CipherRaise plan

Scope: plan.md, architecture.md, phase-01 to phase-09, and the report `researcher-261218-all-tracks-rivals-novelty-and-first-prize-review.md`. Every claim was checked against contracts/src, contracts/test, scripts, apps/web/src, docs and README.md. Read-only apart from this file. `.env` was not read: it exists at the repo root and a privacy hook blocked access.

Totals: 9 findings, 1 Critical, 5 High, 3 Medium.

## Finding 1: The relayer tip discloses the claimant's share, contribution and dividend to the relayer and to anyone who front-runs the relay
- **Severity:** Critical
- **Location:** plan.md "What we build" #4 and #8, plus Success Criteria line 149; architecture.md "What stays visible"; Phase 3 Requirements (`claimToWithSig`); Phase 9 req 2 (relayer row of the trust section)
- **Flaw:** The tip is a fixed percentage of the encrypted share. It is paid to `msg.sender` as an ERC-7984 transfer, and the recipient of that transfer is allowed to decrypt it. So the relayer computes share = tip × 10000 / bps (to within about 10000/bps units). From that it gets contribution = share × revealedTotal / reservedUnits, because both of those are public. The same happens for vault dividends. The signed struct does not include the relayer, so anyone watching the mempool can copy a signed claim, submit it first, and receive the tip. The plan says "anyone can relay a signed claim" (plan.md:77), which makes the relayer an untrusted party.
- **Failure scenario:** Bob signs a 200 bps claim, as in live run 1. A front-runner submits it, decrypts its tip of X units, and learns that Bob's share is about 50·X and his contribution is about 50·X·total/reserved. This breaks the plan's "Every amount, for the whole raise" claim (plan.md:45) and Success Criterion line 149 ("without leaking their allocation or dividend amount").
- **Evidence:** contracts/src/ShareMath.sol:71-73 (`relayerAmount = grossShare * bps / 10000`); contracts/src/ConfidentialCrowdLauncher.sol:522-531 (the struct hash leaves out the relayer, and `_claim(..., msg.sender)`) and :543-546 (the tip transfer to the relayer); contracts/src/vault/CrowdTaxVault.sol:262, 267-269 (the same in the vault); contracts/test/unit/Eip712Claim.t.sol:38-46 (asserts the relayer holds exactly 2.5% of the share); scripts/e2e-testnet.ts:506 (`relayerFeeBps: 200` in the live run); reservedUnits is public (ConfidentialCrowdLauncher.sol:139). apps/web/src/components/TrustAssumptions.tsx:49-52 says only that the relayer can "take the tip". Nothing in the repo discloses this leak.
- **Suggested fix:** Before the 4 Jan freeze, replace the bps tip with a flat, plaintext, public fee, or allow only bps=0. Bind `relayer` in the signed struct. Until then, state the leak on /proof, the Visibility page and the README, and drop the "without leaking" wording.

## Finding 2: The hard-cap check works as an accept/refuse oracle. The research report has it right, the plan has not taken it in, and the plan's own wording claims the opposite
- **Severity:** High
- **Location:** plan.md "What we claim" bullet 1 (line 49), "What we build" #1, Success Criteria line 143; Phase 2 Requirements; Phase 5 review checklist row "Inference"
- **Flaw:** `ok` is true only when the amount fits within `hardCap - totalRaised` (and within the wallet room), and the contributor can decrypt their own updated contribution, so each wallet learns whether it was accepted. Once the remaining room drops below the wallet cap, fresh wallets can bisect it with refused probes that cost only gas. That yields the running total, and two bisections around someone else's transaction yield that person's contribution. The limits themselves are public `uint64`, so "encrypted per-wallet limit and hard cap" is false as worded. Line 143 only says an *observer* cannot tell a refusal apart; the prober is a contributor, and the plan never considers that case.
- **Failure scenario:** Near the cap, an attacker with 10 to 20 fresh wallets learns the total before close, and learns a whale's contribution by bisecting before and after the whale's transaction. A judge reading the source finds this in one click.
- **Evidence:** contracts/src/ConfidentialCrowdLauncher.sol:328-331 (the `ok` formula) and :336 (`FHE.allow(updatedContrib, from)`); :112-114 (`uint64 public minRaise / hardCap / walletCap`); apps/web/src/pages/Visible.tsx:61 ("Encrypted per-wallet cap enforced homomorphically"). A grep for oracle, bisect or probe in docs/, README.md and apps/web/src finds nothing.
- **Suggested fix:** Absorb report items 2 and 3 now. Disclose the oracle in the README, the Visibility page and the threat model. Add a unit test that shows it. Reword to "limits checked under encryption; the limits are public". Add Create-page guidance to keep walletCap well below hardCap. Decide the report's pro-rata redesign (option b) before 4 Jan, not after.

## Finding 3: The committed deployment record names every live contribution in plaintext, and the /proof page publishes those names
- **Severity:** High
- **Location:** Phase 9 req 4 (/proof built from `bsc-testnet.json`) and the Phase 9 Verification `cmp` step; Phase 5 Requirements (`check-no-amount-leak.ts`); plan.md Success Criteria line 141
- **Flaw:** scripts/e2e-testnet.ts names each transaction after its amount. Those keys sit in both committed copies of `bsc-testnet.json`, ship in the web bundle, and appear as /proof evidence. This pairs each tx hash with its plaintext amount and, for the over-cap transaction, its refusal outcome. The planned leak check scans only on-chain inputs, events and storage, so it would pass.
- **Failure scenario:** A judge opens /proof or the repo and reads "run1_aliceContribute1250", "run1_bobContribute750" and "run1_aliceOverCap500", each linked to its transaction. That disproves the hidden-amount demo. Run 1 also has only two wallets, so each amount follows from the revealed total anyway.
- **Evidence:** apps/web/src/data/bsc-testnet.json and contracts/deployments/bsc-testnet.json (keys `run1_aliceContribute1250`, `run1_bobContribute750`, `run1_aliceOverCap500`, `run2_aliceContribute100`, `previousDeployments.v1_1_0.liveSmokeRun.txHashes.contributeValid6 / contributeOverCap8`; tracked in commit d81f4aa); scripts/e2e-testnet.ts:344, 353, 366, 379; apps/web/src/lib/proof-ledger.ts:50; apps/web/src/pages/Sandbox.tsx:22.
- **Suggested fix:** Give the keys neutral names in the script and in both JSON copies, and keep the copies identical. Label run 1's amounts as disclosed test data. Extend the leak check to scan the repo and the built bundle for known amounts. Make the 5-wallet run the headline evidence.

## Finding 4: "The auditor cannot see claimed shares or tax dividends" is false
- **Severity:** High
- **Location:** Phase 8 item 4 ("The page states plainly that the auditor cannot see claimed shares or tax dividends"); Phase 9 req 2 ("what the auditor can and cannot decrypt")
- **Flaw:** The auditor decrypts each contribution. A share is contribution × reservedUnits / revealedTotal, and both of those are public. A dividend is contribution × accRevenuePerUnit / 1e9, which is public and also emitted in an event. The auditor therefore derives every share and every dividend by arithmetic, with no ACL grant needed. The grant is also permanent and can be re-shared or published, as the research report says.
- **Failure scenario:** A creator names themselves auditor, which the trust table allows. They compute every holder's share and dividend stream, while the UI tells contributors the auditor cannot see them.
- **Evidence:** contracts/src/ConfidentialCrowdLauncher.sol:338 (auditor grant), :139 (`uint64 public reservedUnits`); contracts/src/ShareMath.sol:50-51; contracts/src/vault/CrowdTaxVault.sol:42 (`ACC_PRECISION = 1e9`), :61 (`uint256 public accRevenuePerUnit`), :68 (`event RevenueSynced(..., accRevenuePerUnit)`), :276-278 (dividend formula); apps/web/src/components/TrustAssumptions.tsx:27.
- **Suggested fix:** Rewrite the auditor row and the Phase 8 requirement to say the auditor derives every share and dividend from contributions and public values, and that the grant is permanent and can be re-shared.

## Finding 5: The auditor can be appointed by front-running the first contribution, and the UI claims the auditor is "set atomically"
- **Severity:** High
- **Location:** Phase 2 Requirements (P2 `setAuditor` before the first contribution); Phase 8 item 4 ("The Create and Raise pages show the auditor's address before anyone contributes"); Phase 9 req 2
- **Flaw:** `setAuditor` stays open to the creator or Flap's Guardian until `contributorCount > 0`. A contributor checks the auditor when the page renders, but their transaction does not commit to that value. The creator or Guardian can put `setAuditor(self)` in front of the first contribution, and the auditor then receives a permanent grant on it and on every later contribution. The callback ignores its `data` argument, so a contributor cannot pin the auditor they expect.
- **Failure scenario:** The Raise page shows "auditor: none". The first contributor sends 1,000; the creator's `setAuditor(creator)` lands first in the same block. The creator can now decrypt that contribution and every later one.
- **Evidence:** contracts/src/ConfidentialCrowdLauncher.sol:287-291 (`setAuditor`, locked only when `contributorCount > 0`), :300 (`bytes calldata` unused), :260-262 (auditor also settable from config); apps/web/src/pages/Visible.tsx:61 ("optional read-only auditor ACL slot set atomically in RaiseConfig"), which the separate `setAuditor` contradicts.
- **Suggested fix:** Remove `setAuditor` so the auditor is set only from `RaiseConfig` in `initialize`, or have the callback revert unless `data` decodes to the current `auditor`. A revert here leaks no amount. Do this before 4 Jan.

## Finding 6: The schedule puts the only adversarial review after the contracts freeze, so no confidentiality bug can be fixed
- **Severity:** High
- **Location:** Phase 9 Schedule ("contracts frozen on 4 Jan… A redeploy after 4 Jan would invalidate recorded evidence runs, so there is no later window"); Phase 8 Schedule item 6; Phase 5 Implementation steps 2-3 (review 7-8 Jan, "Redeploy the final contracts to BSC testnet" on 8 Jan) and its Risk row "Fix if it is in our code"
- **Flaw:** Phase 5 assumes review findings get fixed and the contracts redeployed on 8 Jan. Phases 8 and 9 say a redeploy after 4 Jan invalidates the evidence, the Sourcify links and the gas table. Findings 1, 2 and 5 all need contract changes. The plan has no slot for them, so in practice they would only be documented.
- **Failure scenario:** On 8 Jan the second-person review finds the relayer leak. A fix means redeploying, re-verifying, re-taking the gas table and re-recording runs, with three days left before the 12 Jan freeze. Otherwise the team ships a known amount leak.
- **Evidence:** phase-09-proof-and-trust.md Schedule; phase-05-testnet-evidence-and-hardening.md Implementation steps 2-3 and Risk Assessment; phase-08-novelty-and-production-hardening.md Schedule ("there is no later window").
- **Suggested fix:** Move the Phase 5 review checklist, from a security point of view, to before 2 Jan. Settle the contract fixes for Findings 1, 2 and 5 at that point. Delete the 8 Jan redeploy, or state plainly that it resets Phase 9.

## Finding 7: The planned evidence cannot detect the leaks that exist
- **Severity:** Medium
- **Location:** Phase 5 Requirements (`check-no-amount-leak.ts`, `check-decrypt-denied.ts`) and Success Criteria; plan.md Success Criteria lines 141 and 147
- **Flaw:** Each leak above goes through a party the ACL authorises (the relayer, the prober decrypting its own value, the auditor) or through off-chain data. A scan for plaintext and a check that a stranger's decrypt is denied will both pass while those leaks stay open: phantom evidence. The unit "Access" tests run on hand-written FHE mocks, not Zama's ACL. No compute-cost (HCU) figure exists in source or docs.
- **Failure scenario:** /proof shows "Leak check: pass" and "Decrypt denied: pass" as proof of confidentiality, and a judge then shows the relayer derivation.
- **Evidence:** contracts/test/mocks/FheMocks.sol; scripts/ has no leak or decrypt-check script yet; there is no evidence/ directory; a grep for "hcu" in contracts/, docs/ and README.md finds only build artifacts under contracts/out.
- **Suggested fix:** Add adversary scripts for the relayer-tip derivation, cap-oracle bisection and auditor derivation, each expected to show the leak or prove the fix. Run decrypt-denied against the live ACL. Label mock-only results "unit, mock" on /proof.

## Finding 8: A Guardian beacon upgrade can decrypt every raise at once; the plan and the trust table understate this
- **Severity:** Medium
- **Location:** Phase 9 req 2 (Guardian capabilities); plan.md Validation Session 2 "Other role findings"
- **Flaw:** The ACL keys grants by the proxy's address. A new implementation installed through the shared beacon runs as every launcher proxy and can `FHE.allow` every stored contribution handle to any address. Vaults have the same exposure. There is no timelock. The trust row says the Guardian "cannot call a launcher or vault function directly, apart from naming an auditor", which reads as limited.
- **Failure scenario:** One `upgradeVaultImplementation` transaction from the Guardian, or from a compromised Guardian key, exposes every contribution in every live raise.
- **Evidence:** contracts/src/ConfidentialCrowdLauncherFactory.sol:129-131 (`upgradeVaultImplementation` → `UpgradeableBeacon.upgradeTo`); apps/web/src/components/TrustAssumptions.tsx:37-40.
- **Suggested fix:** State "the Guardian can, by upgrade, decrypt every amount in every raise". List a timelock, or freezing upgrades once a raise opens, as a mainnet gate item in docs/mainnet-readiness.md.

## Finding 9: Overclaims in the threat-model text about mitigations that do not exist
- **Severity:** Medium
- **Location:** architecture.md "Misuse risks" ("the creator's own allocation is a public parameter"); plan.md "What we claim" CipherRaise row ("Every amount, for the whole raise")
- **Flaw:** The contracts have no creator-allocation parameter: `creatorBuyQuote` is hard-coded to 0 and the vesting spike recommends no-go. A per-wallet cap does nothing against insiders using sybil wallets. The "whole raise" claim is contradicted by Findings 1 to 3 and by the two-wallet subtraction case.
- **Failure scenario:** A judge checks the stated insider-capture mitigation, finds no creator-allocation parameter and no sybil defence, and discounts the rest of the threat model.
- **Evidence:** contracts/src/ConfidentialCrowdLauncher.sol:650 (`p.creatorBuyQuote = 0`); a grep for creatorAlloc or creatorShare in contracts/src finds nothing; apps/web/src/pages/Visible.tsx:61 repeats the mitigation.
- **Suggested fix:** Remove the creator-allocation mitigation, say that caps do not stop sybils, and qualify the row text.

## Claims checked

| Claim | Source of claim | Status |
|---|---|---|
| minRaise, hardCap, walletCap are `uint64 public` (:112-114) | research report | VERIFIED (ConfidentialCrowdLauncher.sol:112-114) |
| Cap oracle: `ok` at :328-331 and self-decrypt grant at :336 | research report | VERIFIED (:328-331, :336). The exploit itself is a reading of the source; no test demonstrates it |
| Auditor gets a persistent grant on each contribution (:338) | research report | VERIFIED (:338) |
| `finalize` is state-gated and checks signatures (:362-382) | research report | VERIFIED (:362-368) |
| Salt locked at :282; `encodeCreator` at :651; `_description` at :615 | research report | VERIFIED |
| TrustAssumptions.tsx:25-28 omits re-share and permanence of the auditor grant | research report | VERIFIED |
| Tests use hand-written mocks (FheMocks.sol); no HCU figures | research report | VERIFIED (contracts/test/mocks/FheMocks.sol; no HCU in source or docs) |
| The live run has two wallets | research report | VERIFIED (scripts/e2e-testnet.ts:344) |
| Cap oracle not in README, Visibility page or audits | research report | VERIFIED (grep finds nothing) |
| Guardian or creator can set the auditor before the first contribution (:288-289) | plan.md, Phase 9 | VERIFIED (:287-291) |
| Only the Guardian can upgrade the beacon (Factory :128-131) | plan.md, Phase 9 | VERIFIED (:129-131) |
| `contributorCount` counts every callback, including rejected ones (:313-318, note :103-104) | Phase 8 | VERIFIED (:102-106, :313-318 region) |
| CrowdTaxVault.sol:290 grants only the contributor | Phase 8 | VERIFIED, but the auditor still derives dividends (Finding 4) |
| `lf-v1` at LauncherFactoryBase.sol:88; `pl-v1` at DirectLaunchVaultFactoryBase.sol:147 | plan.md open question 8 | VERIFIED |
| LP burned to dead at IPortal.sol:24 | Phase 9 | VERIFIED |
| Fork suite files exist | Phase 3 | VERIFIED (contracts/test/fork/*.sol) |
| Fork suite "10/10 PASS" | Phase 3 | UNVERIFIED (not run; the tests live in FlapLaunchForkBase.sol) |
| scripts/check-no-amount-leak.ts, scripts/check-decrypt-denied.ts, evidence/ | Phase 5 | FAILED (not found; still pending as planned) |
| Gas script and test exist | Phase 9 | VERIFIED (contracts/test/gas/GasByWalletCount.t.sol, scripts/gas-table.sh; untracked) |
| "auditor ACL slot set atomically in RaiseConfig" | Visible.tsx:61 | FAILED (a separate `setAuditor` exists at :287-291) |
| "the creator's own allocation is a public parameter" | architecture.md Misuse risks | FAILED (not found; `creatorBuyQuote = 0` at :650) |
| claimTo / EIP-712 claims "without leaking their allocation or dividend amount" | plan.md:149 | FAILED (ShareMath.sol:71-73; Eip712Claim.t.sol:46) |

Status: DONE_WITH_CONCERNS
Summary: There are 9 findings. The worst is a Critical one: the bps relayer tip gives the claimant's share and contribution away to any relayer or front-runner, against the plan's own success criterion. The cap oracle, the amount-named transaction keys on /proof, and a freeze that comes before the security review are also serious.
Concerns/Blockers: Findings 1, 2 and 5 need contract changes, so they have to be decided before the 4 Jan freeze. `.env` was not read: it is at the repo root and a privacy hook blocked access.
