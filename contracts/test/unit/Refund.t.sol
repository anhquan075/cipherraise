// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

contract RefundTest is BaseUnitTest {
    function test_belowMinimumRefundsAllContributorsAndBlocksDoubleRefund() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(30)), 500e6, 1000e6, 800e6, 1 days);
        _wrapAndContribute(alice, launcher, 200e6);
        _wrapAndContribute(bob, launcher, 150e6);

        // Refund in Open state reverts
        vm.prank(alice);
        vm.expectRevert(ConfidentialCrowdLauncher.RefundUnavailable.selector);
        launcher.refund();

        vm.warp(block.timestamp + 1 days);
        launcher.close();

        // Refund in Closing state reverts
        vm.prank(alice);
        vm.expectRevert(ConfidentialCrowdLauncher.RefundUnavailable.selector);
        launcher.refund();

        bytes memory proof = kms.signDecryptionProof(vm, KMS_SIGNER_PK, euint64.unwrap(launcher.totalRaised()), 350e6);
        launcher.finalize(350e6, proof);
        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Refunding));

        // Non-contributor reverts
        vm.prank(carol);
        vm.expectRevert(ConfidentialCrowdLauncher.NothingToRefund.selector);
        launcher.refund();

        // Alice and Bob refund once
        vm.prank(alice);
        launcher.refund();
        acl.cleanTransientStorage();

        vm.prank(bob);
        launcher.refund();
        acl.cleanTransientStorage();

        assertEq(_clearBalanceOf(alice), 200e6, "alice balance restored");
        assertEq(_clearBalanceOf(bob), 150e6, "bob balance restored");
        assertEq(_clearBalanceOf(address(launcher)), 0, "launcher cQuote drained");
        assertEq(_clearContribution(launcher, alice), 0);
        assertEq(_clearContribution(launcher, bob), 0);

        // Double refund reverts
        vm.prank(alice);
        vm.expectRevert(ConfidentialCrowdLauncher.AlreadyRefunded.selector);
        launcher.refund();
    }

    function test_refundBlockedWhenMinRaiseMet() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(31)), 500e6, 1000e6, 800e6, 1 days);
        _wrapAndContribute(alice, launcher, 500e6);

        vm.warp(block.timestamp + 1 days);
        launcher.close();
        bytes memory proof = kms.signDecryptionProof(vm, KMS_SIGNER_PK, euint64.unwrap(launcher.totalRaised()), 500e6);
        launcher.finalize(500e6, proof);

        vm.prank(alice);
        vm.expectRevert(ConfidentialCrowdLauncher.RefundUnavailable.selector);
        launcher.refund();
    }
}
