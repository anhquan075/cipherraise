// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

/// @dev The error of the KMS verifier deployed on BSC testnet.
interface IKMSVerifierErrors {
    error KMSInvalidSigner(address signer);
}

contract CloseFinalizeTest is BaseUnitTest {
    function test_closeBeforeDeadlineAndDoubleCloseRevert() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(20)), 500e6, 1000e6, 800e6, 1 days);

        vm.expectRevert(ConfidentialCrowdLauncher.SaleStillOpen.selector);
        launcher.close();

        vm.warp(block.timestamp + 1 days);
        vm.prank(bob); // anyone can close
        launcher.close();
        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Closing));

        vm.expectRevert(ConfidentialCrowdLauncher.InvalidState.selector);
        launcher.close();
    }

    function test_forgedValueAndWrongSignerAndReplayRevert() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(21)), 500e6, 1000e6, 800e6, 1 days);
        _wrapAndContribute(alice, launcher, 600e6);

        vm.warp(block.timestamp + 1 days);
        launcher.close();
        bytes32 handle = euint64.unwrap(launcher.totalRaised());

        // 1. Valid signature over 600e6, but caller passes 999e6: Zama's verifier recovers another signer
        bytes memory validProof = _proof(handle);
        vm.expectPartialRevert(IKMSVerifierErrors.KMSInvalidSigner.selector);
        launcher.finalize(999e6, validProof);

        // 2. A signature by a key outside Zama's signer set
        bytes memory badSignerProof = _proof(handle);
        badSignerProof[10] = bytes1(uint8(badSignerProof[10]) ^ 1);
        vm.expectRevert();
        launcher.finalize(600e6, badSignerProof);

        // 3. Valid proof succeeds and moves to Unwrapping
        launcher.finalize(600e6, validProof);
        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Unwrapping));
        assertEq(launcher.revealedTotal(), 600e6);

        // 4. Replay reverts
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidState.selector);
        launcher.finalize(600e6, validProof);
    }

    function test_belowMinRaiseTransitionsToRefunding() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(22)), 500e6, 1000e6, 800e6, 1 days);
        _wrapAndContribute(alice, launcher, 350e6);

        vm.warp(block.timestamp + 1 days);
        launcher.close();
        bytes32 handle = euint64.unwrap(launcher.totalRaised());
        bytes memory proof = _proof(handle);

        launcher.finalize(0, proof);
        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Refunding));
        assertEq(launcher.revealedTotal(), 0, "a failed raise reveals no total");
    }

    function test_abortStalledCloseAfterTimeoutAllowsRefund() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(23)), 500e6, 1000e6, 800e6, 1 days);
        _wrapAndContribute(alice, launcher, 600e6);

        vm.warp(block.timestamp + 1 days);
        launcher.close();

        // Too early -> CloseNotTimedOut
        vm.warp(block.timestamp + launcher.CLOSE_TIMEOUT() - 1);
        vm.expectRevert(ConfidentialCrowdLauncher.CloseNotTimedOut.selector);
        launcher.abortStalledClose();

        // At exact timeout -> permissionless abort moves to Refunding
        vm.warp(block.timestamp + 1);
        vm.prank(bob);
        launcher.abortStalledClose();
        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Refunding));

        vm.prank(alice);
        launcher.refund();
        assertEq(_clearBalanceOf(alice), 600e6);
    }

    function test_invalidDurationMetadataFeeAndDirectNativeRevert() public {
        uint256 fee = portal.SALT_LOCK_FEE();

        // Duration too short (< 60s)
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(24)), 200e6, 1000e6, 500e6, 59);
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(ConfidentialCrowdLauncher.InvalidDuration.selector, uint32(59)));
        portal.newLauncher{value: fee}(address(factory), abi.encode(cfg));

        // Duration too long (> 30 days)
        cfg.saleDuration = uint32(30 days + 1);
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(ConfidentialCrowdLauncher.InvalidDuration.selector, uint32(30 days + 1)));
        portal.newLauncher{value: fee}(address(factory), abi.encode(cfg));

        // Empty symbol
        cfg.saleDuration = 1 days;
        cfg.symbol = "";
        vm.prank(creator);
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidMetadata.selector);
        portal.newLauncher{value: fee}(address(factory), abi.encode(cfg));

        // Direct ETH send to launcher reverts
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(25)), 200e6, 1000e6, 500e6, 1 days);
        vm.prank(alice);
        (bool sent, bytes memory err) = address(launcher).call{value: 1 ether}("");
        assertFalse(sent, "direct ETH send must revert");
        assertEq(bytes4(err), ConfidentialCrowdLauncher.UnauthorizedNativeSender.selector);
    }
}
