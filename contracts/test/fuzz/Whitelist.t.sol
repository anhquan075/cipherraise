// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {PrivateWhitelist} from "src/whitelist/PrivateWhitelist.sol";
import {WhitelistCrowdLauncher} from "src/whitelist/WhitelistCrowdLauncher.sol";
import {BaseUnitTest} from "../unit/BaseUnitTest.sol";
import {WhitelistBase, WhitelistTest} from "../unit/Whitelist.t.sol";
import {SnapshotBase} from "./SnapshotBase.sol";

/// @notice The unit tests of `Whitelist.t.sol`, without a network.
contract WhitelistOfflineTest is WhitelistTest, SnapshotBase {
    function setUp() public override(BaseUnitTest, WhitelistBase) {
        WhitelistBase.setUp();
    }

    function _connect() internal override(BaseUnitTest, SnapshotBase) {
        _connectSnapshot();
    }
}

contract WhitelistFuzzTest is WhitelistBase, SnapshotBase {
    function setUp() public override(BaseUnitTest, WhitelistBase) {
        WhitelistBase.setUp();
    }

    function _connect() internal override(BaseUnitTest, SnapshotBase) {
        _connectSnapshot();
    }

    /// @dev No `vm.assume` here: it ends a run halfway, and `scripts/seeded-bugs.py` reads that as a failure already seen.
    function _other(uint256 value, uint256 not) internal pure returns (uint256) {
        return value == not ? value ^ 1 : value;
    }

    function _otherThan(address value, address not) internal pure returns (address) {
        return value == not ? address(uint160(value) ^ 1) : value;
    }

    /// Any change to a good proof, or to the wallet it names, must be refused.
    function testFuzz_aChangedProofAdmitsNobody(uint256 change, uint256 what) public {
        Proof memory p = _readProof("alice");
        what = bound(what, 0, 9);
        if (what < 8) {
            p.points[what] = _other(change, p.points[what]);
        } else if (what == 8) {
            p.nullifier = _other(change, p.nullifier);
        } else {
            p.wallet = _otherThan(address(uint160(change)), p.wallet);
        }
        vm.expectRevert(PrivateWhitelist.InvalidProof.selector);
        whitelist.join(address(raise), p.wallet, p.nullifier, p.points);
        assertFalse(whitelist.isAdmitted(address(raise), p.wallet));
    }

    /// The same number written one field higher must not count as a new nullifier.
    function testFuzz_aSecondSpellingOfTheNullifierIsRefused(uint256 times) public {
        uint256 field = whitelist.FIELD();
        Proof memory p = _readProof("aliceSecondWallet");
        _join("alice");
        times = bound(times, 1, (type(uint256).max - p.nullifier) / field);
        vm.expectRevert(PrivateWhitelist.InvalidProof.selector);
        whitelist.join(address(raise), p.wallet, p.nullifier + times * field, p.points);
    }

    function testFuzz_onlyWalletsThatJoinedContribute(uint8 joined, uint64 amount, address stranger) public {
        amount = uint64(bound(amount, 1, 400e6));
        string[3] memory names = ["alice", "bob", "carol"];
        address[3] memory wallets = [alice, bob, carol];
        stranger = address(uint160(uint256(keccak256(abi.encode(stranger)))));
        for (uint256 i; i < 3; ++i) {
            if (joined & (1 << i) != 0) _join(names[i]);
        }
        uint256 count;
        for (uint256 i; i < 4; ++i) {
            address wallet = i < 3 ? wallets[i] : stranger;
            bool member = i < 3 && joined & (1 << i) != 0;
            euint64 wrapped = _wrap(wallet, amount);
            vm.prank(wallet);
            if (member) ++count;
            else vm.expectRevert(WhitelistCrowdLauncher.NotOnWhitelist.selector);
            cQuote.confidentialTransferAndCall(address(raise), wrapped, "");
            acl.cleanTransientStorage();
            assertEq(_clearContribution(raise, wallet), member ? amount : 0);
        }
        assertEq(raise.contributorCount(), count);
    }

    function testFuzz_oneMemberOneWalletOneRaise(address caller) public {
        _join("alice");

        Proof memory p = _readProof("aliceSecondWallet");
        vm.prank(caller);
        vm.expectRevert(PrivateWhitelist.MemberAlreadyJoined.selector);
        whitelist.join(address(raise), p.wallet, p.nullifier, p.points);

        p = _readProof("bobForAlicesWallet");
        vm.prank(caller);
        vm.expectRevert(PrivateWhitelist.WalletAlreadyJoined.selector);
        whitelist.join(address(raise), p.wallet, p.nullifier, p.points);

        p = _readProof("aliceOtherRaise");
        vm.expectRevert(PrivateWhitelist.MemberAlreadyJoined.selector);
        whitelist.join(address(raise), ALICE_SECOND, _readProof("alice").nullifier, p.points);
    }

    function testFuzz_onlyTheFactoryOpensAListAndOnlyWithARealFingerprint(address caller, address made, uint256 root)
        public
    {
        caller = _otherThan(caller, address(listFactory));
        made = _otherThan(made, address(raise));
        bool real = root != 0 && root < whitelist.FIELD();
        vm.prank(caller);
        vm.expectRevert(PrivateWhitelist.OnlyFactory.selector);
        whitelist.openList(made, root);

        vm.prank(address(listFactory));
        if (!real) vm.expectRevert(PrivateWhitelist.InvalidRoot.selector);
        whitelist.openList(made, root);
        assertEq(whitelist.rootOf(made), real ? root : 0);
    }
}
