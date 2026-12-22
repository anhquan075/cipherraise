// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Vm} from "forge-std/Test.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

contract ContributeTest is BaseUnitTest {
    bytes32 constant CONTRIBUTED_TOPIC = keccak256("Contributed(address)");

    function test_twoWalletsContributeAndTotalMatches() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(1)), 500e6, 2000e6, 1000e6, 1 days);

        vm.recordLogs();
        _wrapAndContribute(alice, launcher, 300e6);
        Vm.Log[] memory logs = vm.getRecordedLogs();

        // Verify Contributed event carries zero amount data
        bool foundEvent;
        for (uint256 i = 0; i < logs.length; ++i) {
            if (logs[i].emitter == address(launcher) && logs[i].topics[0] == CONTRIBUTED_TOPIC) {
                foundEvent = true;
                assertEq(logs[i].data.length, 0, "Contributed event must contain no amount");
                assertEq(address(uint160(uint256(logs[i].topics[1]))), alice);
            }
        }
        assertTrue(foundEvent, "Contributed event missing");

        _wrapAndContribute(bob, launcher, 450e6);

        assertEq(_clearContribution(launcher, alice), 300e6);
        assertEq(_clearContribution(launcher, bob), 450e6);
        assertEq(_clearTotalRaised(launcher), 750e6);
        assertEq(launcher.contributorCount(), 2);
        assertEq(_clearBalanceOf(address(launcher)), 750e6);
        assertEq(_clearBalanceOf(alice), 0);
        assertEq(_clearBalanceOf(bob), 0);
    }

    function test_insufficientBalanceCreditsZero() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(2)), 500e6, 2000e6, 1000e6, 1 days);

        // Wrap 200e6 to carol, transfer all 200e6 out to bob, then attempt confidentialTransferAndCall with cHandle200
        euint64 cHandle200 = _wrap(carol, 200e6);
        vm.startPrank(carol);
        cQuote.confidentialTransfer(bob, cHandle200);
        cQuote.confidentialTransferAndCall(address(launcher), cHandle200, "");
        vm.stopPrank();
        acl.cleanTransientStorage();

        assertEq(_clearContribution(launcher, carol), 0, "insufficient balance must credit 0");
        assertEq(_clearTotalRaised(launcher), 0);
        assertEq(_clearBalanceOf(address(launcher)), 0);
    }

    function test_directCallbackFromNonQuoteReverts() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(3)), 500e6, 2000e6, 1000e6, 1 days);
        vm.startPrank(alice);
        vm.expectRevert(ConfidentialCrowdLauncher.OnlyQuoteToken.selector);
        launcher.onConfidentialTransferReceived(alice, alice, euint64.wrap(bytes32(uint256(1))), "");
        vm.stopPrank();
    }

    function test_contributionAfterDeadlineReverts() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(4)), 500e6, 2000e6, 1000e6, 1 days);
        euint64 wrapped = _wrap(alice, 100e6);

        vm.warp(block.timestamp + 1 days);
        vm.startPrank(alice);
        vm.expectRevert(ConfidentialCrowdLauncher.SaleClosed.selector);
        cQuote.confidentialTransferAndCall(address(launcher), wrapped, "");
        vm.stopPrank();
    }

    function test_launcherDescriptionAndSaltLockRecorded() public {
        bytes32 salt = bytes32(uint256(7777));
        ConfidentialCrowdLauncher launcher = _createLauncher(salt, 500e6, 2000e6, 1000e6, 1 days);

        // The Portal does not publish who holds a salt, but it refuses to lock one twice.
        bytes32 locked = _mineSalt(salt);
        uint256 fee = portal.SALT_LOCK_FEE();
        vm.prank(bob);
        vm.expectRevert();
        portal.lockSalt{value: fee}(locked, 0);
        assertEq(portal.getLauncher(address(launcher)).launcherFactory, address(factory));
        assertEq(launcher.version(), "v3.3.0");

        string memory desc = launcher.description();
        assertTrue(bytes(desc).length > 0 && bytes(desc).length < 4096, "description length invalid");
    }
}
