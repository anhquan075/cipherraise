# FHE cost count per transaction type, against Zama's per-transaction limits

- **Date:** 2026-12-20 (Asia/Saigon)
- **Scope:** an on-paper count of homomorphic complexity units (HCU) per CipherRaise transaction type, added to `docs/gas-table.md` as the new section "FHE cost by transaction (a count, not a measurement)". No build, no broadcast, no `.env` read. The read-only chain calls below were `eth_call`s.

## Outcome

No transaction comes near either limit. The largest total is the vault dividend claim at up to 3,517,224 HCU, which is 17.6% of the 20,000,000 per-transaction limit. The longest dependent chain is also the vault dividend claim, at about 2,507,000 HCU, which is 50% of the 5,000,000 depth limit. Depth is therefore the tighter of the two limits, because the 128-bit multiply and divide in `ShareMath.computeShare` (1,921,064 HCU) form one serial chain. The plan's figure of 20,000,000 is correct. The plan does not give the depth limit; it is 5,000,000.

## Limits: published and on chain

| Figure | Value | Source |
|---|---|---|
| Total HCU per transaction | 20,000,000 | Zama docs: "The deployment defaults are 20,000,000 HCU per transaction and 5,000,000 HCU of depth." The docs also say governance sets each network's values. https://docs.zama.org/protocol/solidity-guides/development-guide/hcu |
| Depth: HCU along the longest chain of dependent operations | 5,000,000 | same page. Depth is defined there as "each result costs its operation plus the costliest of its inputs" |
| BSC testnet, read on chain on 20 Dec | `getMaxHCUPerTx()` = 20,000,000, `getMaxHCUDepthPerTx()` = 5,000,000, `getGlobalHCUCapPerBlock()` = 281,474,976,710,655 (2^48 − 1, so in effect no block cap) | `HCULimit` at `0x7bDfa66E82659de3e47C6bc69E97B82f7142441E` (`getVersion()` = "HCULimit v0.5.0"), found through `FHEVMExecutor.getHCULimitAddress()` on the project's executor `0x24f6bBCd…8Ece08` ("FHEVMExecutor v0.6.0"). RPC: bsc-testnet-rpc.publicnode.com |

Per-operation prices come from https://docs.zama.org/protocol/solidity-guides/fhe-computation-costs/costs. The page shows no version or date. To check that this table matches the deployed contract, I searched the bytecode of the deployed `HCULimit` implementation (`0x420e8c868e8b304807e3aee3c78b08c07acf0d58`) for every price I used. Each one is present as a constant: 133,000; 162,000; 149,000; 152,000; 117,000; 25,000; 55,000; 696,000; 1,225,000; 32. The prices that occur only once in the table (`euint128` scalar multiply 696,000 and scalar divide 1,225,000) each appear exactly once. This shows the deployed contract holds those prices. It does not prove which operation each constant is assigned to.

Prices used (scalar operand / both encrypted): `euint64` add or sub 133,000 / 162,000; `le` – / 149,000; `ge` – / 152,000; `gt` 117,000 / 152,000; `select` 55,000; `ebool` `and` 25,000 (both encrypted); `euint128` mul 696,000 (scalar); `euint128` div 1,225,000 (scalar only); cast 32; trivial encrypt 32. As a cross-check, the table's own `mulDiv` price for `euint64` with a scalar is 1,921,000. That matches our cast + mul + div + cast total of 1,921,064.

## Method

I read the encrypted operations in `ConfidentialCrowdLauncher.sol`, `ShareMath.sol`, `vault/CrowdTaxVault.sol`, `quote/ConfidentialQuoteToken.sol`, `ShareTokenDeployer.sol` and `adapters/OpenFourCrowdLauncher.sol`, and the library code they call: OpenZeppelin confidential contracts 0.5.3 (`ERC7984._update`, `_transferAndCall`, `FHESafeMath.tryIncrease/tryDecrease`, `ERC7984ERC20Wrapper.wrap/_unwrap/finalizeUnwrap`, `ERC7984Utils.checkOnTransferReceived`) and `@fhevm/solidity` 0.13.4 (`FHE.sol`). The library replaces an unset handle with `asEuint64(0)`, a 32 HCU trivial encrypt (`_getValidatedFheValue`, and the same pattern in `select`), so those encrypted zeros are counted too.

