// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

contract ClaimTest is BaseUnitTest {
    function test_threeWalletsClaimProRataSharesAndDoubleClaimReverts() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(3001)), 300e6, 2000e6, 1000e6, 1 days);
        _wrapAndContribute(alice, launcher, 500e6);
        _wrapAndContribute(bob, launcher, 300e6);
        _wrapAndContribute(carol, launcher, 200e6);

        _finalizeAndUnwrap(launcher, 1000e6);
        launcher.launch();

        uint256 reserved = launcher.reservedUnits(); // 500_000_000e6
        assertEq(reserved, 500_000_000e6);

        vm.prank(alice);
        launcher.claim();
        acl.cleanTransientStorage();

        vm.prank(bob);
        launcher.claim();
        acl.cleanTransientStorage();

        address freshDest = address(0xF00D01);
        vm.prank(carol);
        launcher.claimTo(freshDest);
        acl.cleanTransientStorage();

        uint256 shareA = _clearShareBalanceOf(launcher, alice);
        uint256 shareB = _clearShareBalanceOf(launcher, bob);
        uint256 shareC = _clearShareBalanceOf(launcher, freshDest);

        assertEq(shareA, 250_000_000e6);
        assertEq(shareB, 150_000_000e6);
        assertEq(shareC, 100_000_000e6);
        assertEq(_clearShareBalanceOf(launcher, carol), 0, "carol redirected to freshDest");
        assertLe(shareA + shareB + shareC, reserved);

        // Double claim reverts
        vm.prank(alice);
        vm.expectRevert(ConfidentialCrowdLauncher.AlreadyClaimed.selector);
        launcher.claim();
    }

    function test_zeroContributorClaimSucceedsWithZeroAndZeroRecipientReverts() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(3002)), 300e6, 2000e6, 1000e6, 1 days);
        _wrapAndContribute(alice, launcher, 500e6);

        _finalizeAndUnwrap(launcher, 500e6);
        launcher.launch();

        address stranger = address(0x574A9);
        vm.prank(stranger);
        launcher.claim();
        acl.cleanTransientStorage();

        assertEq(_clearShareBalanceOf(launcher, stranger), 0);

        vm.prank(alice);
        vm.expectRevert(ConfidentialCrowdLauncher.ZeroAddress.selector);
        launcher.claimTo(address(0));
    }
}
