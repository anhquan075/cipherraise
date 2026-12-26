# Enhancement plan: one price, shared viewing, Flap page

> **For agentic workers:** use superpowers:executing-plans to carry out this plan task by task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Show that contributors pay the price the pool opens at, let a contributor share their own amount for a limited time, and give our raises their own page inside Flap.

**Architecture:** No contract changes and no redeployment. The price work reads public chain data. Sharing uses the delegation built into Zama's access-control contract. The Flap page is a three-file package in the format Flap publishes.

**Tech stack:** React, wagmi, viem, `@zama-fhe/sdk` 3.9.2, Playwright, `node --test`, Flap's `flap-vault-component-template` 0.1.56.

**Written:** 26 December 2026. **Finish by:** 13 January 2027. The hackathon closes on 15 January 2027, 23:59 UTC.

## Rules for every task

- Write the failing test first and watch it fail for the right reason.
- Never print, log, commit or show a contribution amount. Public totals are fine.
- Zama hides amounts, not addresses. Do not write anything that suggests anonymity.
- Do not raise the word limits in `apps/web/e2e/hints.spec.ts`. Put explanations in a `<Hint>`.
- Leave `contracts/` alone. The Flap launcher has 363 bytes left.
- Say that wallets in recorded runs are ours and scripted. Do not say Flap has reviewed or listed anything.
- Testnet only (chain 97).

## Cases most likely to go wrong

| Case | What should happen | Task |
| :--- | :--- | :--- |
| The creator keeps part of the tokens | Contributors pay more per token than the pool price. The page says so and does not claim one price | 1 |
| The raise took in more than its maximum | The price uses the maximum, not the total | 1 |
| The named auditor tries to share | Our page refuses. Their access covers every contributor, so sharing it would expose all of them. Zama's contract itself would allow it, which `docs/limits.md` says | 2 |
| The sharing period ends, or the contributor stops it | The viewer is refused, and the page says why | 2 |
| Flap's page opens without a raise address, or a read fails | The page shows a plain message, not an error | 3 |

## Task 1: Show that everyone pays the opening price

**Why:** A Flap raise puts half the tokens in the pool with the money raised, and shares the other half among contributors for the same money. Without a creator share the two prices are equal. In [Run 23](../evidence/testnet-run-23-dividends/) the total was 2,571.450157 test USD, and the pool opened with that amount (to six decimals) and 500 million tokens. Contributors shared the other 500 million. The price also follows demand between the minimum and the maximum raise. The app hardly mentions this, and the README says a uniform-price auction cannot fit Flap's token split. That reason is wrong and has to go.

**Files**

- Create `apps/web/src/lib/launch-price.ts`, `apps/web/tests/launch-price.test.ts`, `apps/web/scripts/check-launch-price.ts`
- Modify `apps/web/src/components/FlapLauncher.tsx` (the Flap launcher card), `apps/web/src/lib/proof-ledger.ts`, `apps/web/tests/proof-ledger.test.ts`, `README.md`

**Interface**

```ts
export const POOL_UNITS = 500_000_000_000_000n; // 500 million tokens, 6 decimals
export interface LaunchPrice {
  poolQuote: bigint;   // min(revealedTotal, hardCap), 6-decimal units
  samePrice: boolean;  // reservedUnits === POOL_UNITS
  premiumBps: number;  // how much more contributors paid per token, 0 when equal
}
export function launchPrice(raise: { revealedTotal: bigint; hardCap: bigint; reservedUnits: bigint }): LaunchPrice | null;
```

- [x] **Step 1: Write the tests**
  - Run 23 (`2571450157n`, cap `3000000000n`, all 500 million shared): `poolQuote === 2571450157n`, `samePrice`, `premiumBps === 0`
  - Run 16 (`4072132245n`, cap `3000000000n`): `poolQuote === 3000000000n`, `samePrice`
  - Creator keeps 20% (`reservedUnits = 400_000_000_000_000n`): `samePrice === false`, `premiumBps === 2500`
  - Nothing launched (`reservedUnits` or `revealedTotal` is `0n`): `null`
