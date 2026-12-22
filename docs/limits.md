# CipherRaise limits

What CipherRaise does not hide, and what you have to trust. Zama FHE hides **amounts**, not **addresses**. This is not wallet anonymity, and nothing on this page or in the app should be read as saying it is.

This is the one place the limits are written down in full. The README, the Visibility page (`/visible`) and the proof page (`/proof`) summarize the main risks.

Each limit names the code behind it. Line numbers are for the current launcher (`v3.0.0`). Three limits applied only to the earlier 18 Dec deployment (`v2.0.0`) and are listed separately at the end.

## 1. What the contracts reveal

### The total of a raise is revealed at close, unless a minimum crowd was set and not met

`close()` makes the total handle publicly decryptable as soon as the sale ends. On every `v3.0.0` raise, and on any raise created with `minContributors = 0`, it does this whether or not the raise reached its minimum. A raise that misses its minimum still publishes its total and then refunds.

- With one contributor, the total is that wallet's amount. The recorded refund run (`evidence/testnet-run-2-refund`) had three wallets, so its revealed total is not one wallet's amount. The run 2 in the deployment record (`run2_*` keys in `contracts/deployments/bsc-testnet.json`, from the 18 and 19 Dec runs on `v2.0.0` and `v3.0.0`) had one contributor, so its total is that wallet's contribution.
- A raise that stalls after the close and is aborted with `abortStalledClose` leaves the total publicly decryptable too (the call changes the state and nothing else).
- On `v3.2.0` and `openfour-v1.4.0` raises created with `minContributors >= 2`, `close()` first opens only an encrypted count of wallets whose credited amount reached `minCountedUnit` (state `CheckingCrowd`). That count becomes public. If it is below the minimum, `confirmCrowd()` sends the raise to refunds and `totalRaised` is never made decryptable. If it passes, the total is revealed as above. A raise that stalls in `CheckingCrowd` and is aborted with `abortStalledClose` also keeps the total sealed. Recorded live on `v3.2.0`: [Run 12](../evidence/testnet-run-12-crowd-miss/) missed its minimum and the total stayed closed; [Run 11](../evidence/testnet-run-11-crowd/) met it and launched. On OpenFour, [Run 13](../evidence/testnet-run-13-openfour-modules/) met its minimum; a missed minimum has only run in tests there.
- The check raises the cost of extracting a total. It does not stop a funded Sybil. A wallet counts only once its credited amount reaches `minCountedUnit` (`minRaise / (minContributors * 4)`, at least 1), so dust wallets and repeat deposits add nothing, but an attacker who controls `minContributors` wallets that each hold that amount passes the check. The contract also rejects `(minContributors - 1) * walletCap >= hardCap`, so fewer than `minContributors` wallets can never fill the hard cap.

### With few contributors the total gives amounts away

Whoever controls every other wallet in a raise can subtract their own amounts from the total and read the last wallet's amount. A raise with two wallets lets each work out the other's. The app's privacy-floor meter shows the number of wallets that tried (not the number of contributors) as a heuristic; the contract enforces no minimum crowd unless the creator sets `minContributors` (`v3.2.0` and later, described above).

### The hard cap is an oracle for the running total

The per-wallet limit and the hard cap are public numbers (`ConfidentialCrowdLauncher.sol:119-120`). What is encrypted is each amount and the check against them. That check can be read back:

- A contributor can decrypt its own contribution (`:350`). A refused contribution leaves it unchanged, so the contributor learns whether an amount fitted.
- A refused contribution costs gas only; the funds return.
- An amount fails the hard-cap check only when it is bigger than the room left (`hardCap - totalRaised`). That can only happen within one wallet limit of the hard cap, because a fresh wallet can always send up to its own limit.

So within one wallet limit of the cap, a few refused probes narrow the room left, and with the public hard cap that gives the running total before the close. The unit test `CapTest.test_hardCapIsAnOracle_refusedProbesRevealTheRunningTotal` shows it: a wallet that was never given the right to read the total recovers another wallet's exact contribution from its own results. That test is the only demonstration of the probing attack; there is no live script for it. A live contribution over the per-wallet limit was refused on both the 18 Dec (`v2.0.0`) and the 19 Dec (`v3.0.0`) runs (`run1_aliceOverCap500` in `contracts/deployments/bsc-testnet.json`). It shows that a refused contribution succeeds on chain and credits nothing. It did not exercise the hard-cap check, and no live run has.

