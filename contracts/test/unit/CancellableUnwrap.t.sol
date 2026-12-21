// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {CancellableConfidentialQuoteToken} from "src/quote/CancellableConfidentialQuoteToken.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

/// @notice Unit tests for `CancellableConfidentialQuoteToken` timeout, auth, and cancel-vs-finalize mutual exclusion.
/// @dev Ready to run via `forge test --root contracts --match-path 'test/unit/CancellableUnwrap.t.sol'`.
contract CancellableUnwrapTest is BaseUnitTest {
    CancellableConfidentialQuoteToken internal cancellable;

    function setUp() public override {
        super.setUp();
        cancellable = new CancellableConfidentialQuoteToken(
            "Cancellable cUSD",
            "ccUSD",
            "ipfs://cipherraise-cancellable-cusd",
            IERC20(address(usd)),
            fheConfig
        );
        usd.mint(alice, 1000e6 * RATE);
        vm.startPrank(alice);
        usd.approve(address(cancellable), type(uint256).max);
        cancellable.wrap(alice, 1000e6 * RATE);
        vm.stopPrank();
    }

    function _startUnwrap(address user, uint64 amt) internal returns (bytes32 reqId) {
        vm.startPrank(user);
        euint64 handle = cancellable.confidentialBalanceOf(user);
        FHE.allow(handle, address(cancellable));
        reqId = cancellable.unwrap(user, user, handle);
        vm.stopPrank();
        assertEq(amt, 1000e6);
    }

    function test_cancelUnwrapRevertsBeforeTimeoutAndForNonOrigin() public {
        bytes32 reqId = _startUnwrap(alice, 1000e6);

        vm.prank(bob);
        vm.expectRevert(
            abi.encodeWithSelector(CancellableConfidentialQuoteToken.UnauthorizedCancel.selector, bob, alice)
        );
        cancellable.cancelUnwrap(reqId);

        vm.warp(block.timestamp + cancellable.UNWRAP_TIMEOUT() - 1);
        vm.prank(alice);
        vm.expectRevert();
        cancellable.cancelUnwrap(reqId);
    }

    function test_cancelUnwrapRestoresBalanceAndBlocksFinalizeUnwrap() public {
        uint256 underlyingBefore = usd.balanceOf(alice);
        bytes32 reqId = _startUnwrap(alice, 1000e6);

        vm.warp(block.timestamp + cancellable.UNWRAP_TIMEOUT());
        vm.prank(alice);
        cancellable.cancelUnwrap(reqId);

        assertTrue(cancellable.unwrapCancelled(reqId));
        assertEq(usd.balanceOf(alice), underlyingBefore, "no underlying released on cancel");

        bytes memory proof = kms.signDecryptionProof(vm, KMS_SIGNER_PK, reqId, 1000e6);
        vm.expectRevert(
            abi.encodeWithSelector(CancellableConfidentialQuoteToken.UnwrapAlreadyCancelled.selector, reqId)
        );
        cancellable.finalizeUnwrap(reqId, 1000e6, proof);

        // Double-cancel must also revert
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(CancellableConfidentialQuoteToken.UnwrapAlreadyCancelled.selector, reqId)
        );
        cancellable.cancelUnwrap(reqId);
    }

    function test_cancelUnwrapRevertsAfterFinalizeUnwrap() public {
        bytes32 reqId = _startUnwrap(alice, 1000e6);
        bytes memory proof = kms.signDecryptionProof(vm, KMS_SIGNER_PK, reqId, 1000e6);
        cancellable.finalizeUnwrap(reqId, 1000e6, proof);

        vm.warp(block.timestamp + cancellable.UNWRAP_TIMEOUT());
        vm.prank(alice);
        vm.expectRevert();
        cancellable.cancelUnwrap(reqId);
    }
}
