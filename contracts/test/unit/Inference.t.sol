// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Vm} from "forge-std/Test.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

/// @notice Behaviour an observer can see must not depend on the amount, where our own code decides it.
///         An observer sees whether a call reverts, which events it emits and what it costs. The limits are applied
///         with encrypted selects, so an accepted and a refused contribution must run the same FHE operations in the
///         same order and emit the same events.
///
///         Why not compare gas: the mock executor stores each plaintext, so a zero result costs a different storage
///         write than a non-zero one (a difference of about 1-10% was measured). Real FHE operations are priced per
///         operation and not per value, so what carries over from the mock to a real network is the operation
///         trace, not the mock's gas. The trace is what these tests compare.
contract InferenceTest is BaseUnitTest {
    address internal dave = address(0xDA0E);
    address internal erin = address(0xE41B);

    struct Trace {
        bytes32 fheOps; // hash of every call the launcher side made into the FHE executor, in order, by selector
        uint256 fheOpCount;
        bytes32 events; // hash of every log's emitter and event signature
        uint256 eventCount;
    }

    function _traceOf(address user, ConfidentialCrowdLauncher launcher, euint64 handle) internal returns (Trace memory t) {
        vm.startStateDiffRecording();
        vm.recordLogs();
        vm.prank(user);
        cQuote.confidentialTransferAndCall(address(launcher), handle, "");
        Vm.AccountAccess[] memory accesses = vm.stopAndReturnStateDiff();
        Vm.Log[] memory logs = vm.getRecordedLogs();
        acl.cleanTransientStorage();

        bytes memory ops;
        for (uint256 i = 0; i < accesses.length; ++i) {
            if (accesses[i].account == address(executor) && accesses[i].data.length >= 4) {
                ops = bytes.concat(ops, bytes4(accesses[i].data));
                t.fheOpCount++;
            }
        }
        t.fheOps = keccak256(ops);

        bytes memory ev;
        for (uint256 i = 0; i < logs.length; ++i) {
            ev = bytes.concat(ev, bytes32(uint256(uint160(logs[i].emitter))), logs[i].topics[0]); // not the other topics: handles differ per call
        }
        t.events = keccak256(ev);
        t.eventCount = logs.length;
    }

    function _traceOfContribution(address user, ConfidentialCrowdLauncher launcher, uint64 amount6Dec)
        internal
        returns (Trace memory)
    {
        return _traceOf(user, launcher, _wrap(user, amount6Dec));
    }

    function _assertSame(Trace memory a, Trace memory b, string memory what) internal pure {
        assertGt(a.fheOpCount, 0, "the trace must contain FHE operations or it proves nothing");
        assertEq(b.fheOpCount, a.fheOpCount, string.concat(what, ": number of FHE operations"));
        assertEq(b.fheOps, a.fheOps, string.concat(what, ": order of FHE operations"));
        assertEq(b.eventCount, a.eventCount, string.concat(what, ": number of events"));
        assertEq(b.events, a.events, string.concat(what, ": events"));
    }

    /// A contribution that is accepted, one refused by the wallet limit and one refused by the hard cap all
    /// complete without a revert and leave the same trace.
    function test_acceptedAndRefusedContributionsLeaveTheSameTrace() public {
        // walletCap 1000e6, hardCap 1000e6: the first wallet takes 800e6 of the hard cap.
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(31)), 500e6, 1000e6, 1000e6, 1 days);
        _wrapAndContribute(alice, launcher, 800e6);

        Trace memory accepted = _traceOfContribution(bob, launcher, 100e6); // fits both limits
        Trace memory overWalletCap = _traceOfContribution(carol, launcher, 1200e6); // above the wallet limit
        Trace memory overHardCap = _traceOfContribution(dave, launcher, 300e6); // 900e6 + 300e6 is over the cap

        _assertSame(accepted, overWalletCap, "wallet-limit refusal");
        _assertSame(accepted, overHardCap, "hard-cap refusal");
    }

    /// A wallet that sends a handle it cannot cover is credited zero without a revert, like the other refusals.
    function test_uncoveredContributionLeavesTheSameTraceAsAnAcceptedOne() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(32)), 500e6, 1000e6, 1000e6, 1 days);
        // The first contributor of a raise starts the encrypted total, which is a public fact about position and not
        // about amount. Compare wallets that are not first.
        _wrapAndContribute(alice, launcher, 100e6);
        Trace memory accepted = _traceOfContribution(erin, launcher, 100e6);

        euint64 handle = _wrap(carol, 200e6);
        vm.prank(carol);
        cQuote.confidentialTransfer(bob, handle); // carol spends it first
        acl.cleanTransientStorage();
        Trace memory uncovered = _traceOf(carol, launcher, handle);

        // The token's own transfer runs the same operations whether or not the balance covers it, so the traces match.
        _assertSame(accepted, uncovered, "uncovered contribution");
        assertEq(launcher.contributorCount(), 3, "the refused wallet is counted like any other: that is already public");
    }

    /// The comparison above can fail: a call that does less must produce a different trace.
    function test_traceDiffersWhenTheCallDoesDifferentWork() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(33)), 500e6, 1000e6, 1000e6, 1 days);
        Trace memory contribution = _traceOfContribution(alice, launcher, 100e6);

        euint64 handle = _wrap(bob, 100e6);
        vm.recordLogs();
        vm.startStateDiffRecording();
        vm.prank(bob);
        cQuote.confidentialTransfer(carol, handle); // a plain transfer: no launcher callback
        Vm.AccountAccess[] memory accesses = vm.stopAndReturnStateDiff();
        acl.cleanTransientStorage();
        uint256 plainOps;
        for (uint256 i = 0; i < accesses.length; ++i) {
            if (accesses[i].account == address(executor) && accesses[i].data.length >= 4) plainOps++;
        }
        assertLt(plainOps, contribution.fheOpCount, "a transfer without the callback runs fewer FHE operations");
    }
}
