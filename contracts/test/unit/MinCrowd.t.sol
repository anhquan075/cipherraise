// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Vm} from "forge-std/Test.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

/// @notice How wallets count towards a minimum crowd (`nonzeroCount`, `minCountedUnit`), the constant FHE trace, and
///         raises that closed on v3.2.0 before their beacon moved to v3.3.0. What a close publishes is in
///         `SealedClose.t.sol`.
contract MinCrowdTest is BaseUnitTest {
    function _createMinCrowd(bytes32 salt, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint16 minContrib)
        internal
        returns (ConfidentialCrowdLauncher)
    {
        RaiseConfig memory cfg = _defaultConfig(salt, minRaise, hardCap, walletCap, 1 days);
        cfg.minContributors = minContrib;
        return _createLauncherWithConfig(cfg);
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
        assertEq(_clear(euint64.unwrap(launcher.nonzeroCount())), 1);
    }

    /// Puts a raise in the state v3.2.0 left it in after `close()`: `CheckingCrowd`, with the count public.
    function _asClosedOnV320(ConfidentialCrowdLauncher launcher) internal {
        vm.warp(launcher.saleDeadline());
        bytes32 slot = bytes32(uint256(4)); // cQuote (20B) + state (1B) + saleDeadline (8B)
        uint256 word = uint256(vm.load(address(launcher), slot));
        assertEq(uint8(word >> 160), uint8(launcher.state()), "state lives where this test writes it");
        word = (word & ~(uint256(0xff) << 160)) | (uint256(5) << 160);
        vm.store(address(launcher), slot, bytes32(word));
        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.CheckingCrowd));
    }

    function test_raiseWaitingForItsCrowdCheckClosesAgainAfterAnUpgrade() public {
        ConfidentialCrowdLauncher launcher = _createMinCrowd(bytes32(uint256(994)), 300e6, 1000e6, 400e6, 3);
        _wrapAndContribute(alice, launcher, 150e6);
        _wrapAndContribute(bob, launcher, 150e6);
        _wrapAndContribute(carol, launcher, 150e6);
        _asClosedOnV320(launcher);

        launcher.close();
        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Closing));
        assertEq(_clearTotalRaised(launcher), 450e6);
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidState.selector);
        launcher.close();
    }

    function test_raiseWaitingForItsCrowdCheckCanStillTimeOutToRefunds() public {
        ConfidentialCrowdLauncher launcher = _createMinCrowd(bytes32(uint256(995)), 300e6, 1000e6, 400e6, 3);
        _wrapAndContribute(alice, launcher, 150e6);
        _asClosedOnV320(launcher);
        vm.warp(block.timestamp + launcher.CLOSE_TIMEOUT());
        launcher.abortStalledClose();
        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Refunding));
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
            if (accesses[i].account == fheConfig.CoprocessorAddress && accesses[i].data.length >= 4) {
                ops = bytes.concat(ops, bytes4(accesses[i].data));
            }
        }
        return keccak256(ops);
    }
}
