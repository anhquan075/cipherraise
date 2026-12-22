# CipherRaise Architecture

Live BSC Testnet (chain 97) architecture as of **21 Dec 2026** (`v3.2.0` Flap primary, `openfour-v1.4.0` Four.meme fork). Every active deployment address is stored identically in [`contracts/deployments/bsc-testnet.json`](../contracts/deployments/bsc-testnet.json) and [`apps/web/src/data/bsc-testnet.json`](../apps/web/src/data/bsc-testnet.json). Previous deployments (`v3.0.0`, `v2.0.0`, `openfour-v1.3.0`, `openfour-v1.1.0`) stay preserved under `previousDeployments` / `previousFactories` for historical proofs and claims.

## System Overview

```mermaid
flowchart TB
  subgraph Browser["Browser App (apps/web)"]
    UI["Pages: Home, Create, Raise, Wallet, Proof, Visible"]
    Stealth["ERC-5564 Stealth (stealth.ts)<br/>PBKDF2 + AES-GCM keystore + in-memory viewer"]
    Nym["Nym App-RPC Transport (nym-transport.ts)<br/>@nymproject/mix-fetch@3.1.2 (fail-closed)"]
    ZamaSDK["Zama FHE SDK (@zama-fhe/sdk)<br/>offloadEncrypt: false when Nym ON"]
    WalletExt["Injected Wallet (MetaMask / Rabby)<br/>writeContract() via wallet's own RPC"]
  end

  subgraph Infra["Off-Chain Services"]
    NymNet["Nym Mixnet Gateways"]
    ZamaKMS["Zama Relayer / KMS (Cloudflare)<br/>relayer.testnet.zama.org"]
    BSC["BSC Testnet RPC (chain 97)"]
    Keeper["Permissionless Keeper (scripts/keeper.ts)<br/>KEEPER_IGNORE_LAUNCHERS guard"]
  end

  subgraph Flap["Flap Track (Primary — v3.2.0)"]
    Portal["Flap Portal<br/>0x00004210...60000"]
    LFactory["ConfidentialCrowdLauncherFactory<br/>0x4AEb721D...c285"]
    Launcher["ConfidentialCrowdLauncher Proxy<br/>24,425 / 24,576 B at HEAD (slot 61 preserved)"]
    VFactory["CrowdTaxVaultFactory v2<br/>0x6f60a8E8...9936"]
    TaxVault["CrowdTaxVault (Beacon Proxy)"]
    DEX["PancakeSwap V2 TaxProcessorV2"]
  end

  subgraph Wrappers["Cancellable Quote Wrappers (v2)"]
    cUSD["CancellableConfidentialQuoteToken cUSD<br/>0xf68a432d...F2cF (24h cancelUnwrap)"]
    cWBNB["CancellableConfidentialQuoteToken cWBNB<br/>0xFC337eBF...fdD5 (24h cancelUnwrap)"]
  end

  subgraph OF["OpenFour Fork Track (openfour-v1.4.0)"]
    OFFactory["OpenFourCrowdLauncherFactory<br/>0xe3BdF68E...68B9"]
    OFLauncher["OpenFourCrowdLauncher Clone<br/>21,846 / 24,576 B"]
    OFCore["OpenFour Fork Core / Registry<br/>0x4C4ED54F... / 0xcEFf50BB..."]
    OFMods["Native Module Impls (Slot 3 / Slot 5)<br/>CipherRaiseTradeModule + CipherRaiseCustomData"]
  end

  UI --> Stealth
  UI --> Nym
  UI --> ZamaSDK
  UI --> WalletExt

  Nym -->|"app-originated RPC reads"| NymNet --> BSC
  ZamaSDK -->|"clearnet-allowed (Cloudflare)"| ZamaKMS
  WalletExt -->|"clearnet broadcast"| BSC
  Keeper --> BSC
  Keeper --> ZamaKMS

  Portal --> LFactory --> Launcher
  Launcher <--> cUSD
  Launcher <--> cWBNB
  Launcher -->|"launchTaxTokenV2"| Portal --> DEX --> TaxVault
  VFactory --> TaxVault

  OFFactory --> OFLauncher
  OFLauncher <--> cWBNB
  OFLauncher -->|"createToken + buyByBudget"| OFCore
  OFMods -->|"registered in our fork (preset 20261222)"| OFCore
```

## Raise Lifecycle (`v3.2.0` & `openfour-v1.4.0`)

