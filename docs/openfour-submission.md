# CipherRaise × OpenFour (Four.meme) Integration Brief

- **Status:** `OpenFourCrowdLauncher` (`openfour-v1.5.0`) is deployed and Sourcify-verified on BSC Testnet against our own OpenFour fork; `OpenFourPriceLauncher` (`openfour-price-v0.1.0`) is implemented, sized under EIP-170 (`21,510 B`), fuzz-tested, and fork-tested against **official** Four.meme OpenFour Core contracts on both BSC Testnet (97) and BNB Chain Mainnet (56). Neither launcher is registered or endorsed by Four.meme production governance.
- **Launchers covered:**
  - `OpenFourCrowdLauncher` (`openfour-v1.5.0`) — fixed-raise uniform pro-rata launch onto OpenFour bonding curve (`contracts/src/adapters/OpenFourCrowdLauncher.sol`).
  - `OpenFourPriceLauncher` (`openfour-price-v0.1.0`) — 8-level hidden-price-limit uniform-clearing launch linking `PriceLevels.sol` (`contracts/src/adapters/OpenFourPriceLauncher.sol`).

## Official vs. Fork Contract Addresses

| Environment | Component | Address |
|---|---|---|
| Official OpenFour Testnet (97) | Core | `0xd6DAC7815A3B007822E0829bcDB3f193041285Db` |
| Official OpenFour Testnet (97) | Registry | `0xE5014c0616e528B0ABF7CC120A58032c1FbE7060` |
| Official OpenFour Mainnet (56) | Core | `0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3` |
| Official OpenFour Mainnet (56) | Registry | `0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94` |
| CipherRaise Testnet Fork (97) | Core | `0x4C4ED54F3c9277d7284b115F42E02C4427B02999` |
| CipherRaise Testnet Fork (97) | Registry | `0xcEFf50BBFba6735D879dC76B52931dF4d2b21F50` |
| CipherRaise Testnet (`openfour-v1.5.0`) | `OpenFourCrowdLauncherFactory` | `0xbeB29cf3256A3E0E54ac455C6F9F9CF5F53f0203` |
| CipherRaise Testnet (`openfour-v1.5.0`) | `OpenFourCrowdLauncher` impl | `0xcFf55288AA7356CFA476e137D0A3fceA4F1505dF` |
| CipherRaise Testnet | `cWBNB` wrapper | `0xFC337eBFf8bd53377bC2237AEbAdB2589F47fdD5` |
| CipherRaise Testnet | `wbnbQuoteAdapter` | `0xA52a7538ebF486E85f707A063a2Be67aA5a623be` |
| CipherRaise Testnet | `CipherRaiseTradeModule` impl | `0x33c712C5822CDb4405f047F63924139B10Cb4c1e` |
| CipherRaise Testnet | `CipherRaiseCustomData` impl | `0xab45ccDf38B890EFD154616Be7Ce57Aeff7dc3c4` |

*(Mainnet constraint note: official Mainnet Bonding V1 limits `saleAmount` to at most `1,000,000,000 ether` tokens, vs. `100B` on Testnet; `OpenFourPriceOfficialCore.fork.t.sol` and `OpenFourOfficialCore.fork.t.sol` both launch `800,000,000 ether` of `1,000,000,000 ether` max supply.)*

## Native OpenFour Modules (Sealed Preset `20261222`)

| Slot | Contract | Tag | Key Functions / Errors |
|---|---|---|---|
| Slot 3 (`Trade`) | `CipherRaiseTradeModule` | `module.trade.cipherraise_sealed_v1` | `evaluate(TradeContext)`, `descriptor()`, `moduleEncodeSchema()`, non-reverting denial payload `OnlyLinkedLauncher(address trader, address expected)` |
| Slot 5 (`CustomData`) | `CipherRaiseCustomData` | `module.data.cipherraise_sealed_v1` | `afterHook(TradeHookContext)`, `onMigrate(MigrateHookContext)`, `OnlyFourCore`, `WrongToken` |

- `CipherRaiseTradeModule` permits bonding-curve buys **solely** from `linkedLauncher` during atomic `createToken` -> `buyByBudget`, blocking third-party snipers before curve sell-out while keeping post-launch sells unrestricted.
- `CipherRaiseCustomData` records the originating `linkedLauncher` and `factory`, increments `tradeCount` in `afterHook`, and attests migration metrics (`migrated`, `migrationTotalRaised`, `migrationRemainingForSale`) in `onMigrate`.

## Who Can See What

| Observer | Contributor Wallet Address | Individual Amount (`contributions`) | Max Price Level (`maxLevel`, price launcher) | Aggregate Raise Total / Clearing Level | Crowd Count (`nonzeroCount` / `crowd[k]`) |
|---|---|---|---|---|---|
| Public / Chain Explorer | Yes (public sender) | No (Zama FHE ciphertext) | No (Zama FHE ciphertext) | Only after `close()` succeeds (`0` on failure) | No (sealed; never opened) |
| Contributor (self) | Yes | Yes (own handle via ACL) | Yes (own handle via ACL) | After `close()` | No |
| Other Contributor | Yes | No | No | After `close()` | No |
| Named `auditor` | Yes | Yes (read-only ACL on `contributions`) | **No** (`maxLevel` never granted to auditor) | After `close()` | No |
| Launch Creator / Keeper | Yes | No (unless also named `auditor`) | No | After `close()` | No |
| Zama KMS / Coprocessor | Public tx metadata | Decrypted only under valid ACL / EIP-712 request | Never made publicly decryptable | Opens only gated `totalRaised` or `(openedLevel, openedDemand)` | Never opened |

*(On `OpenFourPriceLauncher`, winners and losers invoke the same branchless `claim()` / `claimTo()` / `claimToWithSig()` transaction, executing identical encrypted operations and emitting identical event shapes.)*

## Partner Governance Steps Required for Production

1. OpenFour governance reviews and registers `CipherRaiseTradeModule` (`module.trade.cipherraise_sealed_v1`) and `CipherRaiseCustomData` (`module.data.cipherraise_sealed_v1`) in the official Registry.
2. OpenFour `Core.signer` co-signs `createArgs` bound to the deterministic `OpenFourCrowdLauncher` or `OpenFourPriceLauncher` address (`createDeterministic` + `predictLauncher`).
3. Deploy `OpenFourPriceLauncher` + `OpenFourPriceLauncherFactory` using `contracts/script/DeployOpenFourPrice.s.sol` (tested in dry-run; Run 30 scripted via `scripts/openfour-price-run.ts`).
