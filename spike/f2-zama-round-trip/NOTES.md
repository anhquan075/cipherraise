# Spike F2: Zama FHE Behind Beacon Proxy on BSC Testnet (Chain 97)

- **Date:** 2026-12-17
- **Verdict:** **PASS (Fork verified AND live BSC Testnet Chain 97 end-to-end encrypted round-trip + relayer decryption + KMS on-chain verification PASSED)**
- **Test Harness:** `contracts/test/spike/SpikeF2_BeaconFHE.fork.t.sol` & `spike/f2-zama-round-trip/run-live.ts`

## Same-build public replays

Run `pnpm exec tsx scripts/time-public-decryption.ts` from the root. No signing key is needed. For each sample start a new process with Node 22.23.5, SDK 3.9.2 and the same lockfile. Use the v3.0.0 Phase 3 launch (`livePhase3E2E.run1`, `0xB0f59D04E32f921500407c7aFd3eA7f2c370ac63`), not the later evidence Run 1. Check both handles and the previously revealed total at the indicated chain 97 block. Both public responses must match that total.

Times cover `decryptPublicValues` only, first total, then unwrap in the same SDK instance. These already-public handles may be cached. This is not fresh close latency, private payout verification or a new on-chain proof. Space the three measurements at least an hour apart.

| UTC date | Read block | Total start UTC | Total ms | Unwrap start UTC | Unwrap ms |
|---|---:|---|---:|---|---:|
| 2026-12-20 | [149604449](https://testnet.bscscan.com/block/149604449) | 15:55:30.146 | 3786 | 15:55:33.932 | 2504 |
| 2026-12-20 | [149613181](https://testnet.bscscan.com/block/149613181) | 17:01:06.891 | 3622 | 17:01:10.513 | 2432 |
| 2026-12-20 | [149621397](https://testnet.bscscan.com/block/149621397) | 18:02:51.287 | 3901 | 18:02:55.188 | 2532 |

All three hourly replays matched both public values. Median replay time was 3786 ms for the total and 2504 ms for the unwrap.

A repeat at 16:00:07 UTC (block 149605064) matched in 3682 ms and 2508 ms respectively. Excluded from the hourly sample because it was less than five minutes later.

## 20 Dec receipt cross-check

The public total decryption durations come from the two spike runs below and `livePhase3E2E` in the [deployment record](../../contracts/deployments/bsc-testnet.json). UTC times are successful `finalize` receipt block timestamps on chain 97, not SDK start times. These samples span versions and are not three repeats of every decryption on the same build.

| Run | Finalization (UTC, 2026) | Total decryption |
|---|---|---:|
| F2 v1.0 | [17 Dec 02:53:12](https://testnet.bscscan.com/block/148925903) | 5292 ms |
| F2 v1.1 | [17 Dec 03:05:29](https://testnet.bscscan.com/block/148927534) | 5926 ms |
| v2 launch | [17 Dec 04:01:56](https://testnet.bscscan.com/block/148935042) | 4666 ms |
| v2 refund | [17 Dec 04:04:01](https://testnet.bscscan.com/block/148935320) | 4091 ms |
| v3 launch | [18 Dec 17:11:04](https://testnet.bscscan.com/block/149231203) | 4388 ms |
| v3 refund | [18 Dec 17:13:16](https://testnet.bscscan.com/block/149231495) | 3935 ms |

The later [Run 1](../../evidence/testnet-run-1/transactions.md) `claimTo` receipts succeeded in blocks 149363676, 149363686 and 149363696 (528914 gas each). The launcher calls [ShareMath.computeShare](../../contracts/src/ShareMath.sol) with a 128-bit intermediate. This records execution, not decrypted correctness.

## Verified Chain 97 Protocol Contracts (`cast code` + `@zama-fhe/sdk@3.9.2` `bscTestnet`)
- `ACLAddress`: `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36` (code verified on-chain)
- `CoprocessorAddress` (`FHEVMExecutor`): `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08` (code verified on-chain)
- `KMSVerifierAddress`: `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB` (code verified on-chain)
- `InputVerifier`: `0xDd378841F0125656b97818d9d371e1027Df4c424`
- `cUSDCMock` (`0xbD875FBC6048461f703691793049Da082CeF9e78`): `underlying() == 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`, `rate() == 1`
- `relayerUrl`: `https://relayer.testnet.zama.org`, `gatewayChainId`: `10901`

## Measured Fork Results (`test_F2_beaconProxyInitializeAndCallbackRoundTrip`)
- **Total test gas:** `3,726,471` (`[PASS]`, 1/1 passing against BSC Testnet fork)
- **Proxy setup:** Calling `FHE.setCoprocessor(...)` inside Solady `UpgradeableBeacon` proxy `initialize()` succeeded cleanly (`ZamaConfig.sol` does not include Chain 97, so passing explicit `CoprocessorConfig` in `initialize()` is required).
- **1st contribution (uninitialized slot + `ERC7984.confidentialTransferAndCall` + encrypted cap check):** `924,143` gas.
- **Over-cap silent refund (`ok == false` via `FHE.allowTransient`, zero revert):** `811,729` gas.
- **Close (`makePubliclyDecryptable(totalRaised)`):** produced valid handle `0xac458774a7fc5982576cd3936d38994e88e1a34faaff00000000000000610500`.
- **128-bit share math (`asEuint128 -> mul -> div -> asEuint64`):** `141,091` gas.

## Live BSC Testnet (Chain 97) Round-Trip Results

### Run 1 (`v1.0.0` Launcher `0x703998b0f19E70F6428E88C7c3A571DE1878fCdA`)
- `newLauncher`: `0x00990e3e45d2aa8eaaf5999f00afc8d6395a4aa6475e5fbc5308fc631230fd8b` (`789,228` gas)
- `sdk.encrypt(6 cUSD)` cold TFHE key fetch: **`16,703 ms`**
- `contributeValid6`: `0x97fc1461e4496781af068a1de354d4dd3109133897049b58de96c4690c0d68ef` (`1,305,324` gas)
- `close()`: `0x912e661bf540cd76e4b0e11ac245c57ab3a6b6fcd07b2c5c991671966727558b` (`112,134` gas)
- Live `relayer.testnet.zama.org` `decryptPublicValues([0xb3f7...0500])`: **`5,292 ms` (attempt 1)** -> `6000000`
- `finalize()`: `0xaf241dc85b5bb3c42b6bf79aca5811197e98a0dca66cdb03ebe70f7b57c6c255` (`381,931` gas)
- Negative privacy check on `contributions[deployer]` (`0x2ad6...0500`): **DENIED** (`Public decryption failed`)

### Run 2 — Hardened `v1.1.0` Full 9-Step Round-Trip (`0xDC2a6ED492C3FC296d4357B134fB48bA6dA7c95a`, `saleDuration = 120s`)
- `newLauncher` (`predictedToken = 0x58E9924970B2f70a6607304745D59D49aef67777`): `0xb6a7bcdab530e3477e0a1d22d1e463ac0e9033d90dc0f2d328eec2bdc70292fb` (`790,625` gas)
- `wrapCUsd` (`50 cUSD`): `0x3e30707d09214f3f3f5b9089c663cafb16d6457df9a8e14d2397624239760242` (`358,519` gas)
- `sdk.encrypt(6 cUSD)`: **`14,347 ms`** -> `contributeValid6`: `0xd80ecd3fc7d10906ed431b1a5052ede3753032af85d9808377c14294799a7b7b` (**`1,291,348` gas** after hot-slot packing)
- `sdk.encrypt(8 cUSD over-cap)`: **`3,723 ms`** (warm keys) -> `contributeOverCap8`: `0x4f4e883c1944f639d3d2a2a007f859059ae35d6ea327da74478d8222136052f3` (**`1,216,717` gas**, silent encrypted refund succeeded with zero revert)
- `close()`: `0xeeeb9cb648160d5bf3426af77dd72333ec3980935c5944fd61b4c1fe9987db82` (**`98,068` gas**)
- Live `relayer.testnet.zama.org` `decryptPublicValues([0x7e6c...0500])`: **`5,926 ms` (attempt 1)** -> **`6000000`** (`6 cUSD` exact, proving over-cap `8 cUSD` was excluded)
- `finalize()`: `0xe8ff19d7e4328bf82a8786ec5a6db955955775254bdcbcd53d0445d310308692` (`403,801` gas, `state = 3 Unwrapping`, `revealedTotal = 6000000`)
- Negative privacy check on `contributions[deployer]` (`0xe155...0500`): **DENIED** (`Public decryption failed`)
- **Total tBNB spent for full 8-tx live run (including `0.005 BNB` salt lock fee):** **`0.0054256527 tBNB`**
