// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {BaseUnitTest} from "./BaseUnitTest.sol";
import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";

/// @notice Confirms `v3.2.0` kept `_contributorFlags` pinned at storage slot 61 while carving
///         `minContributors`, `minCountedUnit`, `crowdFailed`, and `nonzeroCount` out of `__gap`.
///         (Legacy dual-mapping fallback remains on the deployed `v3.0.0`/`v3.1.0` factory `0x0E12...1342`.)
contract LegacyFlagsTest is BaseUnitTest {
    function _slot61Flag(ConfidentialCrowdLauncher launcher, address user) private view returns (uint256) {
        return uint256(vm.load(address(launcher), keccak256(abi.encode(user, uint256(61)))));
    }

    function test_packedFlagsStayAtSlot61AcrossClaim() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(487)), 300e6, 1000e6, 500e6, 1 days);
        _wrapAndContribute(alice, launcher, 250e6);
        _wrapAndContribute(bob, launcher, 100e6);
        assertEq(_slot61Flag(launcher, alice), 1, "FLAG_CONTRIBUTED at slot 61");

        _finalizeAndUnwrap(launcher, 350e6);
        launcher.launch();
        vm.prank(alice);
        launcher.claim();
        assertTrue(launcher.claimed(alice));
        assertEq(_slot61Flag(launcher, alice), 1 | 4, "FLAG_CONTRIBUTED | FLAG_CLAIMED at slot 61");
    }

    function test_packedFlagsStayAtSlot61AcrossRefund() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(488)), 300e6, 1000e6, 500e6, 1 days);
        _wrapAndContribute(alice, launcher, 250e6);
        _finalizeAndUnwrap(launcher, 250e6);
        vm.prank(alice);
        launcher.refund();
        assertTrue(launcher.refunded(alice));
        assertEq(_slot61Flag(launcher, alice), 1 | 2, "FLAG_CONTRIBUTED | FLAG_REFUNDED at slot 61");
        assertEq(_clearBalanceOf(alice), 250e6);
    }
}
