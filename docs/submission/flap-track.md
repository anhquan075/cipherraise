# CipherRaise: Flap track write-up (draft)

Status: **draft for the owner to review and edit.** Every claim below points to a file, a transaction or a script in this repository. Anything marked **[owner]** is a step only a person can do. Nothing here has been submitted.

CipherRaise uses Zama FHE to check contribution caps before a Flap launch and calculate token shares and trading-tax dividends afterwards. **Wallets are public.** Finalization reveals the aggregate even if the minimum was missed. See [limits](../limits.md) for public wraps, small pools and auditor access.

## Judge guide

| Criterion (Flap, preliminary) | Evidence | Limit that applies |
|---|---|---|
| Pool Launch integration | A launcher factory on Flap's `LauncherFactoryBase` and a vault factory on `DirectLaunchVaultFactoryBase` (`pl-v1` with `vaultUISchema()`); raises are created by `Portal.newLauncher`. The token launched through the real Portal on testnet: `0xE72059835D679906F7484A751703908de14a7777` (ends in 7777) from raise `0x00C5a8aa64636B49Bf6D079DFa31F1b8145C849a`, [recorded run 1](../../evidence/testnet-run-1/transactions.md). Fork suites against Flap's Portal on BSC 56 and 97, seven tests per chain. The v3.0.0 contracts match their source on Sourcify (a runtime-bytecode match; the two beacons were not submitted: README, "Verified source") | The fork suites mock the FHE layer, because Zama is not on BSC mainnet. Flap's Portal lists our factory as not enabled with a 1x multiplier; whether Flap must enable it for judging is an open question to the organisers **[owner]** |
| Privacy design | `close()` makes the total publicly decryptable. `finalize()` checks the proof. [Run 1](../../evidence/testnet-run-1/leak-check.txt) found no clear contribution amount in the scanned inputs, logs or storage. The [access check](../../evidence/testnet-run-1/decrypt-denied.txt) recorded a contributor read and denied stranger reads. | The scan did not cover share or dividend amounts. Addresses, timing and wraps are public. Small pools, hard-cap probing and auditor access can expose contributions. See the [threat model](../threat-model.md) and [limits](../limits.md). |
| Originality and utility | No public reveal of each bid is required. [Mock tests](../../contracts/test/unit/Inference.t.sol) show the same FHE operation order and event signatures for accepted and refused deposits. `CrowdTaxVault` calculates encrypted dividends. Claims can name a fresh address or use a signed relay without a tip. | Converting a share, dividend or refund back to the plain token publishes the converted amount. [Run 4](hosted-run.md#read-only-receipt-checks) recorded successful claims, not verified dividend values. |
| Working prototype end to end | Recorded testnet runs with every hash, made by script: [launch, three wallets, claims](../../evidence/testnet-run-1/transactions.md) and [refund, three wallets](../../evidence/testnet-run-2-refund/transactions.md) (`0x83ad0E86d23C55FedD0f44D11980006Bd1B3f023`). Runs 3 and 4 of 19 Dec drove the web app's own pages with Playwright on a local build, with injected test wallets (`evidence/testnet-run-3-app`, `evidence/testnet-run-4-full-flow`); they list the key transactions, and run 4's pool trades were sent by the script. After the contributions, a keeper (run with the creator's own key, so the hashes alone do not separate it from the creator; its logs do) took a raise from open to launched ([Phase 8 notes](../../plans/261216-2127-confidential-flap-launcher/phase-08-novelty-and-production-hardening.md)). The vault's relayed claim and a share converted back ran live ([Phase 5 notes](../../plans/261216-2127-confidential-flap-launcher/phase-05-testnet-evidence-and-hardening.md)). [Hosted sandbox](https://cipherraise.vercel.app/sandbox) (simulation) and [gas figures](../gas-table.md) | No hosted wallet run or video. [Launch abort and refund](checklist.md) succeeded by script on 20 Dec. Stalled-close abort pending until 26 Dec |

## What the creator gets

A creator may take a public tranche of up to 20% of the distributed tokens, vested over 30 days to 4 years, funded by contributors, whose share of the reserve is smaller by that percentage. With no tranche the creator gets nothing from the raise. Relayed claims pay no relayer. (See README, "What the creator gets".)

## Screenshots of Flap's own pages

20 Dec 2026, no wallet connected. [Flap's Run 1 listing](https://flap.sh/launcher/0x00C5a8aa64636B49Bf6D079DFa31F1b8145C849a?chain=bnb-testnet) shows EVLCH, our launcher, its factory and creation block 149362956. The block matches the [Portal receipt](https://testnet.bscscan.com/tx/0xf45f5ec4c28ef64aef8b6f45942ffbddd1f6a37e943074af38ca31216351da7e). Flap labels the target USDT; the recorded raise used testnet USD wrapped as cUSD. A listing is not an endorsement or proof of factory enablement.

![Flap listing with CipherRaise launcher and factory](screens/flap-listing.png)

The [creation route on flap.sh](https://flap.sh/create/launcher?chain=bnb-testnet&factory=0x0E1265A330C048B074a93E33Ee24273F33f01342) returned HTTP 200 but rendered [page not found](screens/flap-create.png). No form appeared, so no transaction was attempted. [Flap's guide](https://docs.flap.sh/en/flap/v2/developers/pool-launch/build-on-pool-launch) specifies a testnet preview that supports the form. We are missing that URL. Any creation must pay the exact salt fee.

This is **CipherRaise's own Create page** (local build), not Flap's form:

![CipherRaise Create with Flap Portal selected](screens/own-create.png)

## Not claimed

- No third-party audit. The contracts had an agent review (a subagent with a fresh context), static analysis (Slither, Echidna) and fork tests. The agent review is not an independent audit.
- "9/9 Flap pre-audit checks" is not claimed: no list of nine checks exists.
- Nothing runs on mainnet. [What blocks mainnet](../mainnet-readiness.md).
