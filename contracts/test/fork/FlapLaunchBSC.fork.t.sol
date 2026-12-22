// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FlapLaunchForkBase} from "./FlapLaunchForkBase.sol";

contract FlapLaunchBSCForkTest is FlapLaunchForkBase {
    /// @dev Zama's contracts are on BNB Chain mainnet at the addresses its test kit lists, although Zama has not
    ///      announced the network as open. So this fork uses the real Zama, Flap, WBNB and PancakeSwap contracts.
    function setUp() public override {
        FhevmChain memory chain = getFhevmChain("mainnet", "bnb_smart_chain");
        chain.rpcUrl = vm.envOr("BSC_RPC_URL", string("https://bsc-rpc.publicnode.com"));
        _setUpFork(chain, 56, 0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c, 0x10ED43C718714eb63d5aA57B78B54704E256024E);
    }
}
