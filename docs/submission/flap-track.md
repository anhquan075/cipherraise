# CipherRaise: Flap track write-up (draft)

Status: **draft for the owner to review and edit.** Every claim below points to a file, a transaction or a script in this repository. Anything marked **[owner]** is a step only a person can do. Nothing here has been submitted.

CipherRaise is a confidential crowd-raise launcher for Flap Pool Launch. Contribution amounts are encrypted with Zama FHE; the contract reveals only the total, then launches the token through Flap's Portal. **It hides amounts, not addresses, and it is not wallet anonymity.** Everything the design leaves visible is in [docs/limits.md](../limits.md).

## Judge guide

| Criterion (Flap, preliminary) | Evidence | Limit that applies |
|---|---|---|
| Pool Launch integration | A launcher factory on Flap's `LauncherFactoryBase` and a vault factory on `DirectLaunchVaultFactoryBase` (`pl-v1` with `vaultUISchema()`); raises are created by `Portal.newLauncher`. The token launched through the real Portal on testnet: `0xE72059835D679906F7484A751703908de14a7777` (ends in 7777) from raise `0x00C5a8aa64636B49Bf6D079DFa31F1b8145C849a`, [recorded run 1](../../evidence/testnet-run-1/transactions.md). Fork suites against Flap's Portal on BSC 56 and 97, seven tests per chain. The v3.0.0 contracts match their source on Sourcify (a runtime-bytecode match; the two beacons were not submitted: README, "Verified source") | The fork suites mock the FHE layer, because Zama is not on BSC mainnet. Flap's Portal lists our factory as not enabled with a 1x multiplier; whether Flap must enable it for judging is an open question to the organisers **[owner]** |
| Privacy design | Amounts, shares and dividends are ciphertexts; only the total is revealed (`close()`). [Threat model](../threat-model.md) says who sees and can do what. Leak check: no contribution amount in the run's transactions, their logs, or the first 128 storage slots and the per-wallet entries of the launcher and the vault ([run 1](../../evidence/testnet-run-1/leak-check.txt)). Decrypt check: the contributor decrypts, a stranger is refused for the contribution (user and public decryption) and the share ([run 1](../../evidence/testnet-run-1/decrypt-denied.txt)). A refused contribution leaves the same FHE operations and events as an accepted one ([`Inference.t.sol`](../../contracts/test/unit/Inference.t.sol)) | Addresses, timing and wraps are public. A failed raise still reveals its total. With few contributors the total gives amounts away. The hard cap lets a contributor probe the running total. The auditor can derive shares and dividends. Zama's key holders and Flap's Guardian are trusted. All in [limits.md](../limits.md) |
| Originality and utility | Encryption instead of commit-reveal: a commit-reveal raise shows every amount at the end, this one never does. Limits are checked under encryption so a refusal looks like an acceptance. The trading tax is paid to contributors as encrypted dividends through `CrowdTaxVault`. A claim can go to a fresh wallet with `claimTo`, or be relayed by one named relayer with an EIP-712 signature, which pays the relayer nothing | Converting a share, dividend or refund back to the plain token publishes its size ([limits.md](../limits.md)). Another team can build the same combination; the claim is the combination, not the launch |
| Working prototype end to end | Recorded testnet runs with every hash: [launch, three wallets, claims](../../evidence/testnet-run-1/transactions.md) and [refund, three wallets](../../evidence/testnet-run-2-refund/transactions.md) (`0x83ad0E86d23C55FedD0f44D11980006Bd1B3f023`). After the contributions, a keeper (run with the creator's own key, so the hashes alone do not separate it from the creator; its logs do) took a raise from open to launched ([Phase 8 notes](../../plans/261216-2127-confidential-flap-launcher/phase-08-novelty-and-production-hardening.md)). The vault's relayed claim and a share converted back ran live ([Phase 5 notes](../../plans/261216-2127-confidential-flap-launcher/phase-05-testnet-evidence-and-hardening.md)). The web app (source in `apps/web`) has a 30-second Judge Sandbox and a proof page (`/proof`) that separates shown, tested and not-shown claims; **[owner]** no host is named yet, so there is no public link. [Gas figures](../gas-table.md) | The recorded runs were made by script, not through the hosted app, and have no video. The Judge Sandbox is a simulation and says so. `abortLaunch` and `abortStalledClose` are unit tested; their live runs are scheduled for 20 and 26 Dec 2026 |

## What the creator gets

A creator may take a public tranche of up to 20% of the distributed tokens, vested over 30 days to 4 years, funded by contributors, whose share of the reserve is smaller by that percentage. With no tranche the creator gets nothing from the raise. Relayed claims pay no relayer. (See README, "What the creator gets".)

## Screenshots of Flap's own pages

Flap's creation form and listing with our factory have not been tried. **[owner]** try `/create/launcher?chain=bnb-testnet&factory=<our factory>` and add screenshots here if they work. A create sent from that form reverts unless it pays the exact salt fee (`ConfidentialCrowdLauncher.sol`, `InvalidFee`).

## Not claimed

- No third-party audit. The contracts had an agent review (a subagent with a fresh context), static analysis (Slither, Echidna) and fork tests. The agent review is not an independent audit.
- "9/9 Flap pre-audit checks" is not claimed: no list of nine checks exists.
- Nothing runs on mainnet. [What blocks mainnet](../mainnet-readiness.md).
