// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

contract FuzzAndInvariantTest is BaseUnitTest {
    function testFuzz_contributionsNeverExceedCapsOrOverflow(
        uint64 walletCap_,
        uint64 hardCap_,
        uint64 a1,
        uint64 a2,
        uint64 b1
    ) public {
        // Bound caps & deposit sums within ERC7984 totalSupply ceiling (type(uint64).max) while still
        // exercising huge 6-decimal amounts up to ~6e18 per deposit.
        walletCap_ = uint64(bound(walletCap_, 1, type(uint64).max / 4));
        hardCap_ = uint64(bound(hardCap_, walletCap_, type(uint64).max / 4));
        a1 = uint64(bound(a1, 1, type(uint64).max / 4));
        a2 = uint64(bound(a2, 1, type(uint64).max / 4));
        b1 = uint64(bound(b1, 1, type(uint64).max / 4));

        ConfidentialCrowdLauncher launcher =
            _createLauncher(bytes32(uint256(9001)), 1, hardCap_, walletCap_, 1 days);

        _wrapAndContribute(alice, launcher, a1);
        _wrapAndContribute(alice, launcher, a2);
        _wrapAndContribute(bob, launcher, b1);

        uint256 aliceContrib = _clearContribution(launcher, alice);
        uint256 bobContrib = _clearContribution(launcher, bob);
        uint256 total = _clearTotalRaised(launcher);
        uint256 launcherBal = _clearBalanceOf(address(launcher));
        uint256 aliceBal = _clearBalanceOf(alice);
        uint256 bobBal = _clearBalanceOf(bob);

        assertLe(aliceContrib, walletCap_, "alice exceeds walletCap");
        assertLe(bobContrib, walletCap_, "bob exceeds walletCap");
        assertLe(total, hardCap_, "total exceeds hardCap");
        assertEq(aliceContrib + bobContrib, total, "sum of contributions != totalRaised");
        assertEq(launcherBal, total, "launcher cQuote balance != totalRaised");
        assertEq(aliceBal + aliceContrib, uint256(a1) + uint256(a2), "alice conservation violated");
        assertEq(bobBal + bobContrib, uint256(b1), "bob conservation violated");
    }

    function testFuzz_refundRestoresExactBalances(uint64 a, uint64 b) public {
        a = uint64(bound(a, 1, 1_000_000e6));
        b = uint64(bound(b, 1, 1_000_000e6));
        uint64 minRaise = uint64(uint256(a) + uint256(b) + 1);
        uint64 hardCap = minRaise + 100e6;

        ConfidentialCrowdLauncher launcher =
            _createLauncher(bytes32(uint256(9002)), minRaise, hardCap, hardCap, 1 days);

        _wrapAndContribute(alice, launcher, a);
        _wrapAndContribute(bob, launcher, b);

        vm.warp(block.timestamp + 1 days);
        launcher.close();
        uint64 sum = uint64(uint256(a) + uint256(b));
        bytes memory proof = kms.signDecryptionProof(vm, KMS_SIGNER_PK, euint64.unwrap(launcher.totalRaised()), sum);
        launcher.finalize(sum, proof);

        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Refunding));

        vm.prank(alice);
        launcher.refund();
        acl.cleanTransientStorage();

        vm.prank(bob);
        launcher.refund();
        acl.cleanTransientStorage();

        assertEq(_clearBalanceOf(alice), a, "alice refund mismatch");
        assertEq(_clearBalanceOf(bob), b, "bob refund mismatch");
        assertEq(_clearBalanceOf(address(launcher)), 0, "launcher must be empty after refunds");
    }
}
