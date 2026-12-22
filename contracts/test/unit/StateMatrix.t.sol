// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {CancellableConfidentialQuoteToken} from "src/quote/CancellableConfidentialQuoteToken.sol";
import {Erc20QuoteAdapter} from "src/quote/Erc20QuoteAdapter.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

/// @notice Every state-changing entry point tried in every state, with every deadline already passed, plus the orders
///         of events that race each other.
contract StateMatrixTest is BaseUnitTest {
    uint256 private constant STATE_SLOT = 4;

    function _state(ConfidentialCrowdLauncher launcher) private view returns (uint8) {
        return uint8(launcher.state());
    }

    function _calls() private view returns (string[8] memory names, bytes[8] memory data) {
        names = ["close", "finalize", "launch", "abortLaunch", "abortStalledClose", "claim", "claimTo", "refund"];
        data[0] = abi.encodeCall(ConfidentialCrowdLauncher.close, ());
        data[2] = abi.encodeCall(ConfidentialCrowdLauncher.launch, ());
        data[3] = abi.encodeCall(ConfidentialCrowdLauncher.abortLaunch, ());
        data[4] = abi.encodeCall(ConfidentialCrowdLauncher.abortStalledClose, ());
        data[5] = abi.encodeCall(ConfidentialCrowdLauncher.claim, ());
        data[6] = abi.encodeCall(ConfidentialCrowdLauncher.claimTo, (bob));
        data[7] = abi.encodeCall(ConfidentialCrowdLauncher.refund, ());
    }

    /// @param allowed One letter per call in `_calls` order: `y` must work, `n` must revert and change nothing.
    function _check(
        ConfidentialCrowdLauncher launcher,
        string memory label,
        string memory allowed,
        bytes memory finalize_
    ) private {
        (string[8] memory names, bytes[8] memory data) = _calls();
        data[1] = finalize_;
        for (uint256 i; i < 8; ++i) {
            uint256 snap = vm.snapshotState();
            uint8 before = _state(launcher);
            vm.prank(alice);
            (bool ok,) = address(launcher).call(data[i]);
            assertEq(ok, bytes(allowed)[i] == "y", string.concat(label, ": ", names[i]));
            if (!ok) assertEq(_state(launcher), before);
            vm.revertToState(snap);
        }
    }

    function _started(uint256 seed) private returns (ConfidentialCrowdLauncher launcher) {
        launcher = _createLauncher(bytes32(seed), 300e6, 1000e6, 600e6, 1 days);
        _wrapAndContribute(alice, launcher, 400e6);
    }

    function test_everyCallInEveryState() public {
        ConfidentialCrowdLauncher launcher = _started(7001);
        bytes memory junk = abi.encodeCall(ConfidentialCrowdLauncher.finalize, (400e6, hex"00"));
        _check(launcher, "Open, sale running", "nnnnnnnn", junk);

        vm.warp(launcher.saleDeadline() + 30 days);
        _check(launcher, "Open, sale over", "ynnnnnnn", junk);

        launcher.close();
        bytes memory good =
            abi.encodeCall(ConfidentialCrowdLauncher.finalize, (400e6, _proof(euint64.unwrap(launcher.totalRaised()))));
        vm.warp(block.timestamp + 30 days);
        _check(launcher, "Closing", "nynnynnn", good);

        (bool ok,) = address(launcher).call(good);
        assertTrue(ok);
        vm.warp(block.timestamp + 30 days);
        bytes32 id = launcher.unwrapRequestId();
        // The plain wrapper cannot cancel an unwrap, so before the money arrives nothing can move but the key service.
        _check(launcher, "Unwrapping, money not here", "nnnnnnnn", good);
        cQuote.finalizeUnwrap(id, 400e6, _proof(id));
        _check(launcher, "Unwrapping, money here", "nnyynnnn", good);

        uint256 fork = vm.snapshotState();
        launcher.launch();
        _check(launcher, "Launched", "nnnnnyyn", good);
        vm.revertToState(fork);
        launcher.abortLaunch();
        _check(launcher, "Refunding", "nnnnnnny", good);
    }

    function test_noContributionIsTakenOnceTheSaleIsOver() public {
        ConfidentialCrowdLauncher launcher = _started(7002);
        euint64 wrapped = _wrap(bob, 50e6);
        vm.warp(launcher.saleDeadline());
        vm.prank(bob);
        vm.expectRevert(ConfidentialCrowdLauncher.SaleClosed.selector);
        cQuote.confidentialTransferAndCall(address(launcher), wrapped, "");
    }

    /// After 7 days both exits of `Closing` are open. Whichever comes first wins and the other then fails.
    function test_lateFinalizeAndTheTimeoutRaceButNeverBothHappen() public {
        ConfidentialCrowdLauncher launcher = _started(7003);
        vm.warp(launcher.saleDeadline());
        launcher.close();
        bytes memory proof = _proof(euint64.unwrap(launcher.totalRaised()));
        vm.warp(launcher.closedAt() + launcher.CLOSE_TIMEOUT());

        uint256 fork = vm.snapshotState();
        launcher.finalize(400e6, proof);
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidState.selector);
        launcher.abortStalledClose();
        vm.revertToState(fork);

        launcher.abortStalledClose();
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidState.selector);
        launcher.finalize(400e6, proof);
        acl.cleanTransientStorage();
        vm.prank(alice);
        launcher.refund();
        assertEq(_clearBalanceOf(alice), 400e6);
    }

    /// A gift the size of the pool lets the raise move before the key service answers. Nobody loses by it: the raise
    /// launches or refunds in full with the gift, and what arrives later stays in the launcher.
    function test_aGiftDuringTheUnwrapCannotTakeAnyonesMoney() public {
        ConfidentialCrowdLauncher launcher = _started(7004);
        vm.warp(launcher.saleDeadline());
        launcher.close();
        launcher.finalize(400e6, _proof(euint64.unwrap(launcher.totalRaised())));
        _mintUsd(carol, 400e6 * RATE);
        vm.prank(carol);
        usd.transfer(address(launcher), 400e6 * RATE);

        vm.warp(launcher.finalizedAt() + 24 hours);
        launcher.abortLaunch();
        acl.cleanTransientStorage();
        vm.prank(alice);
        launcher.refund();
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(alice), 400e6, "alice is whole");

        bytes32 id = launcher.unwrapRequestId();
        cQuote.finalizeUnwrap(id, 400e6, _proof(id)); // late, and harmless
        assertEq(_clearBalanceOf(alice), 400e6);
        vm.prank(alice);
        vm.expectRevert(ConfidentialCrowdLauncher.AlreadyRefunded.selector);
        launcher.refund();
    }

    function test_anUnwrapCancelledByAnAbortCannotBeFinishedLater() public {
        CancellableConfidentialQuoteToken cancellable =
            new CancellableConfidentialQuoteToken("Cancellable cUSD", "ccUSD", "", IERC20(address(usd)), fheConfig);
        Erc20QuoteAdapter cAdapter = new Erc20QuoteAdapter(address(usd), address(cancellable));
        vm.prank(guardian);
        factory.setQuoteAdapterAllowed(address(cAdapter), true);
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(7005)), 300e6, 1000e6, 600e6, 1 days);
        cfg.quoteAdapter = address(cAdapter);
        ConfidentialCrowdLauncher launcher = _createLauncherWithConfig(cfg);

        _mintUsd(alice, 400e6 * RATE);
        vm.startPrank(alice);
        usd.approve(address(cancellable), 400e6 * RATE);
        euint64 wrapped = cancellable.wrap(alice, 400e6 * RATE);
        cancellable.confidentialTransferAndCall(address(launcher), wrapped, "");
        vm.stopPrank();
        acl.cleanTransientStorage();

        vm.warp(launcher.saleDeadline());
        launcher.close();
        launcher.finalize(400e6, _proof(euint64.unwrap(launcher.totalRaised())));
        bytes32 id = launcher.unwrapRequestId();
        bytes memory unwrapProof = _proof(id);
        vm.warp(launcher.finalizedAt() + 24 hours);
        launcher.abortLaunch();
        acl.cleanTransientStorage();

        vm.expectRevert();
        cancellable.finalizeUnwrap(id, 400e6, unwrapProof);
        vm.prank(alice);
        launcher.refund();
        acl.cleanTransientStorage();
        assertEq(_clear(euint64.unwrap(cancellable.confidentialBalanceOf(alice))), 400e6);
        assertEq(usd.balanceOf(address(cancellable)), 400e6 * RATE, "still fully backed");
    }

    /// Raises opened before v3.2.0 never stored an encrypted zero. Refunds must work for them after an upgrade.
    function test_refundWorksOnAnUpgradedRaiseWithoutAStoredZero() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(7006)), 500e6, 1000e6, 600e6, 1 days);
        _wrapAndContribute(alice, launcher, 400e6);
        vm.store(address(launcher), bytes32(uint256(34)), bytes32(0));
        vm.warp(launcher.saleDeadline());
        launcher.close();
        acl.cleanTransientStorage();
        launcher.finalize(0, _proof(euint64.unwrap(launcher.totalRaised())));
        vm.prank(alice);
        launcher.refund();
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(alice), 400e6);
    }

    /// The Guardian withdraws a quote while a raise is running: the launch waits, and the money is never trapped.
    function test_aQuoteDisabledMidRaiseStillRefunds() public {
        ConfidentialCrowdLauncher launcher = _started(7007);
        vm.startPrank(guardian);
        factory.setQuoteAdapterAllowed(address(adapter), false);
        vaultFactory.setQuoteAdapter(address(adapter), false);
        vm.stopPrank();
        _finalizeAndUnwrap(launcher, 400e6);
        acl.cleanTransientStorage();
        vm.expectRevert();
        launcher.launch();
        vm.warp(launcher.finalizedAt() + 24 hours);
        launcher.abortLaunch();
        acl.cleanTransientStorage();
        vm.prank(alice);
        launcher.refund();
        assertEq(_clearBalanceOf(alice), 400e6);
    }

    /// Below Flap's live floor the launch cannot happen, and the way out is a full refund.
    function test_aRaiseBelowFlapsFloorRefundsInFull() public {
        ConfidentialCrowdLauncher launcher = _started(7008);
        _finalizeAndUnwrap(launcher, 400e6);
        _setFloorMultiplier(10_000);
        acl.cleanTransientStorage();
        vm.expectRevert();
        launcher.launch();
        vm.warp(launcher.finalizedAt() + 24 hours);
        launcher.abortLaunch();
        acl.cleanTransientStorage();
        vm.prank(alice);
        launcher.refund();
        assertEq(_clearBalanceOf(alice), 400e6);
    }

    /// A transfer that does not call the launcher is not a contribution. The money is not credited and nobody can
    /// return it, so the app never offers one. This pins the behaviour the docs warn about.
    function test_aPlainTransferIsNotAContribution() public {
        ConfidentialCrowdLauncher launcher = _started(7009);
        euint64 wrapped = _wrap(bob, 100e6);
        vm.prank(bob);
        cQuote.confidentialTransfer(address(launcher), wrapped);
        acl.cleanTransientStorage();
        assertFalse(launcher.hasContributed(bob));
        assertEq(_clearTotalRaised(launcher), 400e6);
    }
}
