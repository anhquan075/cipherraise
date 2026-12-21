# Hosted Flap run: recording checklist

**Not yet run.** This is for the approved build, a real wallet extension and BSC Testnet (97). Keep [Run 4](../../evidence/testnet-run-4-full-flow/) separate: it used a local app, injected test wallets and scripted trades.

## Before signing

20 Dec recheck: the production build still matched the release below. The wallet-free five-step Sandbox test passed in 7.7 seconds. This did not exercise signing. If the release changes, compare against the new build and update the recording notes first.

**Verified release, 20 Dec 2026 at 17:31 UTC:** [production](https://cipherraise.vercel.app) serves [cdb91d3](https://github.com/anhquan075/cipherraise/commit/cdb91d317e0d435df77a7c86ed45213bd9f48334), Vercel deployment `dpl_BLyZzLVq5hNTWAzVGCvhKPFB8axb`. All nine routes and 65 assets matched the build. The active factories in `index-4H0NB4uo.js` match the [BSC Testnet record](../../contracts/deployments/bsc-testnet.json):

| Path | Factory |
|---|---|
| Flap v3.0.0 | `0x0E1265A330C048B074a93E33Ee24273F33f01342` |
| CipherRaise OpenFour fork v1.1.0 | `0x4F9f6ed703e94b90b1b1D8235E72e2256c95e962` |

The bundle also lists the retired OpenFour factory under `previousFactories` for earlier runs. Check the active field, not just whether an address occurs in the file.

From the approved checkout, build once with `pnpm --filter @cipherraise/web build`. Publish that exact static output. From the same checkout run `node scripts/check-hosted-build.ts` (defaults to `https://cipherraise.vercel.app`). The check compares the HTML returned for every route and each local asset byte for byte. Redirects, sign-in pages and stale assets fail. If it fails, stop before signing. It does not confirm wallet behavior, RPC availability or the absence of extra files on the host.

- [ ] Record the deployed commit, URL, browser, extension version, UTC start and block. Confirm HTTPS and the expected [factory and adapters](../../apps/web/src/data/bsc-testnet.json). The host serves the code handling decryption. Use a fresh test profile without mainnet funds. Never export a key or record signatures, wallet prompts, private inputs, decrypted values or browser storage.
- [ ] Prepare five funded test accounts A to E. A creates and relays for B. Use a separate consenting auditor if testing auditor access. Confirm in advance who can read contributions. Do not run a keeper on the recording or timed abort raises.
- [ ] Choose **Flap Portal**, cUSD, enough time for all five contributions, a nonzero creator vesting allocation and the named auditor. Confirm the salt fee and live floor. At [block 149598412](https://testnet.bscscan.com/block/149598412) the v3 factory had no discount. The app minimum was 1,950 cUSD, not a guarantee. Plan for the accepted total to meet the raise minimum without crossing either cap.
- [ ] Use distinct private contributions and wrap more than each contribution. Wraps are public. Keep exact amounts off camera and outside version control. Pause recording before entering any amount or signing.

## Record one launcher throughout

In Raise, choose **Check balance and allowance** before wrapping. Confirm each requested deposit, approval and wrap separately. The **Raise workflow** shows a BscScan link per transaction for this launcher and wallet in this tab. Save links before closing the tab. If a transaction is unverified, check its receipt before trying again. Recorded run links are historical, not your transactions.

| Step | What to save |
|---|---|
| Create and contribute | Launcher, creation and five deposit hashes. Check each credit privately with its contributor, not just the receipt. Verify the named auditor on Auditor, off camera. |
| Settle one step at a time | Confirm **Close raise**, **Finalize total**, **Complete unwrap**, then **Launch on Flap**. Save each BscScan link before moving on. Record any reload, confirmation times, Portal token, share, vault and vesting addresses. If launch fails, stop and follow the recovery state shown on Raise. |
| Share claims | Use self recipients so balances can be compared. Include direct `claim` and B's signed claim relayed by A. Check all five before converting shares. The app uses `claimTo` for a different recipient, as recorded in Run 4. Test that separately, not at the expense of one of the five self-payment checks. |
| Trade and sync | Make a taxed testnet pool trade and verify positive vault revenue. Label trades made outside CipherRaise. Save trade and sync hashes and the public revenue change. |
| Dividends | Claim to each contributor, including a signed relay. Save all five hashes. Check each credit privately before further transfers. |
| Privacy checks | Before conversion, run the scan and access checks below. Record their last block and transaction scope. |
| Conversion and release | Convert **part** of a share, not the full balance. The converted amount becomes public. Once a positive amount vests, record the creator's token release, not just the vesting schedule. |

For each self payout, wait for confirmation before another transfer involving that account. On Raise, connect the **contributor**, open **Verify my share balance** or **Verify my dividend balance**, paste the mined hash (not the voucher) and choose **Check balance change**. For a separate refund run use **Verify my refund balance**. Compare balances locally and publish only the result. A missed signature, stale RPC, redirected recipient or ambiguous block is not a pass. If a balance fails to match, stop and investigate before continuing.

## Named auditor sample

Run `pnpm exec tsx apps/web/scripts/check-recorded-runs.ts` from the repo root. It uses the [creation receipt](https://testnet.bscscan.com/tx/0x645ca61c55c2d1a6988d550e9a3d49b1f8e3e39bd3dafdb63a5dc3b46dd03cc6) and two `Contributed` events to identify the keeper raise and its contributors. At [block 149627825](https://testnet.bscscan.com/block/149627825), contributor A was the named auditor and had persistent access to both contribution records. B had access to B's record but not A's. Public decryption was off for both.

The check samples those permissions at the latest block. It does not enumerate other accounts, prove positive deposits or decrypt amounts. The [Auditor page](https://cipherraise.vercel.app/auditor/0x369d8adb5966e723921FfB6979E05dB0C890dc81) still needs a real-wallet run. If the node has pruned the logs, enter the senders from [A](https://testnet.bscscan.com/tx/0xa3ab4e22212ecc917e742207de0cf9d29d2bd0d3a6fb078468e2c3bf0a90bc51) and [B](https://testnet.bscscan.com/tx/0xd473a112d55ee19397d88f2f6943293e6f312bf414e53f30b3c0978c7d4aa24a) manually. Keep decrypted values off camera.

## Read-only receipt checks

From the repo root, with dependencies installed, use an archive-capable chain 97 RPC (`BSC_TESTNET_RPC_URL` optional). Arguments: `refund|share|dividend|leftover`, launcher, contributor, transaction hash. Example for Run 4's relayed dividend:

```sh
pnpm exec tsx apps/web/scripts/check-payout-receipt.ts dividend \
  0x8C3e607EdCA2B064D55cdE19428d0fC9d0D861f5 \
  0x7723Fa48d4aBF15FC3B5d5498eF5E883f1c2f698 \
  0x76ce9c1fea123da29c9c8ab500475fb2502692fccfc9278e473d661272230f5e
```

Exit 0 means the self-payment events could be isolated and the historical reads succeeded. This tool does not decrypt, sign or check the amount. Exit 1 means wrong claim, ambiguity or an inconclusive read. Exit 2 means bad arguments.

| Checked on 20 Dec 2026 | Block | Receipt | Private balance |
|---|---:|---|---|
| [Run 1 share](https://testnet.bscscan.com/tx/0x5991c9811c1b137484c66046fe6ff6592f9999244c62a781a4f154374b529c57) | 149363676 | Isolated | Not checked here |
| [Run 4 direct dividend](https://testnet.bscscan.com/tx/0x26dd8ce6dbb4e482ae3a10c0bb17087dc2fd8569a1384f9015412ab1b2edd107) | 149387994 | Isolated | Not checked |
| [Run 4 relayed dividend](https://testnet.bscscan.com/tx/0x76ce9c1fea123da29c9c8ab500475fb2502692fccfc9278e473d661272230f5e) | 149388008 | Isolated for B, rejected for relayer A | Not checked |
| [Raise A refund](https://testnet.bscscan.com/tx/0xb8d67f774183f6774030c91172e40d69601aebdf43e944952a60eb303c0ba93b) | 149549957 | Isolated | Not checked |
| [Run 7 fork shares](../../evidence/testnet-run-7-openfour/transactions.md) | 149566233, 149566256, 149566278 | All three isolated | Original scripted wallet checks only |
| [Run 7 fork returns](../../evidence/testnet-run-7-openfour/transactions.md) | 149566305, 149566328, 149566350 | All three isolated | Original scripted wallet checks only |

On our OpenFour fork, use **Verify my share balance** for `claimTo` and **Verify my returned quote balance** for `claimLeftoverTo`. The latter checks the positive change against `floor(contribution * leftoverUnits / revealedTotal)`. Small allocations can round to zero; a confirmed receipt alone never counts as a positive payment.

Raise A was left unlaunched deliberately. It does not establish recovery from a reverted launch. Raise B's stalled-close abort is separate and cannot be attempted before **26 Dec 2026 08:54 UTC**.

## Timed raise B

Use the approved app on chain 97. Open [raise B](https://testnet.bscscan.com/address/0xC48b130D11f284FF9964A63F238cc8E69f71D446) by its exact address in the app. Do not choose **Finalize total** or run a keeper.

1. Confirm the chain timestamp is at least `closedAt + CLOSE_TIMEOUT` and the state is still Closing. Choose **Abort close**. Anyone can do this. Wait for the receipt and confirm `CloseAborted` and Refunding. If already Refunding, locate the event and check why before continuing. If another path won, do not report a stalled-close abort.
2. Connect the original contributor. Check whether a refund was already claimed before choosing **Claim refund**. Save the successful refund receipt and confirm the contributor's `refunded` flag. Do not repeat a successful abort if the second step is interrupted.
3. Use **Verify my refund balance** off camera. Record pass, fail or inconclusive, never the amount. This is not evidence of recovery from a reverted launch.

## Before publishing evidence

- [ ] Save public `addresses.json` (including `launcher`, `taxVault`, `shareToken` and a `wallets` array) and `transactions.json` with every hash. Use role labels without amounts. In a private working directory only, prepare `amounts.private.json` with `contributions`, `shares`, `dividends` and `wraps` maps using digit strings in base units.
- [ ] Run `pnpm exec tsx scripts/check-no-amount-leak.ts <run-dir>` before public conversions. Check all three categories are populated. A collision with a public value or an unscannable amount is inconclusive. Document scan scope and any later transactions separately.
- [ ] Run `pnpm exec tsx scripts/check-decrypt-denied.ts <launcher> <contributor> <shareToken>` without a configured signer for the unrelated-wallet check. Confirm authorized reads separately with the extension. A timeout is not a denial. Record share and dividend permissions separately as in [Run 4](../../evidence/testnet-run-4-full-flow/permissions.txt).
- [ ] Review screenshots, logs and video for private data. Publish only vetted public artifacts and a table of wallet label, transaction hash, check type and pass, fail or inconclusive. Update both deployment records and Proof only for completed checks.
