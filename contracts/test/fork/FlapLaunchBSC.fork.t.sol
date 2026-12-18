// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FlapLaunchForkBase} from "./FlapLaunchForkBase.sol";

contract FlapLaunchBSCForkTest is FlapLaunchForkBase {
    function setUp() public {
        string memory rpc = vm.envOr("BSC_RPC_URL", string("https://bsc-rpc.publicnode.com"));
        _setUpFork(
            rpc,
            56,
            0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c,
            0x10ED43C718714eb63d5aA57B78B54704E256024E
        );
    }
}
