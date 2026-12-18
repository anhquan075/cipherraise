// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {ShareMath} from "src/ShareMath.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

contract Eip712ClaimTest is BaseUnitTest {
    function _signLauncherClaim(
        ConfidentialCrowdLauncher launcher,
        uint256 signerPk,
        address contributor,
        address recipient,
        uint16 relayerFeeBps,
        uint256 nonce,
        uint256 deadline
    ) internal view returns (bytes memory sig) {
        bytes32 structHash = keccak256(
            abi.encode(launcher.CLAIM_TO_TYPEHASH(), contributor, recipient, relayerFeeBps, nonce, deadline)
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", launcher.domainSeparator(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerPk, digest);
        sig = abi.encodePacked(r, s, v);
    }

    function test_claimToWithSigPaysRecipientAndRelayerTip() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(4001)), 300e6, 2000e6, 1000e6, 1 days);
        _wrapAndContribute(alice, launcher, 600e6);
        _wrapAndContribute(bob, launcher, 400e6);

        _finalizeAndUnwrap(launcher, 1000e6);
        launcher.launch();

        address recipient = address(0xABCD01);
        address relayer = address(0xFE1A40);
        uint256 deadline = block.timestamp + 1 hours;

        // Alice signs with 250 bps (2.5%) relayer tip
        bytes memory sigA = _signLauncherClaim(launcher, ALICE_PK, alice, recipient, 250, 0, deadline);
        vm.prank(relayer);
        launcher.claimToWithSig(alice, recipient, 250, deadline, sigA);
        acl.cleanTransientStorage();

        // Alice gross share = 60% of 500_000_000e6 = 300_000_000e6
        // Relayer tip = 2.5% = 7_500_000e6; recipient = 292_500_000e6
        assertEq(_clearShareBalanceOf(launcher, relayer), 7_500_000e6);
        assertEq(_clearShareBalanceOf(launcher, recipient), 292_500_000e6);
        assertEq(launcher.claimNonces(alice), 1);

        // Bob signs with 0 bps relayer tip
        address bobDest = address(0xABCD02);
        bytes memory sigB = _signLauncherClaim(launcher, BOB_PK, bob, bobDest, 0, 0, deadline);
        vm.prank(relayer);
        launcher.claimToWithSig(bob, bobDest, 0, deadline, sigB);
        acl.cleanTransientStorage();

        assertEq(_clearShareBalanceOf(launcher, bobDest), 200_000_000e6);
    }

    function test_claimToWithSigBlocksTamperReplayExpiryAndHighFee() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(4002)), 300e6, 2000e6, 1000e6, 1 days);
        _wrapAndContribute(alice, launcher, 500e6);

        _finalizeAndUnwrap(launcher, 500e6);
        launcher.launch();

        address recipient = address(0xABCD03);
        address attacker = address(0xBAD999);
        uint256 deadline = block.timestamp + 1 hours;

        bytes memory validSig = _signLauncherClaim(launcher, ALICE_PK, alice, recipient, 100, 0, deadline);

        // 1. Recipient substitution attack fails signature verification
        vm.prank(attacker);
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidSignature.selector);
        launcher.claimToWithSig(alice, attacker, 100, deadline, validSig);

        // 2. Fee > 500 bps rejected cleanly
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(ShareMath.RelayerFeeTooHigh.selector, uint16(501)));
        launcher.claimToWithSig(alice, recipient, 501, deadline, validSig);

        // 3. Valid call succeeds
        vm.prank(carol);
        launcher.claimToWithSig(alice, recipient, 100, deadline, validSig);
        acl.cleanTransientStorage();

        // 4. Replay with old signature reverts (nonce already incremented, signature invalid for nonce=1)
        vm.prank(attacker);
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidSignature.selector);
        launcher.claimToWithSig(alice, recipient, 100, deadline, validSig);

        // 5. Expired deadline reverts SignatureExpired
        uint256 past = block.timestamp - 1;
        bytes memory expiredSig = _signLauncherClaim(launcher, ALICE_PK, alice, recipient, 0, 1, past);
        vm.prank(attacker);
        vm.expectRevert(ConfidentialCrowdLauncher.SignatureExpired.selector);
        launcher.claimToWithSig(alice, recipient, 0, past, expiredSig);
    }
}
