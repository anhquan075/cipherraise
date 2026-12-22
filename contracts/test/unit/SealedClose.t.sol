// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

/// @notice `v3.3.0`: `close()` opens one gated value: the total when the raise met its minimum money and its minimum
///         crowd, and zero otherwise. A failed raise never discloses its total, how short it fell, or which minimum
///         it missed. The hard cap limits what enters the pool, and nobody can probe it during the sale.
contract SealedCloseTest is BaseUnitTest {
    function _create(bytes32 salt, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint16 minContrib)
        internal
        returns (ConfidentialCrowdLauncher)
    {
        RaiseConfig memory cfg = _defaultConfig(salt, minRaise, hardCap, walletCap, 1 days);
        cfg.minContributors = minContrib;
        return _createLauncherWithConfig(cfg);
    }

    /// Closes the raise and returns the handle that became public, the running total's handle and the public value.
    function _close(ConfidentialCrowdLauncher launcher)
        internal
        returns (bytes32 opened, bytes32 running, uint64 publicValue)
    {
        running = euint64.unwrap(launcher.totalRaised());
        vm.warp(launcher.saleDeadline());
        launcher.close();
        acl.cleanTransientStorage();
        opened = euint64.unwrap(launcher.totalRaised());
        publicValue = uint64(_clear(opened));
        assertTrue(acl.isAllowedForDecryption(opened), "the gated value is public");
    }

    function _finalize(ConfidentialCrowdLauncher launcher, uint64 value) internal {
        launcher.finalize(value, _proof(euint64.unwrap(launcher.totalRaised())));
        acl.cleanTransientStorage();
    }

    function _finishUnwrap(ConfidentialCrowdLauncher launcher, uint64 value) internal {
        bytes32 id = launcher.unwrapRequestId();
        assertEq(_clear(id), value, "exactly the pool amount is unwrapped");
        cQuote.finalizeUnwrap(id, value, _proof(id));
        acl.cleanTransientStorage();
    }

    function _assertFailedSealed(ConfidentialCrowdLauncher launcher) internal {
        bytes32 countHandle = euint64.unwrap(launcher.nonzeroCount());
        (bytes32 opened, bytes32 running, uint64 publicValue) = _close(launcher);
        assertEq(publicValue, 0, "only a zero is published");
        assertNotEq(opened, running, "the opened handle is not the running total");
        assertFalse(acl.isAllowedForDecryption(running), "the real total stays sealed");
        assertFalse(acl.isAllowedForDecryption(countHandle), "the crowd count stays sealed");

        _finalize(launcher, 0);
        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Refunding));
        assertEq(launcher.revealedTotal(), 0);
        assertEq(launcher.unwrapRequestId(), bytes32(0));
    }

    function _refundAll(ConfidentialCrowdLauncher launcher, address[] memory users) internal {
        for (uint256 i; i < users.length; ++i) {
            vm.prank(users[i]);
            launcher.refund();
            acl.cleanTransientStorage();
        }
        assertEq(_clearBalanceOf(address(launcher)), 0, "every unit went back");
    }

    // ---- what a failed raise publishes ----

    function test_missedMinimumMoneyKeepsTheTotalSealed() public {
        ConfidentialCrowdLauncher launcher = _create(bytes32(uint256(501)), 900e6, 2000e6, 400e6, 0);
        _wrapAndContribute(alice, launcher, 400e6);
        _wrapAndContribute(bob, launcher, 400e6);
        _assertFailedSealed(launcher);
        address[] memory users = new address[](2);
        (users[0], users[1]) = (alice, bob);
        _refundAll(launcher, users);
        assertEq(_clearBalanceOf(alice), 400e6);
        assertEq(_clearBalanceOf(bob), 400e6);
    }

    function test_enoughPeopleButNotEnoughMoneyKeepsTheTotalSealed() public {
        ConfidentialCrowdLauncher launcher = _create(bytes32(uint256(502)), 1200e6, 2000e6, 500e6, 3);
        _wrapAndContribute(alice, launcher, 300e6);
        _wrapAndContribute(bob, launcher, 300e6);
        _wrapAndContribute(carol, launcher, 300e6);
        _assertFailedSealed(launcher);
    }

    function test_enoughMoneyButTooFewPeopleKeepsTheTotalSealed() public {
        ConfidentialCrowdLauncher launcher = _create(bytes32(uint256(503)), 600e6, 2000e6, 500e6, 3);
        _wrapAndContribute(alice, launcher, 500e6);
        _wrapAndContribute(bob, launcher, 500e6);
        _assertFailedSealed(launcher);
    }

    function test_raiseNobodyJoinedRefundsWithoutAStuckState() public {
        _assertFailedSealed(_create(bytes32(uint256(504)), 600e6, 2000e6, 500e6, 3));
        _assertFailedSealed(_create(bytes32(uint256(505)), 600e6, 2000e6, 500e6, 0));
    }

    /// The three failures must look the same from outside: same state, same public value, same events.
    function test_theWayARaiseFailedIsNotObservable() public {
        ConfidentialCrowdLauncher money = _create(bytes32(uint256(506)), 1200e6, 2000e6, 500e6, 3);
        ConfidentialCrowdLauncher crowd = _create(bytes32(uint256(507)), 600e6, 2000e6, 500e6, 3);
        for (uint256 i; i < 3; ++i) {
            address user = i == 0 ? alice : i == 1 ? bob : carol;
            _wrapAndContribute(user, money, 300e6);
            _wrapAndContribute(user, crowd, i == 2 ? 1e6 : 500e6);
        }
        _assertFailedSealed(money);
        _assertFailedSealed(crowd);
        assertEq(uint256(money.state()), uint256(crowd.state()));
        assertEq(money.revealedTotal(), crowd.revealedTotal());
        assertEq(money.crowdFailed(), crowd.crowdFailed());
    }

    function test_stalledCloseKeepsAFailedTotalSealedAndRefunds() public {
        ConfidentialCrowdLauncher launcher = _create(bytes32(uint256(508)), 900e6, 2000e6, 400e6, 0);
        _wrapAndContribute(alice, launcher, 400e6);
        (, bytes32 running,) = _close(launcher);
        vm.warp(launcher.closedAt() + launcher.CLOSE_TIMEOUT());
        launcher.abortStalledClose();
        assertFalse(acl.isAllowedForDecryption(running));
        vm.prank(alice);
        launcher.refund();
        assertEq(_clearBalanceOf(alice), 400e6);
    }

    // ---- what a successful raise publishes ----

    function test_metMinimumsOpenTheTotalInOneStepAndNeverTheCount() public {
        ConfidentialCrowdLauncher launcher = _create(bytes32(uint256(509)), 900e6, 2000e6, 400e6, 3);
        _wrapAndContribute(alice, launcher, 300e6);
        _wrapAndContribute(bob, launcher, 300e6);
        _wrapAndContribute(carol, launcher, 300e6); // exactly the minimum money and the minimum crowd
        bytes32 countHandle = euint64.unwrap(launcher.nonzeroCount());
        (,, uint64 publicValue) = _close(launcher);
        assertEq(publicValue, 900e6);
        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Closing));
        assertFalse(acl.isAllowedForDecryption(countHandle), "the crowd count is never published");
        _finalize(launcher, 900e6);
        _finishUnwrap(launcher, 900e6);
        launcher.launch();
        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Launched));
    }

    function test_oneUnitBelowTheMinimumFails() public {
        ConfidentialCrowdLauncher launcher = _create(bytes32(uint256(510)), 900e6, 2000e6, 900e6, 0);
        _wrapAndContribute(alice, launcher, 900e6 - 1);
        _assertFailedSealed(launcher);
    }

    function test_finalizeRejectsAValueTheKmsDidNotSignForThisHandle() public {
        ConfidentialCrowdLauncher launcher = _create(bytes32(uint256(511)), 900e6, 2000e6, 900e6, 0);
        _wrapAndContribute(alice, launcher, 100e6);
        (bytes32 opened,,) = _close(launcher);
        bytes memory proof = _proof(opened);
        vm.expectRevert();
        launcher.finalize(900e6, proof);
    }

    // ---- constructor / initializer ----

    /// With a small wallet cap the counting unit used to exceed what one wallet may send, so no wallet ever counted
    /// and the raise could only fail.
    function test_countingUnitNeverExceedsTheWalletCap() public {
        // minRaise / (2 * 4) = 125e6 is above the 100e6 wallet cap.
        ConfidentialCrowdLauncher launcher = _create(bytes32(uint256(512)), 1000e6, 2000e6, 100e6, 2);
        assertEq(launcher.minCountedUnit(), 100e6);
        for (uint160 i = 1; i <= 10; ++i) {
            _wrapAndContribute(address(0xF000 + i), launcher, 100e6);
        }
        (,, uint64 publicValue) = _close(launcher);
        assertEq(publicValue, 1000e6, "ten full wallets meet a crowd of two");
    }

    /// The hard cap no longer turns contributions away, so two large wallets cannot lock the rest out.
    function test_largeWalletCapsNoLongerBlockAMinimumCrowd() public {
        ConfidentialCrowdLauncher launcher = _create(bytes32(uint256(513)), 500e6, 1000e6, 500e6, 3);
        _wrapAndContribute(alice, launcher, 500e6);
        _wrapAndContribute(bob, launcher, 500e6);
        _wrapAndContribute(carol, launcher, 500e6);
        (,, uint64 publicValue) = _close(launcher);
        assertEq(publicValue, 1500e6);
    }

    // ---- hard cap and oversubscription ----

    /// A wallet can no longer learn the running total: whether its amount is credited depends on its own limit only.
    function test_probingTheHardCapRevealsNothing() public {
        ConfidentialCrowdLauncher launcher = _create(bytes32(uint256(514)), 200e6, 900e6, 500e6, 0);
        _wrapAndContribute(alice, launcher, 460e6);
        uint256 snap = vm.snapshotState();
        _wrapAndContribute(bob, launcher, 500e6);
        uint256 withAlice = _clearContribution(launcher, bob);
        vm.revertToState(snap);
        _wrapAndContribute(carol, launcher, 500e6);
        _wrapAndContribute(bob, launcher, 500e6);
        assertEq(withAlice, 500e6);
        assertEq(_clearContribution(launcher, bob), withAlice, "bob's result does not depend on anyone else");
    }

    function test_oversubscribedRaisePoolsTheHardCapAndReturnsTheRestProRata() public {
        ConfidentialCrowdLauncher launcher = _create(bytes32(uint256(515)), 500e6, 1000e6, 800e6, 0);
        _wrapAndContribute(alice, launcher, 800e6);
        _wrapAndContribute(bob, launcher, 600e6);
        _wrapAndContribute(carol, launcher, 200e6); // 1600e6 for a 1000e6 pool
        _close(launcher);
        _finalize(launcher, 1600e6);
        assertEq(launcher.revealedTotal(), 1600e6);
        assertEq(launcher.excessUnits(), 600e6);
        _finishUnwrap(launcher, 1000e6);
        launcher.launch();
        acl.cleanTransientStorage();

        uint256 reserved = launcher.reservedUnits();
        address[3] memory users = [alice, bob, carol];
        uint256[3] memory amounts = [uint256(800e6), 600e6, 200e6];
        for (uint256 i; i < 3; ++i) {
            vm.prank(users[i]);
            launcher.claim();
            acl.cleanTransientStorage();
            assertEq(_clearBalanceOf(users[i]), amounts[i] * 600e6 / 1600e6, "same fraction back");
            assertEq(_clearShareBalanceOf(launcher, users[i]), amounts[i] * reserved / 1600e6, "same fraction in");
        }
        assertEq(_clearBalanceOf(address(launcher)), 0);
    }

    function test_oversubscribedClaimToSendsSharesAndExcessToTheRecipient() public {
        ConfidentialCrowdLauncher launcher = _create(bytes32(uint256(516)), 500e6, 500e6, 500e6, 0);
        _wrapAndContribute(alice, launcher, 500e6);
        _wrapAndContribute(bob, launcher, 500e6);
        _close(launcher);
        _finalize(launcher, 1000e6);
        _finishUnwrap(launcher, 500e6);
        launcher.launch();
        acl.cleanTransientStorage();
        address fresh = address(0xF4E5);
        vm.prank(alice);
        launcher.claimTo(fresh);
        assertEq(_clearBalanceOf(fresh), 250e6);
        assertGt(_clearShareBalanceOf(launcher, fresh), 0);
    }

    function test_abortedOversubscribedRaiseRefundsEveryoneInFull() public {
        ConfidentialCrowdLauncher launcher = _create(bytes32(uint256(517)), 500e6, 1000e6, 800e6, 0);
        _wrapAndContribute(alice, launcher, 800e6);
        _wrapAndContribute(bob, launcher, 700e6);
        _close(launcher);
        _finalize(launcher, 1500e6);
        _finishUnwrap(launcher, 1000e6);
        vm.warp(launcher.finalizedAt() + launcher.ABORT_LAUNCH_DELAY());
        launcher.abortLaunch();
        acl.cleanTransientStorage();
        address[] memory users = new address[](2);
        (users[0], users[1]) = (alice, bob);
        _refundAll(launcher, users);
        assertEq(_clearBalanceOf(alice), 800e6);
        assertEq(_clearBalanceOf(bob), 700e6);
    }

    function test_exactlyTheHardCapHasNoExcess() public {
        ConfidentialCrowdLauncher launcher = _create(bytes32(uint256(518)), 500e6, 1000e6, 500e6, 0);
        _wrapAndContribute(alice, launcher, 500e6);
        _wrapAndContribute(bob, launcher, 500e6);
        _close(launcher);
        _finalize(launcher, 1000e6);
        assertEq(launcher.excessUnits(), 0);
        _finishUnwrap(launcher, 1000e6);
        launcher.launch();
    }

    function test_reportsItsVersion() public {
        assertEq(_create(bytes32(uint256(519)), 1, 1, 1, 0).version(), "v3.3.0");
    }
}
