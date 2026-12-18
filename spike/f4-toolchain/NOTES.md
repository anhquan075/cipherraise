# Spike F4: Unified Foundry + pnpm Toolchain

- **Date:** 2026-12-17
- **Verdict:** **PASS**

## Configuration & Pinned Versions
- **Flap Base (`contracts/src/flap/`):** Copied verbatim from `flap-sh/FlapPoolLaunchVaultExample` commit `29334f689774f6b3a39720b3fc802ab0d6a61718` (immutable).
- **Foundry:** `forge 1.5.1-stable`, `cast 1.5.1-stable`
- **Compiler & EVM:** `solc = "0.8.27"`, `evm_version = "cancun"`, `optimizer = true`, `optimizer_runs = 99999` (`contracts/foundry.toml`)
- **Packages (`package.json` / `pnpm@10.11.0`, Node `24.4.1`):**
  - `@fhevm/solidity@0.13.4` (`encrypted-types@0.0.4`)
  - `@openzeppelin/confidential-contracts@0.5.3`
  - `@openzeppelin/contracts@5.6.1`
  - `@openzeppelin/contracts-upgradeable@5.6.1`
  - `@zama-fhe/sdk@3.9.2`
  - `solady@0.1.27`
  - `viem@2.58.13`
  - `forge-std` (installed in `contracts/lib/forge-std`)

## Measured Result
- `forge build --root contracts` compiled **46 files** in **1.95s** (`Solc 0.8.27`) with zero errors, combining `src/flap/` (`^0.8.13`), `@fhevm/solidity` (`^0.8.24`), and `@openzeppelin/confidential-contracts` (`^0.8.27`) in a single Foundry project.
- Note on OpenZeppelin v5.6: `ClonesUpgradeable` was removed in `@openzeppelin/contracts-upgradeable@5.6.1`; use `Clones` from `@openzeppelin/contracts/proxy/Clones.sol` (or Solady `LibClone`) for CREATE2 salt prediction.
