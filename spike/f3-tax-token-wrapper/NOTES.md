# Spike F3: Flap Tax Token Compatibility with `ERC7984ERC20Wrapper`

- **Date:** 2026-12-17
- **Verdict:** **PASS — WRAPPER PATH SAFE**
- **Test Harness:** `contracts/test/spike/SpikeF1F3_BSCTestnet.fork.t.sol::test_F3_taxTokenPlainTransfersAndERC7984WrapperAfterExemptWindow` (`--fork-url https://bsc-testnet-rpc.publicnode.com`)

## Test Parameters
- Launched a real Flap tax token via `Portal.launchTaxTokenV2` on BSC Testnet fork (`3%` buy tax, `5%` sell tax, `taxDuration = 30 days`, `antiFarmerDuration = 1 days`, `exemptWindow = 0`, `exemptAddrs = []`).
- Deployed a real OpenZeppelin `ERC7984ERC20Wrapper` (`SpikeTaxTokenWrapper`) configured with Chain 97 Zama coprocessor addresses.

## Measured Balance Deltas
1. **Immediate post-launch launcher transfer (`transferTokenOut(alice, 100_000 ether)` inside `antiFarmerDuration`, zero exemption):**
   - Sent: `100,000,000,000,000,000,000,000` (`100,000 ether`)
   - Received by `alice`: `100,000,000,000,000,000,000,000` (**100% exact, 0 tax**)
2. **Post-warp (`block.timestamp + 7 days`, past `antiFarmerDuration`) plain P2P transfer (`alice -> bob`):**
   - Sent: `10,000,000,000,000,000,000,000` (`10,000 ether`)
   - Received by `bob`: `10,000,000,000,000,000,000,000` (**100% exact, 0 tax**)
3. **Post-warp (`+7 days`) `ERC7984ERC20Wrapper.wrap(alice, 50_000 ether)`:**
   - Sent: `50,000,000,000,000,000,000,000` (`50,000 ether`)
   - Received by `wrapper`: `50,000,000,000,000,000,000,000` (**100% exact, 0 fee-on-transfer loss**)
   - Wrapper `rate()`: `1,000,000,000,000` (`1e12`, matching 6-decimal confidential token units).
4. **Positive control (PancakeSwap V2 DEX swap buy):**
   - `swapExactETHForTokensSupportingFeeOnTransferTokens` (`0.1 tBNB`) succeeded (`15,599,735,458,270,155,176,308` tokens received by trader), confirming DEX tax logic is active while plain transfers and wrapper deposits remain untaxed.

## Architectural Decision (Decision D7)
- **Use the `cTOKEN` `ERC7984ERC20Wrapper` path** as the primary claim mechanism: reserved tokens can be wrapped into `cTOKEN` cleanly and distributed as encrypted balances via `claim()`, `claimTo(recipient)`, and EIP-712 `claimToWithSig()` with zero fee-on-transfer mismatch.
- Note: Flap Portal requires `exemptWindow == 0` when `exemptAddrs` is empty (non-zero `exemptWindow` with empty `exemptAddrs` reverts with `0x01be7b35`).
