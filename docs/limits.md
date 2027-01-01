# CipherRaise limits

What CipherRaise does not hide, and what you have to trust. Zama FHE hides **amounts**, not **addresses**. This is not wallet anonymity, and nothing on this page or in the app should be read as saying it is.

This is the one place the limits are written down in full. The README, the Visibility page (`/visible`) and the proof page (`/proof`) summarize the main risks.

Each limit names the function behind it. The text describes the current launchers, Flap `v3.3.0` and `openfour-v1.5.0`. A raise keeps the code it was created with (unless Flap's Guardian upgrades the beacon), so section 3 lists the limits that only earlier raises have.

## 1. What the contracts reveal

### A successful raise reveals its total

`close()` compares the encrypted total and the encrypted number of counted wallets with the two minimums. If both are met, it lets Zama open the total. If not, it lets Zama open a zero, and the real total is never made decryptable. The contract does not say which minimum was missed (`SealedClose.t.sol` `test_theWayARaiseFailedIsNotObservable`).

- The total of a successful raise is public from the close, whatever happens next. If the launch then fails and `abortLaunch()` returns the money, the total stays public.
- An observer can still guess why a raise failed. The number of wallets that sent something is public, so a raise with fewer wallets than its minimum crowd plainly missed that one. A contributor who knows their own amount learns that the total was under the minimum, or that too few wallets counted.
- A raise that stalls after the close and is ended with `abortStalledClose` keeps whatever the close allowed: a zero if it failed, the real total if it met both minimums.

### With few contributors the total gives amounts away

Whoever controls every other wallet in a raise can subtract their own amounts from the total and read the last wallet's amount. A raise with two wallets lets each work out the other's.

- The Create page asks for a minimum crowd of three. The creator can change it or switch it off, and then a successful raise with one or two wallets gives their amounts away.
- The minimum crowd does not stop a funded attacker. A wallet counts once its credited amount reaches `minCountedUnit` (a quarter of an equal split of the minimum raise, and never more than the wallet limit), so dust wallets and repeat deposits add nothing. Someone who controls enough wallets that each hold that amount still passes the check.
- **A creator can do this for free.** They can fix terms that will never launch, such as an OpenFour settings hash that matches nothing or a minimum below Flap's floor, and fill every other seat themselves. The raise succeeds, the total opens, the launch never comes and `abortLaunch()` returns everyone's money, including theirs. The raise page shows how many wallets sent something, the OpenFour signing script accepts only the published settings, and the app warns when a minimum is below Flap's floor. None of that is enforced by the contract, so look at who created a raise and who else is in it.
- The app's privacy-floor meter shows the number of wallets that tried, not the number of contributors. It is a rough guide.

### A raise above its maximum shows by how much

There is no hard-cap check on a single contribution. The pool takes at most `hardCap`, and every contributor gets the same part of theirs back, encrypted: with the share claim on Flap, and with the leftover claim on OpenFour. `excessUnits()` and the opened total are public, so everyone can see how much more was sent in.

- This closes an older leak. Earlier launchers refused an amount that did not fit under the hard cap, and a wallet could use its own refusals to work out the running total before the close (section 3).
- Someone who wants a larger part of a popular raise can send more than they expect to keep. The wallet limit bounds this per wallet, not per person.
- Your part of the pool is known only after the close.
- On OpenFour the returned money is a separate claim. A signed share claim sent by a relayer does not move it, so the contributor claims it with `claimLeftoverTo`.
- Converting returned money to the plain token shows its size, and with the public totals that gives the contribution.
- The part above the maximum is split with whole-unit rounding down. The last few units (each a millionth of a cUSD) can stay in the launcher.

### A plain transfer to the raise address is lost

Only `confidentialTransferAndCall`, which the app uses, credits a contribution. A plain `confidentialTransfer` of the wrapped token to the raise address is not recorded, and the contract has no function to send it back (`StateMatrix.t.sol` `test_aPlainTransferIsNotAContribution`). A sender-side mistake like this cannot be detected on chain without a check in the token.

The address of an OpenFour raise made with `createDeterministic` is known before the raise exists. Anything sent there before the creation transaction confirms, with any function, is lost the same way.

### A minimum below Flap's own floor cannot launch

Flap refuses a pool that is too small. The Create page refuses such a minimum, and the factory does not. A raise created from another tool with a minimum below Flap's floor can succeed and then fail to launch. `abortLaunch()` returns the money after 24 hours, and the total is public by then (`StateMatrix.t.sol` `test_aRaiseBelowFlapsFloorRefundsInFull`).

### Converting an amount back to a plain token shows its size

Unwrapping an encrypted balance to the plain token publishes the amount that was unwrapped.

- **A whole share.** The share reveals the contribution, by public arithmetic (`share x total / reserved`). The claim panel warns about this.
- **A dividend.** Converting a dividend from the tax vault shows its size, and from it the contribution. `CrowdTaxVault._computeAndMarkDelta` calculates the entitlement from the contributor's share and the public revenue figures.
- **Returned money.** On an oversubscribed raise every contributor gets the same part back, so its size gives the contribution (`returned x total / excess`).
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

### Gas and logs did not tell amounts apart

We compared what the chain shows for each wallet in eight recorded runs: gas used, input size, and the order and size of the logs. Every wallet contributed a different amount. In [Run 14](../evidence/testnet-run-14-large-crowd/gas-and-logs.txt), 49 of the 50 contributions cost the same to within 4 gas once the cost of the random ciphertext bytes is taken off, with the same 48 logs. Two public things explain what is left:

- **First in the block, 4 gas more.** The first encrypted transaction in a block costs 4 gas more, whatever it does. The wraps show it too, and all 50 wrapped the same amount.
- **First in the raise, about 40,000 to 57,000 gas more.** The first contribution also does one-time setup. In Run 14 that added one log, for encrypting a public zero.

Claims, refunds and dividends matched in the same way. The other runs are 16, 17, 18, 19 and 23 on Flap `v3.3.0`, and 22 and 25 on `openfour-v1.5.0`. Each has its own `gas-and-logs.txt`. Repeat it with `npx tsx scripts/check-step-uniformity.ts evidence/testnet-run-14-large-crowd`.

- Every contribution compared was accepted. A refused one, above the wallet limit, was not compared on chain. A local test shows that it emits the same events.
- A second contribution from the same wallet takes a different path. Anyone can already see that it is the second.
- The wallets were ours and ran by script. The check covers these three signals, not timing or how people behave.

### The auditor learns more than contributions

A creator may name one auditor at creation (`initialize`). The auditor can decrypt each running contribution (`_grantContribAcl`). A refund replaces the record with an encrypted zero that the auditor can also read (`refund`). It receives no direct grant on claimed shares or dividends, but can calculate entitlements using public figures.

In the [keeper run](../apps/web/scripts/check-recorded-runs.ts), A was the auditor with permission on both records. B had permission on B's but not A's. At block 149628631 the [launcher](https://testnet.bscscan.com/address/0x369d8adb5966e723921FfB6979E05dB0C890dc81) reported `reservedUnits = 500000000000000` and `revealedTotal = 2039750000`. For a credited contribution `c` in base units the share is `floor(c * 500000000000000 / 2039750000)`. Cumulative dividend entitlement is `floor(c * accRevenuePerUnit / ACC_PRECISION)`. This example uses public figures only. The permission check did not read `c` or verify a payout.

In [Run 15](../evidence/testnet-run-15-auditor/run.json), the named auditor opened the live Auditor page and decrypted all three contributions exactly. This happened while the raise was still open, so an auditor can read amounts before the public total appears.

The grant cannot be withdrawn, and the creator may name its own wallet. Leave the field blank unless necessary. Check the auditor shown on Raise before contributing and do not contribute if you do not trust it.

An auditor can also pass its access on. Zama's contract lets any wallet share what it can decrypt on a contract, so an auditor could let another wallet read every contributor's amount. Our page refuses to do this for an auditor, but the contract does not stop it. The share would be a public transaction.

### Sharing your own amount

A contributor can let one wallet read their amount for 1, 7 or 30 days, and stop early. The app uses the delegation in Zama's access-control contract. [Checked on BSC Testnet](../evidence/testnet-run-26-shared-view/) on 26 December 2026. What to know first:

- **It covers one raise contract, not one number.** The viewer can decrypt whatever your wallet can decrypt on that raise. That is your own contribution. They can work out your token share and dividends from it and the public totals.
- **It is public.** The transaction shows your address, the viewer's address, the raise and the end date. It does not show the amount.
- **Stopping cannot erase what was read.** It blocks new reads. In our run Zama refused the viewer 3 seconds after the stop.
- **An app other than ours can share with no end date.** Ours always sets one.

### A signed vault claim cannot be withdrawn before its deadline

A direct `claim()` does not cancel a signed dividend voucher. The [tax vault](../contracts/src/vault/CrowdTaxVault.sol) advances the nonce only in `claimToWithSig`. Until the deadline, the named relayer can submit the voucher and send newly accrued dividends to the original recipient. The contributor cannot revoke it if they lose access to that address. The [web app](../apps/web/src/components/ClaimPanel.tsx) sets a one-hour deadline. Other tools can set a longer one. This applies to the tax vault, not the launcher's one-time share claim.

### Vault versions and signatures

The vault recorded with launcher `v3.0.0` reports `v2.0.0`, as did its predecessor, even though the signed struct changed. Identify those deployments by address. The staged implementation reports `v2.1.1` and keeps the same signed struct and EIP-712 domain version `"2"` as the recorded vault. A signature over the earlier struct is rejected (`test_vaultRejectsSignaturesOverThePreviousStructAndDomain`). Upgrading the implementation does not revoke outstanding vouchers. The staged vault leaves excess revenue unwrapped when the vault or wrapper reaches capacity. The lifetime revenue counter never decreases.

### Upgrading the legacy beacon retires its factory

Pointing the `v3.0.0` launcher beacon at the staged `v3.2.0` implementation (`0x86D21a44…3c30`) keeps existing raises (Run 10, Run 4, Run 2) readable and claimable. It also stops the legacy factory `0x0E1265A3…1342` creating new raises. `initialize` gained a `minContributors` field, so its selector changed from `0x8be58048` to `0xd4b4798d`, and the legacy factory still calls the old one. `test_upgradingTheLegacyBeaconStopsTheLegacyFactoryCreatingRaises` forks BSC Testnet, creates a raise through the legacy factory, upgrades the beacon as the Guardian would, and shows the same call then reverts inside `initialize`. New raises use the current factory, which runs `v3.3.0`. Only Flap's Guardian can change the legacy beacon, and this repository does not record a decision on whether to request the upgrade.

### Test amounts of the 18 Dec runs are public

The two test runs of 18 Dec used demonstration amounts. They are named in the deployment record (transaction keys such as `run1_aliceContribute1250` in `apps/web/src/data/bsc-testnet.json`) and the Sandbox uses the same figures as its worked example. They are not private. Runs recorded since then carry no amount in their keys and publish none.

## 2. What you have to trust

- **Zama's key holders**, acting together, can decrypt. Close and unwrap depend on their service. On the cancellable v2 wrappers (`v3.2.0` / `openfour-v1.4.0` and later), `abortLaunch()` calls `cancelUnwrap()` after 24 h if the unwrap stalls. On legacy `v3.0.0`/`v1.3.0` wrappers and immutable third-party ERC-7984 tokens, `launch()` and `abortLaunch()` still require the full quote to arrive (see [mainnet readiness](./mainnet-readiness.md)).
- **Flap's Guardian** can upgrade the launcher and vault implementations behind the beacons with a single transaction and no delay. An upgrade could grant the Guardian decryption of every contribution in every raise, or change what a launcher does. This is Flap's factory rule; we state it as a trust assumption, not a property of the contracts.
- **The party that serves the web app.** The app keeps the wallet's Zama decryption keypair and signed permit in the browser's IndexedDB (`apps/web/src/lib/zama.ts`). Whoever serves the app's code, or any script running on its origin, can read whatever that wallet can decrypt. Running the app from your own build, or checking its files against the repository, removes this.
- **Nym app-RPC routing scope.** When the opt-in Nym Mixnet toggle on `/visible` is enabled, only **app-originated RPC reads** (`wagmiConfig`, `public-reads.ts`, `PortalTelemetry.tsx`) are routed through `@nymproject/mix-fetch@3.1.2` with fail-closed blocking of non-allowlisted hosts. Injected wallet extensions (`MetaMask`/`Rabby`) broadcast `writeContract()` transactions through the wallet's own RPC over clearnet unless pointed at a Nym proxy. `relayer.testnet.zama.org` sits behind Cloudflare and is explicitly disclosed as clearnet-allowed in the 4-part Routing Report. Under Nym mode, `zama.ts` sets `offloadEncrypt: false` so `Blob` Web Workers cannot bypass main-thread routing. The strict-CSP [report](../evidence/nym-routing-report.json) records no connected mixnet adapter and zero routed requests, so by itself it shows only that the app made no direct RPC calls while Nym mode was on. A separate [live run](../evidence/nym-live-routing-report.json) connected the tunnel (15.6 s setup), routed 20 app reads through it and sent 0 direct RPC requests. In that run 28 requests aborted and the Run 10 on-chain check did not complete over the mixnet, because each routed read took 4 to 34 s. The report cannot observe a request that skips the routed fetch.
- **Stealth `claimTo` recipient separation (not ZK unlinkability).** The ERC-5564 helper (`apps/web/src/lib/stealth.ts`) encrypts stealth spend keys with WebCrypto PBKDF2-SHA256 + AES-256-GCM before export and lets `/wallet` view balances via an in-memory local signer. However, `claimTo` / `claimToWithSig` emit `Claimed(contributor, recipient)` publicly on-chain, and unwrapping or moving `cTOKEN` from a stealth address requires funding it with gas from an independent source (funding from the main wallet re-links it on-chain).
- **Cancellable unwrap boundary (`CancellableConfidentialQuoteToken`).** Deployed and Sourcify-verified (`match`) on BSC Testnet and used by `v3.2.0` / `openfour-v1.4.0` and later (`cUSD` `0xf68a…F2cF`, `cWBNB` `0xFC33…fdD5`), adding a 24-hour `cancelUnwrap()` exit for CipherRaise-owned quote wrappers only (`CancellableUnwrap.t.sol`, `AbortLaunch.t.sol`). It does **not** make immutable third-party ERC-7984 wrappers (such as Zama's `cUSDT`) cancellable, and historical `v3.0.0`/`v1.3.0` runs stay on `ConfidentialQuoteToken.sol` with no on-chain unwrap cancel. We ran this exit live on 24 Dec 2026 on a test raise of ours ([`0x7d13…4c9d`](https://testnet.bscscan.com/address/0x7d13981b991a36f226c684F3afc51a87BC8C4c9d)). We left its unwrap unfinished on purpose, and after 24 h [`abortLaunch`](https://testnet.bscscan.com/tx/0x9911c1fd283c12a479a24245e6284b8caaab7731735bfde0b38a22b69fdb3bdc) cancelled it and the contributor [claimed the refund](https://testnet.bscscan.com/tx/0x02e396b95b5292337b3e6c38a041ba56fd899d9ed7f85defa6bd3878e53e34ed). Zama's service was working at the time, so this shows the exit works, not how a real outage behaves.
- **The creator's share, if set.** It is public and vests over a stated period; contributors fund it, so their share of the reserve is smaller by that percentage. It is not a hidden allocation, but it is a cost to contributors that the app shows before they contribute.

## 3. Limits of raises made before this version

A raise keeps the rules of the launcher that created it.

**Flap `v3.0.0` to `v3.2.0` and OpenFour up to `v1.4.0`**

- **A raise that missed its money minimum still opened its total.** The recorded refund run ([Run 2](../evidence/testnet-run-2-refund/)) shows one, with three wallets. The `run2_*` keys in the deployment record belong to a raise with one contributor, so its total is that wallet's contribution.
- **`v3.2.0` and `openfour-v1.4.0` opened the wallet count.** With a minimum crowd, `close()` first opened the encrypted count and `confirmCrowd()` published it. A raise that missed the crowd kept its total sealed ([Run 12](../evidence/testnet-run-12-crowd-miss/)). Our first open raise ([`0xC8AF…6351`](https://testnet.bscscan.com/address/0xC8AF39a3E0eC47Df2b19A7C5C287798e00Dc6351)) uses these rules. Nobody joined it, and we replaced it on 22 December 2026.
- **The hard cap was an oracle for the running total.** An amount that did not fit under the hard cap was refused, and the sender could read that from their own balance. Within one wallet limit of the cap, a few refused probes gave the running total before the close. Refused probes cost gas only.
- **Large wallet limits blocked a minimum crowd.** `v3.2.0` rejected terms where one wallet fewer than the minimum crowd could fill the hard cap, because such a raise could never reach its crowd.

**Flap `v2.0.0` (18 Dec)**

These describe the deployment under `previousDeployments.v2_0_0` in `apps/web/src/data/bsc-testnet.json`.

- **A relayed claim with a tip told the relayer the share.** The tip was a percentage of the encrypted share and the relayer could decrypt what it received. The signature did not name the relayer. In `v3.0.0` a signed claim names the one relayer allowed to submit it and the contracts pay a relayer nothing.
- **The auditor could be changed until the first contribution.** In `v3.0.0` the auditor is fixed when the raise is created.
- **Two descriptions fixed on chain claimed more than the contracts did.** The launcher's summary and the factory's description of the earlier deployment cannot be edited. `v3.0.0` corrected both, and the unit test `test_onChainDescriptionsDoNotOverclaim` guards the current wording.

## 4. What has not been proven

- [Raise A](https://testnet.bscscan.com/tx/0x43f911ec22f87c58a4d46d18e6b1044d6bb05919af8ba4048d0f675990f84b8d) was deliberately left unlaunched. Its `abortLaunch` and refund succeeded on 20 Dec, but that does not demonstrate recovery from a rejected launch or prove the restored balance. [Raise B](https://testnet.bscscan.com/address/0xC48b130D11f284FF9964A63F238cc8E69f71D446) tested a different path. We left its close unfinished for the full seven days, then on 26 Dec 2026 [`abortStalledClose`](https://testnet.bscscan.com/tx/0xb3c251924fcb6588d6b6cfd062520fb2e62c52c353fc9accb05f4225a638ae6b) and the [refund](https://testnet.bscscan.com/tx/0x2087a766845ede8bedab10d46495b072917d5126e6a54671e59c1b8ee80630ee) succeeded, and the contributor's decrypted balance went up. The stall was deliberate, so this shows the timeout works, not how a real Zama outage behaves.
- `ConfidentialCrowdLauncher` (`v3.3.0`) is 24,213 of the 24,576 bytes a contract may have, so 363 are left. `OpenFourCrowdLauncher` (`openfour-v1.5.0`) is 21,274 bytes. A further feature in the Flap launcher needs code moved out of it first.
- On chain, CipherRaise's OpenFour modules have run only in our own fork's Core ([Run 13](../evidence/testnet-run-13-openfour-modules/) and, on the current version, [Run 22](../evidence/testnet-run-22-openfour-modules/), [Run 24](../evidence/testnet-run-24-create-page/), [Run 25](../evidence/testnet-run-25-mainnet-supply/) and [Run 28](../evidence/testnet-run-28-preset-validator/)). The refused outside buy was made on a second token, created for that check by the operator. This Core answers it with a general error (`CoreErrTradeRejected`), so a refused buyer must read the module to see why. The Registry owner can replace the code behind a module key, for existing tokens too, and can change the validator of our preset for later ones.
- In [local tests](../contracts/test/fork/OpenFourOfficialCore.fork.t.sol) our OpenFour launcher and both modules also work with Four.meme's official Core on BSC testnet and BNB mainnet. The tests impersonate Four.meme's owner to sign the token creation and to list the modules. They show that the contracts fit together, not that Four.meme approved anything. The mainnet Core passes on our module's own reason when it refuses an outside buy.
- Four.meme's mainnet Bonding V1 sells at most 1 billion tokens. New OpenFour raises sell 800 million of 1 billion, which it accepts. [Run 25](../evidence/testnet-run-25-mainnet-supply/) launched one in our own fork on testnet. Those created up to 24 Dec 2026 sell 8 billion of 10 billion, which testnet allows and mainnet would refuse. Each raise keeps the supply it was created with.
- The contracts have had our own reviews and AI-assisted reviews only. No external audit. See [mainnet readiness](./mainnet-readiness.md).

## 5. The test BNB faucet

- The raise page can send a wallet 0.002 test BNB, once, from [`GasFaucet`](../contracts/src/testnet/GasFaucet.sol) at `0x3cd77155c1c6fbbd140316c167cce0009f7d38c6` on BSC Testnet. It is a convenience for testers and no part of a raise.
- Each payout is a public transaction, so anyone can list the wallets that used it. Use a wallet you do not mind showing.
- The contract refuses a wallet that already claimed, and pays at most 25 wallets a day. A cookie stops one browser claiming for a second wallet. Clearing cookies gets around the cookie, not the contract. We keep no IP address.

## 6. The guest raise

- The [Guest raise page](https://cipherraise.vercel.app/guest) lets one person take a raise with a hidden price limit to its launch. [`GuestPriceRaise`](../contracts/src/testnet/GuestPriceRaise.sol) at [`0x1fD8f5E4dC4A81633d3CE73C0cF5018c041C8901`](https://testnet.bscscan.com/address/0x1fD8f5E4dC4A81633d3CE73C0cF5018c041C8901) on BSC Testnet creates it and fills two of its three places. Its [source is verified](https://sourcify.dev/#/lookup/0x1fD8f5E4dC4A81633d3CE73C0cF5018c041C8901) on Sourcify. It is a demonstration, not evidence of outside demand.
- The two other contributors are contracts of ours: `0x2c8fCE13c24b8ffeE6bCCd634e02346988c021cc` and `0xbE388ff22dfd4A756D9E92A04c002349c6f915d8`. The page and the raise both say so. They always reach the minimum, so the raise launches whatever you send. If your limit is too low, all your money comes back.
- **A guest raise hides your amount less well than a real crowd.** Our two amounts and highest prices are drawn at random while encrypted, but the range of the amounts is public: together about 2,920 to 3,994 test USD. Once the total opens, anyone can subtract that range and place your amount within it. Your address is public too.
- After the launch the contract trades the token once with test USD of its own, so there is trading tax to share. That trade is ours, not demand.
- Flap charges 0.005 test BNB for each raise. The contract pays for two raises per wallet and ten a day while its balance lasts. After that a visitor can pay the fee themselves. Only our deployer can take its test BNB back.
- Our hosted keeper closes and launches the raise. If it stops, anyone can take the same steps from the raise page.
- On 1 January 2027 two wallets of ours each took one from start to dividend. [The first](https://testnet.bscscan.com/address/0x82e472E51E4517aDc7f4ea032c984463f115a58A) ran from a script and launched 169 seconds after its sale. [The second](https://testnet.bscscan.com/address/0xF9FaB5D7801d7cC04518582BeFBfBE9dcb351D28) used only the live page, a new temporary wallet and the hosted keeper. It took about four minutes from Start to the end, and 0.0012 test BNB for gas.
- The same day another temporary wallet of ours tried the other ending on the live page: it picked the lowest price, and the raise closed above it. After the claim its test USD balance was up by exactly what it had contributed, and it held no tokens. Its claim ran the same steps and left the same number and kinds of public logs as the scripted wallet's, which did buy. We do not link the raise here, because that would say in public which wallet was priced out.
- The older [`GuestRaise`](../contracts/src/testnet/GuestRaise.sol) at `0xe6befac478107c57900d30f19bb0db05b74bb79d` has no price limits. The page goes back to it if the newer contract runs out of test BNB. There an amount under 167 test USD does not count toward the crowd of three: that raise fails, its total stays sealed and the amount can be claimed back. A scripted wallet of ours took [one](https://testnet.bscscan.com/address/0x9DcE5AC82ffF6292c385564945944b82882B97d2) and [another](https://testnet.bscscan.com/address/0x5557ccBF457fB2A71483D52Abd0C7D5efa41cc1C) to their claims on 24 December 2026.

## 7. The temporary wallet

- A visitor without a wallet extension can use one made by the page ([`temporary-wallet.ts`](../apps/web/src/lib/temporary-wallet.ts)). It is for testing only and must never hold real money.
- Its private key is generated in the browser and kept unencrypted in this site's local storage. It is not sent to us. Any script running on our site could read it, and so could anyone who can use that browser profile.
- It signs without asking, because there is no separate wallet to ask. It sends transactions to BSC Testnet only and refuses every other chain.
- Disconnecting keeps the key, because our test BNB is once per person. Clearing the site's data deletes it for good, with whatever the wallet still holds.