- [x] **Step 2:** Run `node --test tests/launch-price.test.ts` in `apps/web`. It fails because the module is missing.
- [x] **Step 3:** Write `launchPrice`. The tests pass.
- [x] **Step 4: Check the chain.** `check-launch-price.ts` reads the launch receipt of Flap Runs 14, 15, 16, 19 and 23. It takes the first `Sync` event of the pool and compares both reserves with `launchPrice`. The two sides must match to the unit after converting decimals. It prints one line per run and exits 1 on any mismatch.
- [x] **Step 5: Show it.** Add a row "Price per token" to the launcher card: "Same as the pool's opening price", or "x% above the pool's opening price" when there is a creator share. Before launch, show the price range from the minimum to the maximum raise. Add a Proof entry with id `one-price` below the first eight rows, with the five launch receipts.
- [x] **Step 6: Fix the README.** Remove the "Uniform-price auction feasibility spike: NO-GO" sentence. Add one line to the list at the top about the shared price, with the creator-share exception and a link to Run 23.
- [x] **Step 7:** Run the web tests, type check, build and browser tests. Commit and push.

**Done when:** the script passes on all five runs and the card and Proof entry are on the live site.

## Task 2: Share your amount, with an end date

**Why:** Today a contributor can show their amount to an accountant only by naming an auditor before the raise opens, and an auditor sees everyone, for good. Zama's contract lets a wallet pass on its own reading right for one contract, with an end date, and take it back.

**What the viewer gets:** whatever that wallet can decrypt on that raise contract, which is its own contribution. From that and the public totals they can work out the token share and dividends. They cannot move funds. Stopping blocks new reads. It does not erase what the viewer already saw.

**Files**

- Create `scripts/share-view-live.ts`, `apps/web/src/lib/share-view.ts`, `apps/web/tests/share-view.test.ts`, `apps/web/src/components/ShareAmount.tsx`, `apps/web/src/pages/Shared.tsx`, `apps/web/e2e/share-view.spec.ts`, `evidence/testnet-run-26-shared-view/`
- Modify `apps/web/src/lib/zama.ts`, `apps/web/src/pages/Raise.tsx`, `apps/web/src/App.tsx`, `apps/web/src/pages.ts`, `apps/web/src/lib/proof-ledger.ts`, `docs/limits.md`, `docs/threat-model.md`, `README.md`

**Interfaces**

```ts
// lib/share-view.ts
export type ShareDays = 1 | 7 | 30;
export function shareProblem(input: { viewer: string; owner: Address; launcher: Address; auditor: Address }): string | null;
export function shareExpiry(now: Date, days: ShareDays): Date;
export function sharedPath(launcher: Address, owner: Address): string; // /shared/<launcher>/<owner>

// lib/zama.ts
export function shareReading(p: { publicClient; walletClient; launcher: Address; viewer: Address; until: Date }): Promise<Hex>;
export function stopSharing(p: { publicClient; walletClient; launcher: Address; viewer: Address }): Promise<Hex>;
export function sharedUntil(p: { publicClient; launcher: Address; owner: Address; viewer: Address }): Promise<bigint>; // 0n = not shared
export function decryptShared(p: { publicClient; walletClient; launcher: Address; owner: Address; handle: Hex }): Promise<bigint>;
```

- [x] **Step 1: Prove it live before building any page.** `share-view-live.ts` uses one scripted Run 23 wallet and a new viewer wallet that holds no BNB. It checks five things in order and writes only pass or fail with the two transaction hashes:
  1. The viewer is refused before sharing.
  2. The contributor shares until a set date.
  3. The viewer decrypts, and the result equals what the contributor decrypts. The script compares in memory and prints neither.
  4. The viewer is refused on another contributor's amount.
  5. The contributor stops sharing, and a viewer with an empty cache is refused. Record how long that took.

  **If check 3, 4 or 5 fails, stop this task**, write down what happened in `docs/limits.md`, and do not build the page.
