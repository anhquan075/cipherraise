// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {CancellableConfidentialQuoteToken} from "src/quote/CancellableConfidentialQuoteToken.sol";
import {Erc20QuoteAdapter} from "src/quote/Erc20QuoteAdapter.sol";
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

        // After 24h, before finalizeUnwrap -> reverts on non-cancellable legacy wrapper
        vm.warp(launcher.finalizedAt() + 24 hours);
        vm.expectRevert();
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

    function test_abortLaunchCancelsStalledUnwrapAndRefundsWithCancellableWrapper() public {
        CancellableConfidentialQuoteToken cancellable = new CancellableConfidentialQuoteToken(
            "Cancellable cUSD", "ccUSD", "", IERC20(address(usd)), fheConfig
        );
        Erc20QuoteAdapter cAdapter = new Erc20QuoteAdapter(address(usd), address(cancellable));
        vm.prank(guardian);
        factory.setQuoteAdapterAllowed(address(cAdapter), true);

        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(2003)), 500e6, 2000e6, 1000e6, 1 days);
        cfg.quoteAdapter = address(cAdapter);
        ConfidentialCrowdLauncher launcher = _createLauncherWithConfig(cfg);

        uint256 raw = uint256(600e6) * RATE;
        usd.mint(alice, raw);
        vm.startPrank(alice);
        usd.approve(address(cancellable), raw);
        euint64 wrapped = cancellable.wrap(alice, raw);
        cancellable.confidentialTransferAndCall(address(launcher), wrapped, "");
        vm.stopPrank();
        acl.cleanTransientStorage();

        vm.warp(launcher.saleDeadline());
        launcher.close();
        bytes memory closeProof = kms.signDecryptionProof(
            vm, KMS_SIGNER_PK, euint64.unwrap(launcher.totalRaised()), 600e6
        );
        launcher.finalize(600e6, closeProof);
        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Unwrapping));

        // KMS never completes finalizeUnwrap -> after 24h abortLaunch() cancels unwrap & restores cQuote.
        vm.warp(launcher.finalizedAt() + 24 hours);
        vm.prank(carol);
        launcher.abortLaunch();
        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Refunding));
        assertTrue(cancellable.unwrapCancelled(launcher.unwrapRequestId()));

        vm.prank(alice);
        launcher.refund();
        assertEq(executor.clearValue(euint64.unwrap(cancellable.confidentialBalanceOf(alice))), 600e6);
    }
}
