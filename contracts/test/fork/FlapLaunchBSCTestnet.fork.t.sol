// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FlapLaunchForkBase} from "./FlapLaunchForkBase.sol";

contract FlapLaunchBSCTestnetForkTest is FlapLaunchForkBase {
    function setUp() public {
        string memory rpc = vm.envOr("BSC_TESTNET_RPC_URL", string("https://bsc-testnet-rpc.publicnode.com"));
        _setUpFork(
            rpc,
            97,
            0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd,
            0xc9D63ddCB9549578057EAB6A83a543DdFEE2b8c3
        );
    }
}