- [x] **Step 2: Write the `share-view` tests.** `shareProblem` returns a message for an invalid address, the owner's own address, the launcher's address, the zero address, and an owner who is the raise's auditor. It returns `null` for a normal address. `shareExpiry` adds exactly 1, 7 or 30 days. `sharedPath` round-trips both addresses.
- [x] **Step 3:** Run them and see them fail. Write `share-view.ts`. They pass.
- [x] **Step 4:** Add the four functions to `zama.ts`. They wrap `sdk.delegations.delegateDecryption`, `revokeDelegation`, `getExpiry` and `sdk.decryption.delegatedDecryptValues`.
- [x] **Step 5: Build "Share my amount".** A closed panel under the contributor's own balances, before and after launch: viewer address, 1, 7 or 30 days, a "Share" button, then the link to send, the end date and "Stop sharing". A `<Hint>` says what the viewer can work out and that stopping cannot erase what they saw.
- [x] **Step 6: Build `/shared/<launcher>/<owner>`.** It names the raise and the contributor, shows the end date once the viewer connects, and has one button, "Decrypt this amount". It has its own message for: not shared with this wallet, sharing ended, wallet did not contribute, and address not a raise.
- [x] **Step 7: Browser tests.** The panel refuses a bad address and an auditor. The viewer page shows each of the four messages. Neither page shows an amount without a signature.
- [x] **Step 8:** Add the limits to `docs/limits.md` and `docs/threat-model.md`, the Proof entry `shared-view`, a README row and the evidence folder. Run the leak check on the new folder.
- [x] **Step 9:** Run every test. Commit and push. Open both pages on the live site.

**Done when:** all five live checks pass on BSC Testnet and both pages work on the live site.

## Task 3: Our own page inside Flap

**Why:** Flap's testnet site already lists our raises, for example [the open raise](https://abc.flap.sh/launcher/0x4a0287F32976A5E4c7f31FA041cCCfF8df9631DA?chain=bnb-testnet), but only with its default page. Flap accepts a small package that replaces it.

**Files**

- Create `flap-ui/launcher-detail/Component.tsx`, `manifest.json`, `i18n.json` (en, zh, ko), `flap-ui/README.md`, `scripts/flap-ui.test.ts`

**Interface:** `configContract: "launcher-detail/v1"`, chain 97, factory `0xb482E57d49991891b1fc01f4060D0474d13c1Ce0`, one named export `Launcher({ context, messages, host })`. The eight reads allowed by Flap: `state`, `saleDeadline`, `minRaise`, `hardCap`, `minContributors`, `revealedTotal`, `cQuote` (for the currency), `launchedToken`.

- [x] **Step 1: Write the tests.** The manifest names the current factory from `contracts/deployments/bsc-testnet.json`. Every read exists in `LAUNCHER_ABI` with no arguments. The three languages have the same keys. No text claims anonymity or a Flap approval.
- [x] **Step 2:** Run `node --test scripts/flap-ui.test.ts` and see it fail.
- [x] **Step 3: Write the component.** It shows the stage, the deadline, both minimums, the maximum and what stays encrypted. The total appears only after a successful close. A failed raise says "The total was never opened". Without an address or a snapshot it shows a plain message. It reads only.
- [x] **Step 4: Run Flap's own check** from a clean checkout of `flap-sh/flap-vault-component-template` at `1665d136`: `yarn launcher:check-source <dir>`, then `yarn launcher:package <dir>`. Both must pass.
- [x] **Step 5:** Render it with sample data for each stage at desktop and phone width and look at the pictures.
- [x] **Step 6:** Write the handoff in `flap-ui/README.md`: the ZIP's SHA-256, chain, factory, one open raise, one launched raise and one failed raise. Commit and push.

**Done when:** Flap's checker accepts the package and the ZIP is ready to send. A preview link depends on Flap.

## Later, if there is time

- **OpenFour hand-in:** one file with our two modules, their addresses, source and tests, plus a "who can see what" table that a test compares with the contracts.
- **Zama's compute limits in our tests:** tests switch the limits off today, and `docs/gas-table.md` counts by hand. Switch them on and record measured numbers.
- **A dividend panel on Flap's token page**, as a second package.

## What only the team can do

- [ ] Send the Task 3 ZIP to Flap's developer group and pass back the preview link.
- [ ] Ask two or three people outside the team to join a guest raise with a real wallet extension. No recorded run covers this yet.
- [ ] Update the HackQuest text after Tasks 1 to 3 are live.
