# Red team, 18 Dec 2026, second pass: security adversary

Scope: plan.md (including "Red Team Review, Session — 2026-12-18" and the five owner decisions), architecture.md, phase-01 to phase-09, the first-pass report `red-team-261218-security-adversary.md`, and the source it cites. Read-only apart from this file. No `.env` was read. No build, test or network call was made.

The 15 recorded findings are not repeated here. Seven new findings: 0 Critical, 3 High, 4 Medium.

## Finding 1: Phase 5 still plans to publish every test wallet's amount, which reverses the remedy for recorded Finding 5
- **Severity:** High
- **Location:** Phase 5, "Architecture" (evidence layout), "Requirements" (the five-wallet run on video, the three adversary demonstrations) and "Success Criteria" (the leak check passes on the repository)
- **Flaw:** The evidence layout commits `amounts.private.json` ("Git-ignored during the run, committed after it: the leak check needs them"). That file maps each wallet label to its plain amount, and `transactions.md` maps the same labels to hashes, so the repository pairs every contribution with its transaction. This is the leak recorded Finding 5 is meant to remove from the deployment record. The failure-mode report raised it (`red-team-261218-failure-mode-analyst.md:47-49`), but the edit did not change Phase 5. Three more channels publish the headline run's amounts. The run is "recorded on video" through the hosted app, so the contribute form and the "My share" decrypt appear on screen. Demonstration (a) prints the claimant's derived share and contribution. Demonstration (c) prints a wallet's share and dividend. Both outputs are saved in the run folder. The plan also contradicts itself: the leak check "scans the repository … and fails if any known contribution or share amount appears", so it either fails on its own input file or needs an exclusion that hides the leak.
- **Failure scenario:** A judge opens `evidence/testnet-run-1/` and finds the five amounts, the hash for each, and a script output that unmasks one claimant. The headline "five wallets, amounts hidden" run then discloses every amount itself, and README.md:22 ("No per-wallet amount was published") is false again.
- **Evidence:** phase-05:41-42 (`amounts.private.json … committed after it`); phase-05:23 (the repository scan); phase-05:20 ("recorded on video"); phase-05:25 (demonstrations a and c, "output saved in the run folder"); .gitignore:8 (`*.private.json`, so committing it takes a force-add); README.md:22.
- **Suggested fix:** Never commit the amounts. Keep them in the secret store next to the wallet keys, and publish a salted hash of the file so the leak check can be re-run by anyone who is given it. Run demonstrations (a) to (c) on a separate throwaway raise, not on run 1. Do not show typed amounts or decrypted values in the video, or label those frames as disclosed test data.

## Finding 2: Unwrapping a dividend or a refund reveals the contribution, and the plan's "fresh recipient" flow makes even a partial unwrap exact
- **Severity:** High
- **Location:** architecture.md, "What stays visible" (the unwrap bullet); Phase 4, Requirements ("to a fresh recipient address"); plan.md, Overview ("converting their whole share … in one step; the app warns before that")
- **Flaw:** The disclosure covers only a cTOKEN unwrap, and only the whole share. Two other unwraps are not disclosed, and the warning misses the exact case:
  - **Dividend.** `entitled = contrib × accRevenuePerUnit / 1e9`, and `accRevenuePerUnit` is public and emitted. An unwrap of one dividend claim therefore gives the contribution to within rounding. Two claims give it exactly, because the public change in `acc` between them is known.
  - **Refund.** A failed raise refunds `contributions[msg.sender]` as cQUOTE. A wallet that wrapped exactly what it contributed and then unwraps the refund publishes its contribution.
  - **Fresh recipient.** The plan promotes claiming to a fresh zero-BNB address. That address's whole cTOKEN or cQUOTE balance is the payout, so any unwrap of it is exact, "partial" or not. The `Claimed` and `TaxClaimed` events also link that address to the contributor publicly.