**One token move** (`ERC7984._update`, both balances set) costs 586,032 HCU. A transfer and a burn each run `ge` 152,000, `sub` 162,000, `select` 55,000, `select` 55,000 (the amount actually moved), `add` or `sub` 162,000, and one encrypted zero (32). A mint runs `add`, `ge` and `select` in `tryIncrease`, then the same last three. The longest chain in a move is 369,000 for a transfer or burn and 531,000 for a mint.

| Transaction | How the count was built | HCU |
|---|---|---|
| contribute, first from a wallet | transfer into the launcher 586,032; callback 757,032 (`sub` on the total 162,000, 2 × `le` 149,000, `and` 25,000, 2 × `select` 55,000, `add` on the total 162,000, one encrypted zero); refund leg: encrypted zero + `select` + one move = 641,064; final `sub` 162,000 | 2,146,128 |
| contribute, later from the same wallet | as above, plus `sub(walletCap, prev)` and `add(prev, amount)`, so the callback costs 1,081,000 | 2,470,096 |
| finalize, launch path | `cQuote.unwrap` burns `totalRaised`: one move | 586,032 |
| launch | `wrap` on a share token that holds nothing yet: `asEuint64(amount)`, `asEbool(true)`, encrypted zero, `select` 55,000, encrypted zero for the unset balance, `add` 162,000 | 217,128 |
| claim, claimTo, claimToWithSig | `computeShare`: cast 32 + mul 696,000 + div 1,225,000 + cast 32 = 1,921,064; one move to a recipient that holds nothing yet = 586,064 | 2,507,128 |
| vault syncRevenue | `cQuote.wrap`: encrypted amount 32 + one mint 586,032 | 586,064 |
| vault dividend claim (all three entry points) | sync 586,064 when there is new revenue; `_computeAndMarkDelta` 2,345,096 from the second claim on (2,148,096 on the first claim, where `gt` is scalar 117,000 and there is no `sub`); one move to a recipient that holds nothing yet 586,064 | up to 3,517,224 |
| refund | `asEuint64(0)` 32 + one move | 586,064 |
| abortLaunch | `cQuote.wrap`: 32 + one mint | 586,064 |
| close, finalizeUnwrap, abortStalledClose, finalize on the refund path | only `makePubliclyDecryptable`, `checkSignatures`, ACL calls or plain logic | 0 |
| create a raise (`initialize`) | 3 trivial encrypts | 96 |

**Depth.** Handles read from storage were taken to start at zero. Contribute: the amount actually moved has depth 207,000. The `le` and `and` results reach 381,000. The refund amount's `select` reaches 436,000. Inside the refund move, the `ge` and `select` reach 643,000, and the last `add` and `sub` reach about 805,000. Claim: the share has depth 1,921,064. The transfer's `ge`, `select` and `add` take it to about 2,290,000. Vault claim: the payout reaches about 2,138,000 (mul, div, `sub`, `select`). The transfer, where the vault's balance was minted earlier in the same transaction, takes it to about 2,507,000.

## What has run live

Sources: the live table in `docs/gas-table.md` (`v3.0.0`, 19 Dec), the "Live path checks" and "Recorded runs" sections of `phase-05-testnet-evidence-and-hardening.md`, `evidence/*/transactions.md`, and one read-only state call.

- **Live:** create, contribute (including one refused over the wallet limit), close, finalize on both paths, finalizeUnwrap, launch, claimTo, claimToWithSig, vault syncRevenue, vault claim/claimTo, the vault's relayed claim (19 Dec; there is no tip in `v3.0.0`), refund, and the OpenFour `claimTo` (run 5).
- **abortLaunch:** the waiting raise `0xdf5C2977cAf65366305aA579b67B533418c1A641` read `state() = 2` (`Refunding`) at 10:53 UTC on 20 Dec. From `Unwrapping`, only `abortLaunch` leads there, so it ran after the gate opened at 08:54 UTC. I could not read the transaction or confirm the refund that follows it: the public node returns "pruned history unavailable" for that block range.
- **Not live:** `abortStalledClose` (the gate opens on 26 Dec; it costs 0 HCU, and the refund after it is the same `refund` that has already run live). `claim()` with no argument does not appear in the records I read; it runs the same `_claim` as `claimTo`. The OpenFour `claimLeftoverTo` does not appear in run 5's transaction list.
- **Not counted:** the vault's relayed claim with a tip. It existed only on `v2.0.0`; the current source has no tip, and this clone has no `v2.0.0` source.

