// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Vm} from "forge-std/Test.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

/// @notice Tests for `v3.2.0` MinCrowd (`nonzeroCount`, `minCountedUnit`, `CheckingCrowd = 5`,
///         `confirmCrowd`, 2-whale griefing prevention, `abortStalledClose`, and constant FHE trace).
contract MinCrowdTest is BaseUnitTest {
    function _createMinCrowd(bytes32 salt, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint16 minContrib)
        internal
        returns (ConfidentialCrowdLauncher)
    {
        RaiseConfig memory cfg = _defaultConfig(salt, minRaise, hardCap, walletCap, 1 days);
        cfg.minContributors = minContrib;
        return _createLauncherWithConfig(cfg);
    }

    function test_rejectsTwoWhaleGriefingConfig() public {
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(991)), 500e6, 1000e6, 500e6, 1 days);
        cfg.minContributors = 3; // (3 - 1) * 500 == 1000 >= hardCap -> must revert!
        uint256 fee = portal.SALT_LOCK_FEE();
        vm.prank(creator);
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidCaps.selector);
        portal.newLauncher{value: fee}(address(factory), abi.encode(cfg));
    }

    function test_belowMinContributorsSealsTotalAndRefunds() public {
        // minRaise 900, hardCap 1000, walletCap 400, minContributors 3 -> minCountedUnit = 900/(3*4) = 75e6
        ConfidentialCrowdLauncher launcher = _createMinCrowd(bytes32(uint256(992)), 900e6, 1000e6, 400e6, 3);
        assertEq(launcher.minCountedUnit(), 75e6);

        _wrapAndContribute(alice, launcher, 400e6);
        _wrapAndContribute(bob, launcher, 400e6);

        vm.warp(launcher.saleDeadline());
        launcher.close();
        assertEq(uint256(launcher.state()), 5, "CheckingCrowd == 5");
        assertFalse(acl.isAllowedForDecryption(euint64.unwrap(launcher.totalRaised())), "totalRaised stays sealed");

        bytes32 countHandle = euint64.unwrap(launcher.nonzeroCount());
        assertEq(executor.clearValue(countHandle), 2);
        bytes memory proof = kms.signDecryptionProof(vm, KMS_SIGNER_PK, countHandle, 2);
        launcher.confirmCrowd(2, proof);

        assertTrue(launcher.crowdFailed());
        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Refunding));
        assertFalse(acl.isAllowedForDecryption(euint64.unwrap(launcher.totalRaised())), "totalRaised remains sealed");

        vm.prank(alice);
        launcher.refund();
        assertEq(_clearBalanceOf(alice), 400e6);
        vm.prank(bob);
        launcher.refund();
        assertEq(_clearBalanceOf(bob), 400e6);
    }

    function test_dustSybilsAndRepeatDepositsDoNotBypassMinContributors() public {
        ConfidentialCrowdLauncher launcher = _createMinCrowd(bytes32(uint256(993)), 900e6, 1000e6, 400e6, 3);
        // Alice crosses minCountedUnit (75e6) across two calls -> counts as 1.
        _wrapAndContribute(alice, launcher, 40e6);
        _wrapAndContribute(alice, launcher, 40e6);

        // Four dust wallets below minCountedUnit (75e6) -> count as 0.
        address[4] memory dusts = [address(0xD1), address(0xD2), address(0xD3), address(0xD4)];
        for (uint256 i; i < dusts.length; ++i) {
            _wrapAndContribute(dusts[i], launcher, 1e6);
        }
        assertEq(executor.clearValue(euint64.unwrap(launcher.nonzeroCount())), 1);
    }

    function test_confirmCrowdPassResetsClosedAtAndOpensTotal() public {
        ConfidentialCrowdLauncher launcher = _createMinCrowd(bytes32(uint256(994)), 300e6, 1000e6, 400e6, 3);
        _wrapAndContribute(alice, launcher, 150e6);
        _wrapAndContribute(bob, launcher, 150e6);
        _wrapAndContribute(carol, launcher, 150e6);

        vm.warp(launcher.saleDeadline());
        launcher.close();
        uint64 firstClosedAt = launcher.closedAt();

        // Advance almost to timeout, then confirmCrowd must reset closedAt so immediate abort reverts.
        vm.warp(firstClosedAt + launcher.CLOSE_TIMEOUT() - 10);
        bytes32 countHandle = euint64.unwrap(launcher.nonzeroCount());
        bytes memory proof = kms.signDecryptionProof(vm, KMS_SIGNER_PK, countHandle, 3);
        launcher.confirmCrowd(3, proof);

        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Closing));
        assertEq(launcher.closedAt(), uint64(block.timestamp));
        assertTrue(acl.isAllowedForDecryption(euint64.unwrap(launcher.totalRaised())));

        vm.expectRevert(ConfidentialCrowdLauncher.CloseNotTimedOut.selector);
        launcher.abortStalledClose();
    }

    function test_checkingCrowdAbortStalledCloseTransitionsToRefunding() public {
        ConfidentialCrowdLauncher launcher = _createMinCrowd(bytes32(uint256(995)), 300e6, 1000e6, 400e6, 3);
        _wrapAndContribute(alice, launcher, 150e6);

        vm.warp(launcher.saleDeadline());
        launcher.close();
        assertEq(uint256(launcher.state()), 5);

        vm.warp(launcher.closedAt() + launcher.CLOSE_TIMEOUT());
        launcher.abortStalledClose();
        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Refunding));
        assertFalse(launcher.crowdFailed(), "timeout abort is distinct from crowdFailed");
    }

    function test_constantFheTraceWithMinContributorsEnabled() public {
        ConfidentialCrowdLauncher launcher = _createMinCrowd(bytes32(uint256(996)), 300e6, 1000e6, 400e6, 3);
        _wrapAndContribute(alice, launcher, 400e6);

        bytes32 opsAccepted = _opsHash(bob, launcher, 100e6);
        bytes32 opsDust = _opsHash(carol, launcher, 1);
        bytes32 opsRefused = _opsHash(address(0xD9), launcher, 900e6);

        assertEq(opsDust, opsAccepted, "dust trace matches accepted");
        assertEq(opsRefused, opsAccepted, "refused trace matches accepted");
    }

    function _opsHash(address user, ConfidentialCrowdLauncher launcher, uint64 amt) private returns (bytes32) {
        euint64 h = _wrap(user, amt);
        vm.startStateDiffRecording();
        vm.prank(user);
        cQuote.confidentialTransferAndCall(address(launcher), h, "");
        Vm.AccountAccess[] memory accesses = vm.stopAndReturnStateDiff();
        acl.cleanTransientStorage();
        bytes memory ops;
        for (uint256 i; i < accesses.length; ++i) {
            if (accesses[i].account == address(executor) && accesses[i].data.length >= 4) {
                ops = bytes.concat(ops, bytes4(accesses[i].data));
            }
        }
        return keccak256(ops);
    }
}