- **Failure scenario:** A contributor follows the app and claims dividends with `claimTo(fresh)`. Later the fresh wallet unwraps 37 cUSD to sell. An observer reads the `TaxClaimed(contributor, fresh)` event and `accRevenuePerUnit` at the claim block, then computes contribution = 37e6 × 1e9 / acc. The app's only warning concerns unwrapping the whole cTOKEN share in one transaction.
- **Evidence:** contracts/src/vault/CrowdTaxVault.sol:276-278 (the dividend formula), :61 and :68 (public `accRevenuePerUnit` in `RevenueSynced`), :272 (`TaxClaimed(contributor, recipient)`); ConfidentialCrowdLauncher.sol:553 (`Claimed(contributor, recipient)`), :581-594 (the refund amount equals the contribution); architecture.md:151 and :154; apps/web/src/components/ClaimPanel.tsx:242-243 (warns only about "your whole … share … in one transaction"); phase-04:25.
- **Suggested fix:** Add both unwraps to "What stays visible", the trust table and `docs/limits.md`. State that a fresh recipient is linked by the event and that its unwraps are exact. Put the same warning in VaultPanel and the refund screen. Advise users to mix a payout into an existing balance before they unwrap.

## Finding 3: Decision 1's "flat public fee" option, if deducted from the encrypted share, either lets the relayer drain other holders' shares or gives it a one-bit oracle
- **Severity:** High
- **Location:** plan.md, Red Team Review, "Decisions left for the owner", row 1
- **Flaw:** The option reads "Remove the percentage tip or make it a flat public fee, and bind the relayer's address". If the fee is paid in cTOKEN or cQUOTE out of the claimant's encrypted payout, the natural edit to `splitRelayerTip` is `recipient = FHE.sub(gross, fee)`. FHE subtraction wraps around. When gross < fee:
  - the recipient transfer fails silently, because ERC-7984 moves 0 when the balance is short;
  - the relayer's fixed fee is still paid from the launcher's or vault's pooled balance, which is other holders' money.

  A guarded version, `select(gross ≥ fee, fee, 0)`, gives the relayer, who can decrypt what it received, the bit "share ≥ fee". The row also does not name the vault: CrowdTaxVault has the same tip code and is deployed from a separate factory and beacon, which the launcher factory pins as `allowedVaultFactory`. So "one redeploy" means both factories.
- **Failure scenario:** The owner picks "flat fee" on 28 Dec, and the change is written as a one-line `FHE.sub`. A relayer submits signed claims from dust or zero-contribution wallets (architecture.md:164 says these exist and look like any other). Each claim pays the fee out of the pooled share balance. On the vault, every relayed claim made before revenue grows does the same.
- **Evidence:** contracts/src/ShareMath.sol:73 (`FHE.sub(grossShare, relayerAmount)`, safe today only because the tip is ≤ gross); ConfidentialCrowdLauncher.sol:548-551; CrowdTaxVault.sol:262-270; ConfidentialCrowdLauncherFactory.sol:18 and :104-106 (`allowedVaultFactory`, immutable).
- **Suggested fix:** Reword option 1 to "tip = 0 only (remove the field) and bind `msg.sender` in the signed struct". If a fee is kept, it must be plaintext and paid outside the encrypted share, for example by the relayer collecting it off chain, and the change must cover both the launcher and the vault factories.

## Finding 4: Decision 3's contract option does not hide a failed raise's total unless the wallet limit is constrained
- **Severity:** Medium
- **Location:** plan.md, Red Team Review, "Decisions left for the owner", row 3; architecture.md:158 and :160
- **Flaw:** The option reveals only "minimum met?" at close. But the hard-cap oracle (decision 5, default disclosed) gives the running total to any prober once `total > hardCap − walletCap`. A failed raise has `total < minRaise`, so the oracle reaches the failed region whenever `hardCap − walletCap < minRaise`. The contract allows this, including `walletCap == hardCap` (`:230`). Option 3 then hides nothing from a prober. A second problem holds even today: `close()` marks the total publicly decryptable before anyone knows the outcome. A raise that reaches `abortStalledClose` therefore still has a decryptable total once Zama recovers. Neither the disclosure nor the option mentions this.
- **Failure scenario:** The owner pays for option 3, which needs a second public decryption plus keeper and app changes. The creator then sets walletCap = hardCap, and a bot's probing reads a failed raise's total before the deadline, so the work buys nothing.
- **Evidence:** ConfidentialCrowdLauncher.sol:230 (only `walletCap > hardCap` is rejected), :328-331 (the oracle), :353 (`makePubliclyDecryptable` at close), :568-574 (`abortStalledClose` cannot undo it).
- **Suggested fix:** If option 3 is chosen, also require `walletCap ≤ hardCap − minRaise` in `initialize`. In the disclosure, state that a stalled-then-aborted raise's total becomes public too.

