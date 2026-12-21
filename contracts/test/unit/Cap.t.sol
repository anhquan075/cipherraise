// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

contract CapTest is BaseUnitTest {
    function test_upgradedRaiseAcceptsAndRejectsContributionsWithoutCachedZero() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(16)), 200e6, 1000e6, 500e6, 1 days);
        _wrapAndContribute(alice, launcher, 300e6);
        // Existing proxies never initialized the first reserved slot used for eZero.
        bytes32 slot = bytes32(uint256(34));
        assertNotEq(vm.load(address(launcher), slot), bytes32(0));
        vm.store(address(launcher), slot, bytes32(0));
        _wrapAndContribute(alice, launcher, 200e6 + 1);
        _wrapAndContribute(bob, launcher, 500e6 + 1);
        assertEq(_clearContribution(launcher, alice), 300e6);
        assertEq(_clearContribution(launcher, bob), 0);
        assertEq(_clearTotalRaised(launcher), 300e6);
        _wrapAndContribute(alice, launcher, 200e6);
        assertEq(_clearContribution(launcher, alice), 500e6);
        assertEq(_clearTotalRaised(launcher), 500e6);
    }

    function test_exactWalletCapAccepted_andOneUnitOverSilentlyRefunded() public {
        // minRaise = 200, hardCap = 1000, walletCap = 500
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(10)), 200e6, 1000e6, 500e6, 1 days);

        // 1. Exact walletCap (500e6) succeeds
        _wrapAndContribute(alice, launcher, 500e6);
        assertEq(_clearContribution(launcher, alice), 500e6);
        assertEq(_clearTotalRaised(launcher), 500e6);
        assertEq(_clearBalanceOf(alice), 0);

        // 2. +1 unit over walletCap on bob (500e6 + 1) does NOT revert and silently returns funds
        _wrapAndContribute(bob, launcher, 500e6 + 1);
        assertEq(_clearContribution(launcher, bob), 0, "over-cap contribution must credit 0");
        assertEq(_clearTotalRaised(launcher), 500e6, "totalRaised must remain unchanged");
        assertEq(_clearBalanceOf(bob), 500e6 + 1, "sender must receive full refund");
        assertEq(_clearBalanceOf(address(launcher)), 500e6);
    }

    function test_cumulativeContributionsCrossingWalletCapRejectedSilently() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(11)), 200e6, 1000e6, 500e6, 1 days);

        _wrapAndContribute(alice, launcher, 300e6);
        assertEq(_clearContribution(launcher, alice), 300e6);

        // Second contribution of 250e6 -> cumulative 550e6 > 500e6 -> silently refunded
        _wrapAndContribute(alice, launcher, 250e6);
        assertEq(_clearContribution(launcher, alice), 300e6);
        assertEq(_clearTotalRaised(launcher), 300e6);
        assertEq(_clearBalanceOf(alice), 250e6);

        // Valid 200e6 fits exactly up to 500e6
        _wrapAndContribute(alice, launcher, 200e6);
        assertEq(_clearContribution(launcher, alice), 500e6);
        assertEq(_clearTotalRaised(launcher), 500e6);
        assertEq(_clearBalanceOf(alice), 250e6);
    }

    function test_hardCapEnforcedAcrossMultipleWallets() public {
        // hardCap = 900e6, walletCap = 500e6
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(12)), 200e6, 900e6, 500e6, 1 days);

        _wrapAndContribute(alice, launcher, 500e6);
        // Bob tries 500e6 (within walletCap, but 500 + 500 = 1000 > hardCap 900) -> rejected silently
        _wrapAndContribute(bob, launcher, 500e6);
        assertEq(_clearContribution(launcher, bob), 0);
        assertEq(_clearTotalRaised(launcher), 500e6);
        assertEq(_clearBalanceOf(bob), 500e6);

        // Carol sends 400e6 -> hits exact 900e6 hardCap -> accepted!
        _wrapAndContribute(carol, launcher, 400e6);
        assertEq(_clearContribution(launcher, carol), 400e6);
        assertEq(_clearTotalRaised(launcher), 900e6);
        assertEq(_clearBalanceOf(carol), 0);
    }

    /// @notice Demonstrates the hard-cap oracle described in docs/limits.md.
    /// @dev A contributor can decrypt its own contribution, and a refused contribution leaves it unchanged. Within one
    ///      wallet limit of the hard cap, whether an amount fits tells the contributor how much room is left, and the
    ///      hard cap is public, so the running total follows. The prober here is never granted access to `totalRaised`.
    function test_hardCapIsAnOracle_refusedProbesRevealTheRunningTotal() public {
        // hardCap = 900e6, walletCap = 500e6
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(13)), 200e6, 900e6, 500e6, 1 days);

        _wrapAndContribute(alice, launcher, 460e6); // the amount bob must not be able to learn

        assertFalse(FHE.isAllowed(launcher.totalRaised(), bob), "bob has no right to read the running total");

        // Bob probes downward from his wallet limit. Each refused probe costs only gas and leaves his own
        // (decryptable) contribution at zero; the first probe that fits is credited.
        uint256 recoveredTotal;
        for (uint64 probe = 500e6; probe >= 1e6; probe -= 1e6) {
            _wrapAndContribute(bob, launcher, probe);
            if (_clearContribution(launcher, bob) != 0) {
                recoveredTotal = 900e6 - probe; // public hard cap minus the room the probe just proved
                break;
            }
        }
        assertEq(recoveredTotal, 460e6, "probing recovered alice's contribution from bob's own results");
    }

    function test_uint64OverflowWrapAroundRejectedSilently() public {
        // 1. Full ERC7984 boundary: cap near type(uint64).max while total supply stays within uint64.max
        uint64 largeCap = type(uint64).max - 10;
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(13)), 1e6, largeCap, largeCap, 1 days);

        uint64 partA = 10_000_000_000_000_000_000; // 1e19
        uint64 partB = 8_446_744_073_709_551_615; // partA + partB == type(uint64).max > largeCap
        _wrapAndContribute(alice, launcher, partA);
        _wrapAndContribute(bob, launcher, partB);

        assertEq(_clearContribution(launcher, alice), partA);
        assertEq(_clearContribution(launcher, bob), 0, "sum reaching 2^64-1 > hardCap must be rejected");
        assertEq(_clearTotalRaised(launcher), partA);
        assertEq(_clearBalanceOf(bob), partB, "bob must keep full refunded cQuote");

        // 2. Direct modular 2^64 wrap-around PoC via callback (`[C-1]` regression):
        //    1e19 + 1e19 == 2e19, which wraps mod 2^64 to ~1.553e18 < (1e19 + 10)
        ConfidentialCrowdLauncher launcherWrap =
            _createLauncher(bytes32(uint256(14)), 1e6, partA + 10, partA + 10, 1 days);

        vm.startPrank(address(cQuote));
        euint64 h1 = FHE.asEuint64(partA);
        FHE.allowTransient(h1, address(launcherWrap));
        ebool ok1 = launcherWrap.onConfidentialTransferReceived(alice, alice, h1, "");
        vm.stopPrank();
        assertEq(executor.clearValue(ebool.unwrap(ok1)), 1, "first 1e19 fits within cap");
        acl.cleanTransientStorage();

        vm.startPrank(address(cQuote));
        euint64 h2 = FHE.asEuint64(partA);
        FHE.allowTransient(h2, address(launcherWrap));
        ebool ok2 = launcherWrap.onConfidentialTransferReceived(alice, alice, h2, "");
        vm.stopPrank();
        assertEq(executor.clearValue(ebool.unwrap(ok2)), 0, "modular 2^64 wrap-around must return ok=false");
        acl.cleanTransientStorage();

        assertEq(_clearContribution(launcherWrap, alice), partA, "overflowed contribution must not be credited");
        assertEq(_clearTotalRaised(launcherWrap), partA, "totalRaised must not wrap");
    }
}