```mermaid
stateDiagram-v2
  [*] --> Open: initialize()
  Open --> Open: onConfidentialTransferReceived() (constant FHE trace)
  Open --> CheckingCrowd: close() when minContributors > 0
  Open --> Closing: close() when minContributors == 0
  CheckingCrowd --> Refunding: confirmCrowd() < minContributors (crowdFailed = true, total stays sealed)
  CheckingCrowd --> Refunding: abortStalledClose() after CLOSE_TIMEOUT (7d)
  CheckingCrowd --> Closing: confirmCrowd() >= minContributors (resets closedAt, decrypts totalRaised)
  Closing --> Refunding: abortStalledClose() after CLOSE_TIMEOUT (7d)
  Closing --> Refunding: finalize() < minRaise
  Closing --> Unwrapping: finalize() >= minRaise (starts cQuote unwrap)
  Unwrapping --> Launched: finalizeUnwrap() + launch()
  Unwrapping --> Refunding: abortLaunch() after 24h (rewrap OR cancelUnwrap)
  Launched --> Launched: claim() / claimTo() / claimToWithSig() + vault tax claims
  Refunding --> Refunding: refund() restores exact cQuote
```

## Key Contract & Security Properties

- **Encrypted contributions & material crowd floor:** `onConfidentialTransferReceived` checks `walletCap` and `hardCap` using overflow-safe headroom subtraction (`FHE.sub`), credits `0` on refusal, and when `minContributors > 0` updates `nonzeroCount` via `FHE.asEuint64(crossed)` across `minCountedUnit = max(1, minRaise / (minContributors * 4))` with a constant FHE op sequence (`MinCrowd.t.sol`, `Inference.t.sol`).
- **2-whale DoS prevention:** `initialize()` rejects configs where `minContributors > 1` and `(minContributors - 1) * walletCap >= hardCap`.
- **Storage layout safety:** `minContributors`, `minCountedUnit`, `crowdFailed`, and `nonzeroCount` are carved from `__gap` (shrunk `26 -> 24`), keeping `_contributorFlags` pinned at storage slot `61` (`LegacyFlags.t.sol`). Restored `_packedFlags` branches at HEAD (`24,425 / 24,576 B`, `151 B` headroom) keep legacy `v3.0.0` proxies upgrade-safe (`LauncherUpgrade.t.sol` `2/2`, including staged candidate `0x86D21a44…3c30` at block `149782623`).
- **On-chain unwrap recovery (CipherRaise wrappers only):** `CancellableConfidentialQuoteToken` adds timeout-gated `cancelUnwrap(bytes32)` (`UNWRAP_TIMEOUT = 24 hours`) with mutual exclusion against `finalizeUnwrap`. Unified `abortLaunch()` re-wraps if underlying balance arrived, otherwise calls `cancelUnwrap()`. Immutable third-party ERC-7984 tokens (e.g. Zama `cUSDT`) would still require upstream cancel support.
- **OpenFour native modules:** `CipherRaiseTradeModule` (Slot 3, view-only non-reverting `evaluate()` enforcing `ctx.trader == linkedLauncher`) and `CipherRaiseCustomData` (Slot 5, `onlyFourCore` `afterHook`/`onMigrate`) match `four-meme-community/openfour-docs` ABIs and are deployed as Sourcify-verified implementations. They are registered in our fork's Registry, and [Run 13](../evidence/testnet-run-13-openfour-modules/) launched a raise with both. Since `launch()` creates and sells out a token in one transaction, the trade module matters only if a token on this preset is ever left with an open curve. It does not govern trading after the token moves to a pool. Production Four.meme registration remains governed.

## Privacy & Transport Boundaries

| Surface | Status | Boundary |
|---|---|---|
| Contribution / share / dividend amounts | Encrypted (`euint64`) | Wallet addresses, timing, wraps, and post-close total (when crowd passes) remain public |
| App-originated RPC reads | Opt-in Nym Mixnet | Fail-closed (`MixnetUnavailableError`); **does not** cover MetaMask/Rabby `writeContract()` broadcasts or Cloudflare-fronted `relayer.testnet.zama.org` |
| Claim recipient separation | ERC-5564 + PBKDF2/AES-GCM keystore | `Claimed(contributor, recipient)` is emitted publicly; stealth unwrap/transfer needs independent tBNB gas funding |
| Verification | 13/13 Sourcify `match` | Source matches are not audits; external audit remains outstanding |
