// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

contract AbortLaunchTest is BaseUnitTest {
    function test_abortLaunchRevertsBeforeDelayOrBeforeUnwrapOrAfterLaunch() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(2001)), 500e6, 2000e6, 1000e6, 1 days);
        _wrapAndContribute(alice, launcher, 600e6);
        _wrapAndContribute(bob, launcher, 400e6);

        // Close & finalize -> enters Unwrapping, quote not yet unwrapped
        vm.warp(launcher.saleDeadline());
        launcher.close();
        bytes memory closeProof = kms.signDecryptionProof(
            vm, KMS_SIGNER_PK, euint64.unwrap(launcher.totalRaised()), 1000e6
        );
        launcher.finalize(1000e6, closeProof);

        // Before 24h -> AbortDelayNotElapsed
        vm.warp(launcher.finalizedAt() + 24 hours - 1);
        vm.expectRevert(ConfidentialCrowdLauncher.AbortDelayNotElapsed.selector);
        launcher.abortLaunch();

        // After 24h, before finalizeUnwrap -> QuoteNotUnwrapped
        vm.warp(launcher.finalizedAt() + 24 hours);
        vm.expectRevert(ConfidentialCrowdLauncher.QuoteNotUnwrapped.selector);
        launcher.abortLaunch();

        // Finish unwrap and launch -> abortLaunch reverts InvalidState
        bytes32 reqId = launcher.unwrapRequestId();
        bytes memory unwrapProof = kms.signDecryptionProof(vm, KMS_SIGNER_PK, reqId, 1000e6);
        cQuote.finalizeUnwrap(reqId, 1000e6, unwrapProof);
        launcher.launch();

        vm.expectRevert(ConfidentialCrowdLauncher.InvalidState.selector);
        launcher.abortLaunch();
    }

    function test_abortLaunchAfter24hRewrapsAndRefundsAllContributors() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(2002)), 500e6, 2000e6, 1000e6, 1 days);
        _wrapAndContribute(alice, launcher, 600e6);
        _wrapAndContribute(bob, launcher, 400e6);

        _finalizeAndUnwrap(launcher, 1000e6);
        assertEq(usd.balanceOf(address(launcher)), 1000e6 * RATE);
        assertEq(_clearBalanceOf(address(launcher)), 0);

        // Simulate Portal unable to launch (floor moved / paused)
        portal.setForceLaunchRevert(true);
        vm.expectRevert();
        launcher.launch();

        // Wait 24h -> anyone can call abortLaunch()
        vm.warp(launcher.finalizedAt() + 24 hours);
        vm.prank(carol);
        launcher.abortLaunch();

        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Refunding));
        assertEq(usd.balanceOf(address(launcher)), 0, "USD must be rewrapped into cQuote");
        assertEq(_clearBalanceOf(address(launcher)), 1000e6, "launcher holds full rewrapped cQuote");

        vm.prank(alice);
        launcher.refund();
        acl.cleanTransientStorage();

        vm.prank(bob);
        launcher.refund();
        acl.cleanTransientStorage();

        assertEq(_clearBalanceOf(alice), 600e6, "alice restored");
        assertEq(_clearBalanceOf(bob), 400e6, "bob restored");
        assertEq(_clearBalanceOf(address(launcher)), 0, "launcher drained");
    }
}