A wallet limit equal to the hard cap is allowed, which makes the oracle as wide as it can be. Choosing a wallet limit well below the hard cap keeps most of the raise outside it.

### Converting an amount back to a plain token shows its size

Unwrapping an encrypted balance to the plain token publishes the amount that was unwrapped.

- **A whole share.** The share reveals the contribution, by public arithmetic (`share x total / reserved`). The claim panel warns about this.
- **A dividend.** Converting a dividend from the tax vault shows its size, and from it the contribution. `CrowdTaxVault._computeAndMarkDelta` calculates the entitlement from the contributor's share and the public revenue figures.
- **A refund.** Converting a refund back shows the refund, which is the contribution.
- **From a fresh address.** Converting from the recipient address of a `claimTo` shows the same amount. The claim links the recipient to the contributor publicly.

A partial unwrap reveals a lower bound.

### The wrap step is public

Wrapping the plain quote token into the confidential one shows the wrapped amount on chain. The raise page therefore suggests one wrap amount to every wallet: the raise's wallet cap, which no accepted deposit can exceed. It warns when you enter a different amount.

- It is a suggestion in the app, not a contract rule. It helps only as far as other wallets follow it, and scripts and other front ends can ignore it.
- It hides nothing about addresses or timing.
- It ties up more of your balance than you contribute.
- Unwrapping what is left shows the difference, and so the contribution. Keep the remainder encrypted, or use it in another raise.
- Every recorded run was made before this suggestion existed, so none of them shows it working with real users.

### Addresses and timing are public

Which wallets sent to a raise and when, who claims to whom (also with `claimTo` or a relayed claim), the total, the launch and all trading after it.

### The auditor learns more than contributions

A creator may name one auditor at creation (`ConfidentialCrowdLauncher.sol:280-282`). The auditor can decrypt each running contribution (`:351-352`). A refund replaces the record with an encrypted zero that the auditor can also read (`:616-617`). It receives no direct grant on claimed shares or dividends, but can calculate entitlements using public figures.

