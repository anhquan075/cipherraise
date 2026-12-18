// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

/// @dev A relayer that is itself a contract: the signed submitter is whatever address calls the launcher.
contract ForwardingRelayer {
    function relay(
        ConfidentialCrowdLauncher launcher,
        address contributor,
        address recipient,
        uint256 deadline,
        bytes calldata signature
    ) external {
        launcher.claimToWithSig(contributor, recipient, address(this), deadline, signature);
    }
}

contract Eip712ClaimTest is BaseUnitTest {
    /// Fixed inputs shared with the web app's typed-data builder; both sides must produce this digest.
    bytes32 internal constant CLAIM_TYPEHASH =
        keccak256("ClaimTo(address contributor,address recipient,address relayer,uint256 nonce,uint256 deadline)");

    bytes32 internal constant GOLDEN_DIGEST = 0x0f1f4a5f5b8b73e77ceac5f3ae7982caa0ae344f7c7d81c8836f28ca784de9c9;

    function _digest(
        ConfidentialCrowdLauncher launcher,
        address contributor,
        address recipient,
        address relayer,
        uint256 nonce,
        uint256 deadline
    ) internal view returns (bytes32) {
        bytes32 structHash =
            keccak256(abi.encode(launcher.CLAIM_TO_TYPEHASH(), contributor, recipient, relayer, nonce, deadline));
        return keccak256(abi.encodePacked("\x19\x01", launcher.domainSeparator(), structHash));
    }

    function _sign(
        ConfidentialCrowdLauncher launcher,
        uint256 signerPk,
        address contributor,
        address recipient,
        address relayer,
        uint256 nonce,
        uint256 deadline
    ) internal view returns (bytes memory sig) {
        (uint8 v, bytes32 r, bytes32 s) =
            vm.sign(signerPk, _digest(launcher, contributor, recipient, relayer, nonce, deadline));
        sig = abi.encodePacked(r, s, v);
    }

    function _launchedWithAliceAndBob(uint256 salt) internal returns (ConfidentialCrowdLauncher launcher) {
        launcher = _createLauncher(bytes32(salt), 300e6, 2000e6, 1000e6, 1 days);
        _wrapAndContribute(alice, launcher, 600e6);
        _wrapAndContribute(bob, launcher, 400e6);
        _finalizeAndUnwrap(launcher, 1000e6);
        launcher.launch();
    }

    function test_relayedClaimDeliversTheFullShareAndGivesTheRelayerNothing() public {
        ConfidentialCrowdLauncher launcher = _launchedWithAliceAndBob(4001);

        address recipient = address(0xABCD01);
        address relayer = address(0xFE1A40);
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _sign(launcher, ALICE_PK, alice, recipient, relayer, 0, deadline);

        vm.prank(relayer);
        launcher.claimToWithSig(alice, recipient, relayer, deadline, sig);
        acl.cleanTransientStorage();

        // Alice's share is 60% of 500_000_000e6; the recipient gets all of it.
        assertEq(_clearShareBalanceOf(launcher, recipient), 300_000_000e6);
        assertEq(launcher.claimNonces(alice), 1);
        assertTrue(launcher.claimed(alice));

        // The relayer holds no share and has no access to the recipient's balance handle.
        bytes32 recipientHandle =
            euint64.unwrap(ConfidentialQuoteToken(launcher.shareToken()).confidentialBalanceOf(recipient));
        assertFalse(acl.persistAllowed(recipientHandle, relayer), "relayer must not read the share");
        assertFalse(acl.isAllowed(recipientHandle, relayer));
    }

    function test_onlyTheNamedSubmitterMayRelay() public {
        ConfidentialCrowdLauncher launcher = _launchedWithAliceAndBob(4002);
        address recipient = address(0xABCD02);
        address relayer = address(0xFE1A41);
        address copycat = address(0xBAD999);
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _sign(launcher, ALICE_PK, alice, recipient, relayer, 0, deadline);

        // Someone who copied the signature cannot submit it as the relayer it names.
        vm.prank(copycat);
        vm.expectRevert(ConfidentialCrowdLauncher.UnauthorizedRelayer.selector);
        launcher.claimToWithSig(alice, recipient, relayer, deadline, sig);

        // Naming themselves as the relayer gets past the binding but not the signature, which names someone else.
        vm.prank(copycat);
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidSignature.selector);
        launcher.claimToWithSig(alice, recipient, copycat, deadline, sig);

        assertEq(launcher.claimNonces(alice), 0, "a refused submitter must not use the nonce");
    }

    function test_aSignatureNamingTheZeroAddressCanNeverBeUsed() public {
        ConfidentialCrowdLauncher launcher = _launchedWithAliceAndBob(4003);
        address recipient = address(0xABCD03);
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _sign(launcher, ALICE_PK, alice, recipient, address(0), 0, deadline);

        vm.prank(address(0xBAD999));
        vm.expectRevert(ConfidentialCrowdLauncher.UnauthorizedRelayer.selector);
        launcher.claimToWithSig(alice, recipient, address(0), deadline, sig);
    }

    function test_tamperingWithAnySignedFieldIsRejected() public {
        ConfidentialCrowdLauncher launcher = _launchedWithAliceAndBob(4004);
        address recipient = address(0xABCD04);
        address relayer = address(0xFE1A42);
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _sign(launcher, ALICE_PK, alice, recipient, relayer, 0, deadline);

        vm.startPrank(relayer);
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidSignature.selector);
        launcher.claimToWithSig(alice, relayer, relayer, deadline, sig); // recipient swapped

        vm.expectRevert(ConfidentialCrowdLauncher.InvalidSignature.selector);
        launcher.claimToWithSig(bob, recipient, relayer, deadline, sig); // contributor swapped

        vm.expectRevert(ConfidentialCrowdLauncher.InvalidSignature.selector);
        launcher.claimToWithSig(alice, recipient, relayer, deadline + 1, sig); // deadline moved
        vm.stopPrank();

        // A signature that names a different relayer does not verify for this submitter.
        bytes memory forOther = _sign(launcher, ALICE_PK, alice, recipient, address(0xFE1A99), 0, deadline);
        vm.prank(relayer);
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidSignature.selector);
        launcher.claimToWithSig(alice, recipient, relayer, deadline, forOther);
    }

    function test_replayAndExpiryAreRejected() public {
        ConfidentialCrowdLauncher launcher = _launchedWithAliceAndBob(4005);
        address recipient = address(0xABCD05);
        address relayer = address(0xFE1A43);
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _sign(launcher, ALICE_PK, alice, recipient, relayer, 0, deadline);

        vm.prank(relayer);
        launcher.claimToWithSig(alice, recipient, relayer, deadline, sig);
        acl.cleanTransientStorage();

        vm.prank(relayer);
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidSignature.selector);
        launcher.claimToWithSig(alice, recipient, relayer, deadline, sig);

        uint256 past = block.timestamp - 1;
        bytes memory expired = _sign(launcher, BOB_PK, bob, recipient, relayer, 0, past);
        vm.prank(relayer);
        vm.expectRevert(ConfidentialCrowdLauncher.SignatureExpired.selector);
        launcher.claimToWithSig(bob, recipient, relayer, past, expired);
    }

    function test_signaturesOverThePreviousStructOrDomainAreRejected() public {
        ConfidentialCrowdLauncher launcher = _launchedWithAliceAndBob(4006);
        address recipient = address(0xABCD06);
        address relayer = address(0xFE1A44);
        uint256 deadline = block.timestamp + 1 hours;

        // Previous struct: a fee in basis points where the relayer now sits.
        bytes32 oldTypehash = keccak256(
            "ClaimTo(address contributor,address recipient,uint16 relayerFeeBps,uint256 nonce,uint256 deadline)"
        );
        bytes32 oldStruct = keccak256(abi.encode(oldTypehash, alice, recipient, uint256(0), uint256(0), deadline));
        (uint8 v, bytes32 r, bytes32 s) =
            vm.sign(ALICE_PK, keccak256(abi.encodePacked("\x19\x01", launcher.domainSeparator(), oldStruct)));
        vm.prank(relayer);
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidSignature.selector);
        launcher.claimToWithSig(alice, recipient, relayer, deadline, abi.encodePacked(r, s, v));

        // Previous domain version.
        bytes32 oldDomain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("CipherRaiseLauncher"),
                keccak256("2"),
                block.chainid,
                address(launcher)
            )
        );
        bytes32 structHash =
            keccak256(abi.encode(launcher.CLAIM_TO_TYPEHASH(), alice, recipient, relayer, uint256(0), deadline));
        (v, r, s) = vm.sign(ALICE_PK, keccak256(abi.encodePacked("\x19\x01", oldDomain, structHash)));
        vm.prank(relayer);
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidSignature.selector);
        launcher.claimToWithSig(alice, recipient, relayer, deadline, abi.encodePacked(r, s, v));
    }

    function test_aContractCanBeTheRelayer() public {
        ConfidentialCrowdLauncher launcher = _launchedWithAliceAndBob(4007);
        ForwardingRelayer relayer = new ForwardingRelayer();
        address recipient = address(0xABCD07);
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _sign(launcher, BOB_PK, bob, recipient, address(relayer), 0, deadline);

        relayer.relay(launcher, bob, recipient, deadline, sig);
        acl.cleanTransientStorage();
        assertEq(_clearShareBalanceOf(launcher, recipient), 200_000_000e6);
    }

    function test_typedDataMatchesTheFixedVectorUsedByTheWebApp() public view {
        bytes32 domain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("CipherRaiseLauncher"),
                keccak256("3"),
                uint256(97),
                address(0x1111111111111111111111111111111111111111)
            )
        );
        bytes32 structHash = keccak256(
            abi.encode(
                CLAIM_TYPEHASH,
                address(0x2222222222222222222222222222222222222222),
                address(0x3333333333333333333333333333333333333333),
                address(0x4444444444444444444444444444444444444444),
                uint256(7),
                uint256(1_800_000_000)
            )
        );
        assertEq(keccak256(abi.encodePacked("\x19\x01", domain, structHash)), GOLDEN_DIGEST);
    }

    function test_theDeployedTypehashAndDomainMatchTheFixedVectorInputs() public {
        ConfidentialCrowdLauncher launcher = _launchedWithAliceAndBob(4008);
        assertEq(launcher.CLAIM_TO_TYPEHASH(), CLAIM_TYPEHASH);
        bytes32 expectedDomain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("CipherRaiseLauncher"),
                keccak256("3"),
                block.chainid,
                address(launcher)
            )
        );
        assertEq(launcher.domainSeparator(), expectedDomain);
    }
}