## Finding 5: Decision 4's contract option re-creates the leak `contributorCount` was designed to avoid, and sybil dust defeats it
- **Severity:** Medium
- **Location:** plan.md, Red Team Review, decision 4; Phase 8, Requirements item 6
- **Flaw:**
  - **It re-creates the leak.** The option reveals an encrypted count of non-zero contributions at `finalize`. `contributorCount` is public and counts every wallet that sent a callback, on purpose, "to avoid leaking encrypted cap outcomes". The difference between the two is the number of wallets that were refused or sent zero. With one refused wallet in a small raise, that wallet learns it was the refusal and everyone learns the cap was hit.
  - **It does not stop the attack it targets.** The threat is a party that controls every wallet but one (architecture.md:155). That party simply gives each sybil wallet 1 unit, which counts as non-zero. The minimum-contributors floor is met, and the last honest wallet is still unmasked by subtraction.
- **Failure scenario:** The team spends the 1,671 B of headroom and a redeploy, and the result widens one leak and leaves the stated threat open.
- **Evidence:** ConfidentialCrowdLauncher.sol:103-104 (the design note), :313-318 (counting); phase-08:36; architecture.md:155 and :164.
- **Suggested fix:** Record in decision 4 that the option does not defend against sybils and leaks the refusal count. Recommend no-go, which is the default already, on these grounds, not only on cost.

## Finding 6: The hosted app keeps each user's Zama decryption keypair and permit in IndexedDB, and no trust document mentions it
- **Severity:** Medium
- **Location:** Phase 9, Requirements (trust section); Phase 4 (hosted app); architecture.md, "What stays visible"
- **Flaw:** `buildSdk` passes `storage: indexedDBStorage`, so the SDK keeps the user-decryption keypair and the signed decryption permit on the device across sessions. Anything that runs in the app's origin can call `decryptValues` without asking the wallet again while the permit is valid. That includes a cross-site scripting bug, a compromised dependency in the hosted bundle, or another person using the same browser profile, for example a shared judge machine in the "30-second Judge Sandbox" flow. The plan's trust table lists Zama key holders, the auditor, the Guardian and the relayer, but not the hosted origin or its dependency chain. I could not read the SDK's default permit lifetime: the local hook blocks `dist/` reads, so it is UNVERIFIED.
- **Failure scenario:** A malicious update to a transitive npm dependency of the web app ships in the 12 Jan build. It silently decrypts the connected wallet's contribution, share and dividends with the cached permit, then sends them out.
- **Evidence:** apps/web/src/lib/zama.ts:29 (`storage: indexedDBStorage`), :75 and :106 (`decryptValues` with no per-call wallet prompt once a permit exists); a grep for "indexeddb", "permit" and "keypair" in the plan, docs/, README.md and TrustAssumptions.tsx finds nothing.
- **Suggested fix:** Add a trust row for the hosted app and its dependencies. Use session or memory storage for the hosted build, or the shortest permit lifetime, and add a "forget decryption key" control. Pin dependencies and serve the app with a strict Content-Security-Policy.

## Finding 7: Under the default "no contract change", the on-chain description text overclaims, and the freeze makes it permanent
- **Severity:** Medium
- **Location:** plan.md, "Contract-change decision" (the default is to disclose and keep the deployment); Phase 9 disclosure tasks
- **Flaw:** Every disclosure remedy targets the README, the app and docs. The frozen contracts also carry user-facing text, which Flap's own UI renders: `description()` and `launcherDataSchema()`. That text says "Individual contribution amounts stay encrypted … only the total is revealed" and calls the cap "evaluated homomorphically". The relayer-tip, auditor-derivation and hard-cap-oracle limits contradict this for anyone who creates a raise or contributes through Flap's interface, and those users never see the README. After 4 Jan the text cannot change.
- **Failure scenario:** A judge or user reads the launcher on Flap's site, contributes with walletCap = hardCap, and is probed. The project's own on-chain text promised otherwise.
- **Evidence:** ConfidentialCrowdLauncher.sol:26-29 (`CIPHER_SUMMARY_EN`), :62-64 (NatSpec), :615-626 (`_description`); ConfidentialCrowdLauncherFactory.sol:142-143.
- **Suggested fix:** If any redeploy is taken on 28 Dec, soften these strings in it ("amounts encrypted; see limits at <url>"). If not, list them as a known overclaim in `docs/limits.md` and on /proof.

