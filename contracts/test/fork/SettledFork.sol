// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Vm} from "forge-std/Vm.sol";

/// @dev A public RPC answers from several nodes, and some lag. A fork of the newest block fails when the next answer comes
///      from a node that does not have it yet, so the fork tests start a few seconds behind it.
library SettledFork {
    Vm private constant VM = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 private constant BEHIND = 20;

    function select(string memory rpcUrl) internal returns (uint256 blockNumber) {
        VM.createSelectFork(rpcUrl);
        blockNumber = VM.getBlockNumber() - BEHIND;
        VM.createSelectFork(rpcUrl, blockNumber);
    }
}
