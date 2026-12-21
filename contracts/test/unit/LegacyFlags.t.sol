// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {BaseUnitTest} from "./BaseUnitTest.sol";
import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";

contract LegacyFlagsTest is BaseUnitTest {
    function _legacyRaise() private returns (ConfidentialCrowdLauncher launcher) {
        launcher = _createLauncher(bytes32(uint256(487)), 300e6, 1000e6, 500e6, 1 days);
        // Reproduce the unused high four bytes in v3 slot 5, preserving auditor and contributor count.
        bytes32 hot = vm.load(address(launcher), bytes32(uint256(5)));
        vm.store(address(launcher), bytes32(uint256(5)), bytes32(uint256(hot) & type(uint224).max));
        _wrapAndContribute(alice, launcher, 200e6);
        _wrapAndContribute(alice, launcher, 50e6);
        assertEq(launcher.contributorCount(), 1);
        _assertLegacyFlag(launcher, 17);
    }

    function _assertLegacyFlag(ConfidentialCrowdLauncher launcher, uint256 slot) private view {
        assertEq(uint256(vm.load(address(launcher), keccak256(abi.encode(alice, slot)))), 1);
    }

    function test_legacyRaiseCanFinishAndClaim() public {
        ConfidentialCrowdLauncher launcher = _legacyRaise();
        _wrapAndContribute(bob, launcher, 100e6);
        _finalizeAndUnwrap(launcher, 350e6);
        launcher.launch();
        vm.prank(alice);
        launcher.claim();
        assertTrue(launcher.claimed(alice));
        _assertLegacyFlag(launcher, 31);
    }

    function test_legacyRaiseCanRefund() public {
        ConfidentialCrowdLauncher launcher = _legacyRaise();
        _finalizeAndUnwrap(launcher, 250e6);
        vm.prank(alice);
        launcher.refund();
        assertTrue(launcher.refunded(alice));
        _assertLegacyFlag(launcher, 18);
        assertEq(_clearBalanceOf(alice), 250e6);
    }
}