## Areas with nothing new
- Decision 2: both options close the front-running window as described. Removing `setAuditor` does so (`:287-291`). So does the callback reverting on a mismatched `data`, and the revert leaks nothing. Neither option affects a creator who names itself at `initialize`, and the plan already discloses that.
- Decision 5: pro rata closes the hard-cap oracle. The per-wallet check reveals only the wallet's own data.
- Quote adapters and vault factory: both are allowlisted, the vault factory as an immutable address (Factory :104-109). No malicious-vault path to `getContributionForTaxVault` was found.
- Keeper: the recorded keeper finding and the planned repair (simulate, then read the receipt status) also prevent the tight resend loop. No new key exposure: the key is read from a file, and the image holds none (keeper.Dockerfile, docs/keeper.md:44-46).
- EIP-712: the domain differs between launcher and vault, the nonce is incremented before the signature check and rolled back on revert, and no cross-contract replay was found.

## Claims checked

| Claim (plan location) | Result |
|---|---|
| Tip = `grossShare × bps / 10000`, ShareMath.sol:71-73 | VERIFIED (ShareMath.sol:71-73) |
| Tip transfer to relayer, Launcher :548-551, Vault :262-270 | VERIFIED |
| Signed claim does not name relayer, :522-524 | VERIFIED (:522-525) |
| Keeper `launch` gas 6,000,000, keeper.ts:275 | VERIFIED (keeper.ts:275) |
| `send()` ignores receipt status, keeper.ts:155-159 | VERIFIED |
| Web launch gas 10,000,000, post-deadline-steps.ts:221 | VERIFIED |
| keeper-decision.ts:51 vs post-deadline-steps.ts:90 differ | VERIFIED (:51 omits the `underlyingBal` condition present at :90) |
| docs/keeper.md:14 and docs/gas-table.md:62 overstate the keeper | VERIFIED |
| Limits are `uint64 public`, :112-114 | VERIFIED |
| Oracle `ok` and self-grant, :328-336 | VERIFIED |
| `walletCap == hardCap` allowed, :230 | VERIFIED |
| `creatorBuyQuote = 0`, :650 | VERIFIED |
| Failed raise reveals total, `close()` :347-355 | VERIFIED |
| `setAuditor` window, :287-291 | VERIFIED |
| Guardian beacon upgrade, Factory :129-131 | VERIFIED |
| `accRevenuePerUnit` public, CrowdTaxVault.sol:61; only contributor allowed, :290 | VERIFIED |
| FHE mocked in fork suite, FlapLaunchForkBase.sol:22 | VERIFIED |
| Tamper/replay checks, FlapLaunchForkBase.sol:278-297 | VERIFIED |
| e2e throwaway key and keyless recipients, e2e-testnet.ts:186-193 | VERIFIED (:190-193) |
| README.md:22 "No per-wallet amount was published" | VERIFIED as the current text; it would be falsified by Phase 5 as planned (Finding 1) |
| Phase 5: `amounts.private.json` is git-ignored during the run | VERIFIED (.gitignore:8), but the plan commits it afterwards |
| Phase 4: app defaults the tip to 0 | FAILED as current state (ClaimPanel.tsx:24 and VaultPanel.tsx:27 default to "200"). The plan lists it as an open task (phase-04:88), so this is not a plan error |
| Zama SDK permit lifetime | UNVERIFIED (SDK dist read blocked by local hook) |

Status: DONE
Summary: Seven new findings. The most serious: Phase 5 still commits the per-wallet amounts and records them on video, which undoes recorded Finding 5. Dividend, refund and fresh-recipient unwraps are not disclosed. The flat-fee wording in decision 1 invites an underflow that drains the pooled balance.
