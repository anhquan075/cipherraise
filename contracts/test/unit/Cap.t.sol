// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

/// Runs as the sealed token, which passes a new ciphertext to the launcher in the same transaction. No real transfer can
/// reach the total this test needs, because the token's own supply is capped below it.
contract CallbackAsQuote {
    function send(ConfidentialCrowdLauncher launcher, address user, uint64 amount) external returns (ebool ok) {
        euint64 handle = FHE.asEuint64(amount);
        FHE.allowTransient(handle, address(launcher));
        ok = launcher.onConfidentialTransferReceived(user, user, handle, "");
    }
}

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

    /// The largest amounts the wrapper can hold add up exactly; they never wrap past 2^64.
    function test_contributionsUpToTheWrapperCeilingNeverWrap() public {
        uint64 cap = type(uint64).max;
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(13)), 1e6, cap, cap, 1 days);
        uint64 partA = 10_000_000_000_000_000_000;
        uint64 partB = cap - partA;
        _wrapAndContribute(alice, launcher, partA);
        _wrapAndContribute(bob, launcher, partB);
        assertEq(_clearTotalRaised(launcher), cap);

        // One unit more cannot exist: the wrapper refuses to mint it, which is what keeps the total from wrapping.
        _mintUsd(carol, RATE);
        vm.startPrank(carol);
        usd.approve(address(cQuote), RATE);
        vm.expectRevert();
        cQuote.wrap(carol, RATE);
        vm.stopPrank();
    }

    /// A wallet's own running amount cannot wrap past its cap either (regression for an early finding).
    function test_uint64WrapAroundOfOneWalletIsRejectedSilently() public {
        uint64 part = 10_000_000_000_000_000_000;
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(14)), 1e6, part + 10, part + 10, 1 days);
        assertEq(_callback(launcher, alice, part), 1, "first 1e19 fits within the cap");
        assertEq(_callback(launcher, alice, part), 0, "2e19 wraps mod 2^64 and must return ok=false");
        assertEq(_clearContribution(launcher, alice), part);
        assertEq(_clearTotalRaised(launcher), part);
    }

    function _callback(ConfidentialCrowdLauncher launcher, address user, uint64 amount) private returns (uint256 ok) {
        bytes memory quoteCode = address(cQuote).code;
        vm.etch(address(cQuote), type(CallbackAsQuote).runtimeCode);
        ok = _clear(ebool.unwrap(CallbackAsQuote(address(cQuote)).send(launcher, user, amount)));
        vm.etch(address(cQuote), quoteCode);
        acl.cleanTransientStorage();
    }
}
