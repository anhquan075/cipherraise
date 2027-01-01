# CipherRaise Architecture

Live BSC Testnet (chain 97) architecture as of **22 Dec 2026** (`v3.3.0` Flap primary, `openfour-v1.5.0` Four.meme fork). Every active deployment address is stored identically in [`contracts/deployments/bsc-testnet.json`](../contracts/deployments/bsc-testnet.json) and [`apps/web/src/data/bsc-testnet.json`](../apps/web/src/data/bsc-testnet.json). Previous deployments stay preserved under `previousDeployments` / `previousFactories` for historical proofs and claims.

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
    Keeper["Permissionless Keeper (hosted on Supabase, or scripts/keeper.ts)<br/>ignore list for held raises"]
  end

  subgraph Flap["Flap Track (Primary — v3.3.0)"]
    Portal["Flap Portal<br/>0x00004210...60000"]
    LFactory["ConfidentialCrowdLauncherFactory<br/>0xb482E57d...1Ce0"]
    Launcher["ConfidentialCrowdLauncher Proxy<br/>24,213 / 24,576 B"]
    VFactory["CrowdTaxVaultFactory v2<br/>0x6f60a8E8...9936"]
    TaxVault["CrowdTaxVault (Beacon Proxy)"]
    DEX["PancakeSwap V2 TaxProcessorV2"]
  end

  subgraph Wrappers["Cancellable Quote Wrappers (v2)"]
    cUSD["CancellableConfidentialQuoteToken cUSD<br/>0xf68a432d...F2cF (24h cancelUnwrap)"]
    cWBNB["CancellableConfidentialQuoteToken cWBNB<br/>0xFC337eBF...fdD5 (24h cancelUnwrap)"]
  end

  subgraph OF["OpenFour Fork Track (openfour-v1.5.0)"]
    OFFactory["OpenFourCrowdLauncherFactory<br/>0xbeB29cf3...0203"]
    OFLauncher["OpenFourCrowdLauncher Clone<br/>21,274 / 24,576 B"]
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

## Raise lifecycle (`v3.3.0` and `openfour-v1.5.0`)

```mermaid
stateDiagram-v2
  [*] --> Open: initialize()
  Open --> Open: onConfidentialTransferReceived()
  Open --> Closing: close() opens the total, or a zero if a minimum was missed
  Closing --> Refunding: finalize() with a zero
  Closing --> Refunding: abortStalledClose() after 7 days
  Closing --> Unwrapping: finalize() with the total, unwraps min(total, hardCap)
  Unwrapping --> Launched: finalizeUnwrap() + launch()
  Unwrapping --> Refunding: abortLaunch() after 24 h (rewrap or cancelUnwrap)
  Launched --> Launched: claims, including the part above hardCap
  Refunding --> Refunding: refund() restores the exact cQuote
```

`v3.2.0` raises have one more state, `CheckingCrowd`, in which `confirmCrowd()` publishes the wallet count before the total. The keeper and the app still handle it.

## Key Contract & Security Properties

- **Encrypted contributions:** `onConfidentialTransferReceived` checks the wallet limit with an overflow-safe subtraction and credits zero on refusal, always with the same sequence of FHE operations (`Inference.t.sol`). When the raise has a minimum crowd it also counts each wallet once, when its credit crosses `minCountedUnit`.
- **Sealed close:** `close()` computes `met = total >= minRaise AND count >= minContributors` under encryption and makes only `select(met, total, 0)` decryptable. A failed raise opens a zero. Neither the count nor the reason is published (`SealedClose.t.sol`).
- **No hard-cap check per contribution:** a refusal at the cap would tell the sender how full the raise is. The pool takes `min(total, hardCap)` instead, and `excessUnits()` goes back in proportion to each contribution. An aborted raise refunds in full.
- **A minimum crowd that can always be met:** `ShareMath.countedUnit(minRaise, walletCap, n) = min(max(1, minRaise / 4n), walletCap)`, so a wallet at its limit always counts.
- **OpenFour raise addresses cannot be taken:** `createDeterministic(cfg, salt)` binds the address to the sender, and `predictLauncher(creator, salt)` gives it in advance.
- **Storage layout:** new fields are carved from `__gap`, so existing proxies stay readable after an upgrade (`LegacyFlags.t.sol`, `LauncherUpgrade.t.sol`).
- **On-chain unwrap recovery (CipherRaise wrappers only):** `CancellableConfidentialQuoteToken` adds timeout-gated `cancelUnwrap(bytes32)` (`UNWRAP_TIMEOUT = 24 hours`) with mutual exclusion against `finalizeUnwrap`. Unified `abortLaunch()` re-wraps if underlying balance arrived, otherwise calls `cancelUnwrap()`. Immutable third-party ERC-7984 tokens (e.g. Zama `cUSDT`) would still require upstream cancel support.
- **OpenFour native modules:** `CipherRaiseTradeModule` (Slot 3, view-only non-reverting `evaluate()` enforcing `ctx.trader == linkedLauncher`) and `CipherRaiseCustomData` (Slot 5, `onlyFourCore` `afterHook`/`onMigrate`) match `four-meme-community/openfour-docs` ABIs and are deployed as Sourcify-verified implementations. They are registered in our fork's Registry, and [Run 13](../evidence/testnet-run-13-openfour-modules/) launched a raise with both. [Run 22](../evidence/testnet-run-22-openfour-modules/) repeated it on `openfour-v1.5.0`. Since `launch()` creates and sells out a token in one transaction, the trade module matters only if a token on this preset is ever left with an open curve. It does not govern trading after the token moves to a pool. Production Four.meme registration remains governed.
- **OpenFour preset validator:** [`CipherRaisePresetValidator`](../contracts/src/adapters/openfour-modules/CipherRaisePresetValidator.sol) runs before Core creates a token. It applies the Bonding V1 rules, then requires both modules to name the same raise and our factory to have opened it. Each module sees only its own settings, so neither can check this alone. Tested on [local copies](../contracts/test/fork/OpenFourNativeModules.fork.t.sol) of our fork and of Four.meme's testnet and mainnet Core. The preset on our fork has used it since 1 Jan 2027. In [Run 28](../evidence/testnet-run-28-preset-validator/) it let a raise launch and refused a token whose modules named two raises. It trusts one launcher factory, so a new factory needs a new validator. Core does not tell a validator who creates the token, so it cannot stop a stranger with a valid Core signature from naming a real raise; the trade module still lets only that raise buy.

## Privacy & Transport Boundaries

| Surface | Status | Boundary |
|---|---|---|
| Contribution / share / dividend amounts | Encrypted (`euint64`) | Wallet addresses, timing, wraps, and the total of a successful raise remain public |
| App-originated RPC reads | Opt-in Nym Mixnet | Fail-closed (`MixnetUnavailableError`); **does not** cover MetaMask/Rabby `writeContract()` broadcasts or Cloudflare-fronted `relayer.testnet.zama.org` |
| Claim recipient separation | ERC-5564 + PBKDF2/AES-GCM keystore | `Claimed(contributor, recipient)` is emitted publicly; stealth unwrap/transfer needs independent tBNB gas funding |
| Verification | Sourcify runtime `match` for the active contracts | Source matches are not audits; an external audit remains outstanding |