In the [keeper run](../apps/web/scripts/check-recorded-runs.ts), A was the auditor with permission on both records. B had permission on B's but not A's. At block 149628631 the [launcher](https://testnet.bscscan.com/address/0x369d8adb5966e723921FfB6979E05dB0C890dc81) reported `reservedUnits = 500000000000000` and `revealedTotal = 2039750000`. For a credited contribution `c` in base units the share is `floor(c * 500000000000000 / 2039750000)`. Cumulative dividend entitlement is `floor(c * accRevenuePerUnit / ACC_PRECISION)`. This example uses public figures only. The permission check did not read `c` or verify a payout.

In [Run 15](../evidence/testnet-run-15-auditor/run.json), the named auditor opened the live Auditor page and decrypted all three contributions exactly. This happened while the raise was still open, so an auditor can read amounts before the public total appears.

The grant cannot be withdrawn, and the creator may name its own wallet. Leave the field blank unless necessary. Check the auditor shown on Raise before contributing and do not contribute if you do not trust it.

### A signed vault claim cannot be withdrawn before its deadline

A direct `claim()` does not cancel a signed dividend voucher. The [tax vault](../contracts/src/vault/CrowdTaxVault.sol) advances the nonce only in `claimToWithSig`. Until the deadline, the named relayer can submit the voucher and send newly accrued dividends to the original recipient. The contributor cannot revoke it if they lose access to that address. The [web app](../apps/web/src/components/ClaimPanel.tsx) sets a one-hour deadline. Other tools can set a longer one. This limitation applies to the deployed `v3.0.0` vault, not the launcher's one-time share claim.

### Vault versions and signatures

The vault recorded with launcher `v3.0.0` reports `v2.0.0`, as did its predecessor, even though the signed struct changed. Identify those deployments by address. The staged implementation reports `v2.1.1` and keeps the same signed struct and EIP-712 domain version `"2"` as the recorded vault. A signature over the earlier struct is rejected (`test_vaultRejectsSignaturesOverThePreviousStructAndDomain`). Upgrading the implementation does not revoke outstanding vouchers. The staged vault leaves excess revenue unwrapped when the vault or wrapper reaches capacity. The lifetime revenue counter never decreases.

### Upgrading the legacy beacon retires its factory

Pointing the `v3.0.0` launcher beacon at the staged `v3.2.0` implementation (`0x86D21a44…3c30`) keeps existing raises (Run 10, Run 4, Run 2) readable and claimable. It also stops the legacy factory `0x0E1265A3…1342` creating new raises. `initialize` gained a `minContributors` field, so its selector changed from `0x8be58048` to `0xd4b4798d`, and the legacy factory still calls the old one. `test_upgradingTheLegacyBeaconStopsTheLegacyFactoryCreatingRaises` forks BSC Testnet, creates a raise through the legacy factory, upgrades the beacon as the Guardian would, and shows the same call then reverts inside `initialize`. New raises should use factory `0x4AEb721D…c285`, whose beacon already runs `v3.2.0`. Only Flap's Guardian can change the legacy beacon, and this repository does not record a decision on whether to request the upgrade.

### Test amounts of the 18 Dec runs are public

The two test runs of 18 Dec used demonstration amounts. They are named in the deployment record (transaction keys such as `run1_aliceContribute1250` in `apps/web/src/data/bsc-testnet.json`) and the Sandbox uses the same figures as its worked example. They are not private. Runs recorded since then carry no amount in their keys and publish none.

## 2. What you have to trust

- **Zama's key holders**, acting together, can decrypt. Close, `confirmCrowd`, and unwrap depend on their service. On `v3.2.0`/`openfour-v1.4.0` cancellable v2 wrappers, `abortLaunch()` calls `cancelUnwrap()` after 24 h if the unwrap stalls. On legacy `v3.0.0`/`v1.3.0` wrappers and immutable third-party ERC-7984 tokens, `launch()` and `abortLaunch()` still require the full quote to arrive (see [mainnet readiness](./mainnet-readiness.md)).
- **Flap's Guardian** can upgrade the launcher and vault implementations behind the beacons with a single transaction and no delay (`ConfidentialCrowdLauncherFactory.sol:129-131`). An upgrade could grant the Guardian decryption of every contribution in every raise, or change what a launcher does. This is Flap's factory rule; we state it as a trust assumption, not a property of the contracts.
- **The party that serves the web app.** The app keeps the wallet's Zama decryption keypair and signed permit in the browser's IndexedDB (`apps/web/src/lib/zama.ts:29`). Whoever serves the app's code, or any script running on its origin, can read whatever that wallet can decrypt. Running the app from your own build, or checking its files against the repository, removes this.
- **Nym app-RPC routing scope.** When the opt-in Nym Mixnet toggle on `/visible` is enabled, only **app-originated RPC reads** (`wagmiConfig`, `public-reads.ts`, `PortalTelemetry.tsx`) are routed through `@nymproject/mix-fetch@3.1.2` with fail-closed blocking of non-allowlisted hosts. Injected wallet extensions (`MetaMask`/`Rabby`) broadcast `writeContract()` transactions through the wallet's own RPC over clearnet unless pointed at a Nym proxy. `relayer.testnet.zama.org` sits behind Cloudflare and is explicitly disclosed as clearnet-allowed in the 4-part Routing Report. Under Nym mode, `zama.ts` sets `offloadEncrypt: false` so `Blob` Web Workers cannot bypass main-thread routing. The strict-CSP [report](../evidence/nym-routing-report.json) records no connected mixnet adapter and zero routed requests, so by itself it shows only that the app made no direct RPC calls while Nym mode was on. A separate [live run](../evidence/nym-live-routing-report.json) connected the tunnel (15.6 s setup), routed 20 app reads through it and sent 0 direct RPC requests. In that run 28 requests aborted and the Run 10 on-chain check did not complete over the mixnet, because each routed read took 4 to 34 s. The report cannot observe a request that skips the routed fetch.
- **Stealth `claimTo` recipient separation (not ZK unlinkability).** The ERC-5564 helper (`apps/web/src/lib/stealth.ts`) encrypts stealth spend keys with WebCrypto PBKDF2-SHA256 + AES-256-GCM before export and lets `/wallet` view balances via an in-memory local signer. However, `claimTo` / `claimToWithSig` emit `Claimed(contributor, recipient)` publicly on-chain, and unwrapping or moving `cTOKEN` from a stealth address requires funding it with gas from an independent source (funding from the main wallet re-links it on-chain).
- **Cancellable unwrap boundary (`CancellableConfidentialQuoteToken`).** Deployed and Sourcify-verified (`match`) on BSC Testnet for `v3.2.0` / `openfour-v1.4.0` (`cUSD` `0xf68a…F2cF`, `cWBNB` `0xFC33…fdD5`), adding a 24-hour `cancelUnwrap()` exit for CipherRaise-owned quote wrappers only (`CancellableUnwrap.t.sol` 3/3, `AbortLaunch.t.sol` 3/3). It does **not** make immutable third-party ERC-7984 wrappers (such as Zama's `cUSDT`) cancellable, and historical `v3.0.0`/`v1.3.0` runs stay on `ConfidentialQuoteToken.sol` with no on-chain unwrap cancel.
- **The creator's share, if set.** It is public and vests over a stated period; contributors fund it, so their share of the reserve is smaller by that percentage. It is not a hidden allocation, but it is a cost to contributors that the app shows before they contribute.

## 3. Limits that applied only to the 18 Dec deployment (`v2.0.0`)

The `v3.0.0` launcher removed these. They still describe the earlier deployment recorded under `previousDeployments.v2_0_0` in `apps/web/src/data/bsc-testnet.json`.

- **A relayed claim with a tip told the relayer the share.** The tip was a percentage of the encrypted share and the relayer could decrypt what it received. The signature did not name the relayer. In `v3.0.0` a signed claim names the one relayer allowed to submit it and the contracts pay a relayer nothing.
- **The auditor could be changed until the first contribution.** In `v3.0.0` the auditor is fixed when the raise is created.
- **Two descriptions fixed on chain claimed more than the contracts did.** The launcher's summary and the factory's description of the earlier deployment cannot be edited. `v3.0.0` corrected both, and the unit test `test_onChainDescriptionsDoNotOverclaim` guards the current wording. The current launcher summary reads: "Contribution amounts are encrypted on-chain via Zama FHE; wallet addresses are public. At close the total raised is revealed to seed Flap Pool Launch. A creator tranche, if set, is public and vests linearly." (`ConfidentialCrowdLauncher.sol:28-29`).

## 4. What has not been proven

- [Raise A](https://testnet.bscscan.com/tx/0x43f911ec22f87c58a4d46d18e6b1044d6bb05919af8ba4048d0f675990f84b8d) was deliberately left unlaunched. Its `abortLaunch` and refund succeeded on 20 Dec, but that does not demonstrate recovery from a rejected launch or prove the restored balance. [Raise B](https://testnet.bscscan.com/address/0xC48b130D11f284FF9964A63F238cc8E69f71D446) tests a different path, `abortStalledClose`, eligible from 26 Dec 2026 at 08:54 UTC (`scripts/keeper.ts` excludes Raise B via `KEEPER_IGNORE_LAUNCHERS` by default).
- `ConfidentialCrowdLauncher` (`v3.2.0`, `optimizer_runs = 50`) is `24,425 / 24,576` B at HEAD (`151` B headroom; staged legacy-beacon candidate `0x86D21a44…3c30` at block `149782623`, active factory impl `0x0e565C16…4840` at `24,547` B where `initialize()` always sets `_packedFlags = true`). `OpenFourCrowdLauncher` (`openfour-v1.4.0`) is `21,846 / 24,576` B (`2,730` B headroom). Further Flap launcher features require refactoring or extracting logic.
- CipherRaise's OpenFour modules have run only in our own fork's Core ([Run 13](../evidence/testnet-run-13-openfour-modules/)). The refused outside buy was made on a second token, created for that check by the operator. This Core answers it with a general error (`CoreErrTradeRejected`), so a refused buyer must read the module to see why. The Registry owner can replace the code behind a module key, for existing tokens too.
- The contracts have had internal reviews and static analysis only, no external audit. See [mainnet readiness](./mainnet-readiness.md).

## 5. The test BNB faucet

- The raise page can send a wallet 0.002 test BNB, once, from [`GasFaucet`](../contracts/src/testnet/GasFaucet.sol) at `0x3cd77155c1c6fbbd140316c167cce0009f7d38c6` on BSC Testnet. It is a convenience for testers and no part of a raise.
- Each payout is a public transaction, so anyone can list the wallets that used it. Use a wallet you do not mind showing.
- The contract refuses a wallet that already claimed, and pays at most 25 wallets a day. A cookie stops one browser claiming for a second wallet. Clearing cookies gets around the cookie, not the contract. We keep no IP address.