## What the count cannot show

- It is arithmetic on a published table, not a measurement. Every live transaction listed above succeeded, which shows that the real cost of those types was below both limits. For the types that have not run live, the count is the only figure.
- Zama's table does not price input verification (`FHE.fromExternal` in contribute), ACL grants (`allow`, `allowThis`, `allowTransient`, `isAllowed`), `makePubliclyDecryptable` or `checkSignatures`. All are counted as zero. If input verification is charged, only contribute changes.
- The library code was read in `node_modules` at the versions pinned in this checkout (OpenZeppelin confidential contracts 0.5.3, `@fhevm/solidity` 0.13.4). The deployed `v3.0.0` contracts were taken to match the current `contracts/src`. I did not compare bytecode.
- The depth count assumes stored handles start at zero depth in each transaction. The docs describe depth only "in the transaction" and say nothing either way. Selectors for the cross-transaction depth setters I guessed (`setCrossTxDepthLimit` with uint32/48/64/256 arguments, `getCrossTxDepthLimit()`) do not appear in the deployed `HCULimit v0.5.0` bytecode. If a later upgrade carried depth across transactions, `totalRaised` would gain roughly 220,000–440,000 depth per contribution and could pass 5,000,000 after about a dozen contributions. That would be a crowd-size limit the live runs, with three wallets at most, cannot show.
- The Foundry mock does not meter HCU, so the 10/50/100-wallet test says nothing about it.

## Note for the lead

The existing line in `docs/gas-table.md` under "What the mock leaves out" ("The Zama service limits how much encrypted work one transaction or block may carry. The mock does not model this, and this document states no figure for it.") is now contradicted by the new section. I did not edit it, because my brief allowed only adding a section. It should be reworded to point at the new section.

## Unresolved questions

1. Does Zama charge HCU for input verification (`fromExternal`) or ACL calls? The published table is silent. Measuring one live contribute with Zama's Foundry "Measure HCU" tooling, or reading the executor's metering code, would settle it.
2. Will Zama's BSC testnet or mainnet `HCULimit` be upgraded (search results mention a v0.6.0 repricing and quota/carried-depth work) before or during judging? Repricing could change every figure here. A carried depth limit would matter for `totalRaised` at large crowd sizes.
3. Did the refund after today's `abortLaunch` run, and what are the hashes of both transactions? The run script's output or a non-pruned RPC would show it.

## Sources

- Zama, HCU limits: https://docs.zama.org/protocol/solidity-guides/development-guide/hcu (official; opened 20 Dec)
- Zama, costs per operation: https://docs.zama.org/protocol/solidity-guides/fhe-computation-costs/costs (official; opened 20 Dec)
- Zama, protocol changelog: https://docs.zama.org/protocol/changelog (official; v0.14, 2026-11-17, lists `HCULimit` V5, which matches the on-chain version string)
- BSC testnet chain state: `HCULimit` `0x7bDfa66E82659de3e47C6bc69E97B82f7142441E`, implementation `0x420e8c868e8b304807e3aee3c78b08c07acf0d58`, read via bsc-testnet-rpc.publicnode.com on 20 Dec
- Search results only, not opened (GitHub returned 404): zama-ai/fhevm PRs #4329 (EVM defaults of 20,000,000 and 5,000,000), #4917 (a repricing, `HCULimit` v0.6.0) and #5051 (carried depth). These are used only to frame question 2.

Status: DONE_WITH_CONCERNS
Summary: The count is added to `docs/gas-table.md`. Every transaction type fits; the largest is the vault dividend claim at 17.6% of the 20,000,000 total and about 50% of the 5,000,000 depth limit, and both limits were confirmed on chain on BSC testnet.
Concerns/Blockers: Input verification and ACL calls are unpriced in Zama's table and counted as zero. The existing "states no figure" sentence in `docs/gas-table.md` now contradicts the new section and needs a one-line rewording that my brief did not allow. The `abortLaunch` live run is inferred from contract state; I did not see the transaction.
