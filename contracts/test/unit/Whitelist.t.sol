// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {IPortal} from "src/flap/IPortal.sol";
import {PrivateWhitelist} from "src/whitelist/PrivateWhitelist.sol";
import {WhitelistCrowdLauncher} from "src/whitelist/WhitelistCrowdLauncher.sol";
import {WhitelistCrowdLauncherFactory, WhitelistRaiseConfig} from "src/whitelist/WhitelistCrowdLauncherFactory.sol";
import {CrowdTaxVault} from "src/vault/CrowdTaxVault.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

/// @dev Uses real zero-knowledge proofs, recorded in `fixtures/whitelist.json` by `scripts/whitelist-fixture.ts`. A proof
///      is tied to one raise and one wallet, so the factory is deployed from a fixed account to get fixed addresses.
abstract contract WhitelistBase is BaseUnitTest {
    address internal constant FIXTURE_DEPLOYER = address(0xF1C7);
    bytes32 internal constant SEED = bytes32(uint256(7001));
    bytes32 internal constant OTHER_SEED = bytes32(uint256(7002));
    address internal constant ALICE_SECOND = address(0xA11CE2);

    struct Proof {
        address wallet;
        uint256 nullifier;
        uint256[8] points;
    }

    string internal fixture;
    PrivateWhitelist internal whitelist;
    WhitelistCrowdLauncherFactory internal listFactory;
    ConfidentialCrowdLauncher internal raise;

    function setUp() public virtual override {
        super.setUp();
        fixture = vm.readFile(string.concat(vm.projectRoot(), "/test/fixtures/whitelist.json"));

        address verifier = address(new SemaphoreVerifier());
        address[] memory adapters = new address[](1);
        adapters[0] = address(adapter);
        vm.prank(FIXTURE_DEPLOYER);
        listFactory = new WhitelistCrowdLauncherFactory(
            address(portal), guardian, address(vaultFactory), address(shareDeployer), verifier, fheConfig, adapters
        );
        whitelist = listFactory.whitelist();
        vm.prank(_portalOwner());
        portal.setLauncherFactoryMultiplier(address(listFactory), MIN_FLOOR_BPS, true);

        raise = _createRaise(SEED, 0);
    }

    function _portalOwner() internal view returns (address) {
        (bool ok, bytes memory out) = PORTAL_PROXY_ADMIN.staticcall(abi.encodeWithSignature("owner()"));
        require(ok, "no owner");
        return abi.decode(out, (address));
    }

    function _root() internal view returns (uint256) {
        return vm.parseJsonUint(fixture, ".root");
    }

    function _listConfig(bytes32 seed, uint16 minContributors) internal view returns (WhitelistRaiseConfig memory c) {
        RaiseConfig memory r = _defaultConfig(seed, 300e6, 1000e6, 400e6, 1 days);
        c = WhitelistRaiseConfig({
            name: r.name,
            symbol: r.symbol,
            meta: r.meta,
            salt: r.salt,
            minRaise: r.minRaise,
            hardCap: r.hardCap,
            walletCap: r.walletCap,
            saleDuration: r.saleDuration,
            quoteAdapter: r.quoteAdapter,
            vaultFactory: r.vaultFactory,
            auditor: r.auditor,
            creatorBps: r.creatorBps,
            vestingDuration: r.vestingDuration,
            minContributors: minContributors,
            whitelistRoot: _root()
        });
    }

    function _create(WhitelistRaiseConfig memory c) internal returns (ConfidentialCrowdLauncher) {
        uint256 fee = portal.SALT_LOCK_FEE();
        vm.prank(creator);
        address at = portal.newLauncher{value: fee}(address(listFactory), abi.encode(c));
        acl.cleanTransientStorage();
        return ConfidentialCrowdLauncher(payable(at));
    }

    function _createRaise(bytes32 seed, uint16 minContributors) internal returns (ConfidentialCrowdLauncher) {
        return _create(_listConfig(seed, minContributors));
    }

    function _readProof(string memory name) internal view returns (Proof memory p) {
        string memory at = string.concat(".proofs.", name);
        p.wallet = vm.parseJsonAddress(fixture, string.concat(at, ".wallet"));
        p.nullifier = vm.parseJsonUint(fixture, string.concat(at, ".nullifier"));
        uint256[] memory points = vm.parseJsonUintArray(fixture, string.concat(at, ".points"));
        for (uint256 i; i < 8; ++i) {
            p.points[i] = points[i];
        }
    }

    function _join(string memory name) internal returns (address wallet) {
        Proof memory p = _readProof(name);
        whitelist.join(address(raise), p.wallet, p.nullifier, p.points);
        return p.wallet;
    }

    /// The recorded proofs are only good for these addresses. If this fails, run `scripts/whitelist-fixture.ts` with the
    /// addresses it prints.
    function test_recordedProofsAreForTheAddressesOfThisTest() public {
        ConfidentialCrowdLauncher other = _createRaise(OTHER_SEED, 0);
        emit log_named_address("whitelist", address(whitelist));
        emit log_named_address("raise", address(raise));
        emit log_named_address("otherRaise", address(other));
        assertEq(vm.parseJsonAddress(fixture, ".whitelist"), address(whitelist), "whitelist");
        assertEq(vm.parseJsonAddress(fixture, ".raise"), address(raise), "raise");
        assertEq(vm.parseJsonAddress(fixture, ".otherRaise"), address(other), "otherRaise");
        assertEq(vm.parseJsonUint(fixture, ".chainId"), block.chainid, "chainId");
        assertEq(vm.parseJsonUint(fixture, ".depth"), whitelist.TREE_DEPTH(), "depth");
    }
}

contract WhitelistTest is WhitelistBase {
    function test_aMemberJoinsAndContributes() public {
        vm.expectEmit(address(whitelist));
        emit PrivateWhitelist.Joined(address(raise), alice);
        assertEq(_join("alice"), alice);
        assertTrue(whitelist.isAdmitted(address(raise), alice));

        _wrapAndContribute(alice, raise, 100e6);
        assertEq(_clearContribution(raise, alice), 100e6);
    }

    function test_aWalletThatDidNotJoinCannotContributeAndKeepsItsMoney() public {
        _join("alice");
        euint64 wrapped = _wrap(bob, 100e6);
        vm.prank(bob);
        vm.expectRevert(WhitelistCrowdLauncher.NotOnWhitelist.selector);
        cQuote.confidentialTransferAndCall(address(raise), wrapped, "");
        assertEq(_clearBalanceOf(bob), 100e6);
        assertEq(raise.contributorCount(), 0);
    }

    function test_anyoneCanSendAMembersProofButOnlyForTheWalletInIt() public {
        Proof memory p = _readProof("alice");
        vm.expectRevert(PrivateWhitelist.InvalidProof.selector);
        whitelist.join(address(raise), bob, p.nullifier, p.points);

        vm.prank(carol);
        whitelist.join(address(raise), alice, p.nullifier, p.points);
        assertTrue(whitelist.isAdmitted(address(raise), alice));
        assertFalse(whitelist.isAdmitted(address(raise), carol));
    }

    function test_oneMemberGetsOneWallet() public {
        _join("alice");
        Proof memory p = _readProof("aliceSecondWallet");
        assertEq(p.wallet, ALICE_SECOND);
        vm.expectRevert(PrivateWhitelist.MemberAlreadyJoined.selector);
        whitelist.join(address(raise), p.wallet, p.nullifier, p.points);
    }

    function test_aMemberCannotUseUpASecondMembershipOnTheSameWallet() public {
        _join("alice");
        Proof memory p = _readProof("bobForAlicesWallet");
        assertEq(p.wallet, alice);
        vm.expectRevert(PrivateWhitelist.WalletAlreadyJoined.selector);
        whitelist.join(address(raise), p.wallet, p.nullifier, p.points);
        _join("bob");
    }

    function test_aProofForAnotherRaiseOrAnotherListIsRefused() public {
        Proof memory p = _readProof("aliceOtherRaise");
        vm.expectRevert(PrivateWhitelist.InvalidProof.selector);
        whitelist.join(address(raise), p.wallet, p.nullifier, p.points);

        p = _readProof("strangerOwnList");
        vm.expectRevert(PrivateWhitelist.InvalidProof.selector);
        whitelist.join(address(raise), p.wallet, p.nullifier, p.points);
    }

    function test_theSameMemberCanJoinAnotherRaiseWithTheSameList() public {
        ConfidentialCrowdLauncher other = _createRaise(OTHER_SEED, 0);
        _join("alice");
        Proof memory p = _readProof("aliceOtherRaise");
        whitelist.join(address(other), p.wallet, p.nullifier, p.points);
        assertTrue(whitelist.isAdmitted(address(other), alice));
    }

    function test_aRaiseWithoutAListAcceptsNobody() public {
        Proof memory p = _readProof("alice");
        vm.expectRevert(PrivateWhitelist.NoList.selector);
        whitelist.join(address(0xBEEF), p.wallet, p.nullifier, p.points);
    }

    function test_onlyTheFactorySetsAList() public {
        uint256 root = _root();
        vm.expectRevert(PrivateWhitelist.OnlyFactory.selector);
        whitelist.openList(address(raise), root);
    }

    function test_aRaiseNeedsARealFingerprint() public {
        WhitelistRaiseConfig memory c = _listConfig(OTHER_SEED, 0);
        uint256 fee = portal.SALT_LOCK_FEE();
        c.whitelistRoot = 0;
        vm.prank(creator);
        vm.expectRevert(PrivateWhitelist.InvalidRoot.selector);
        portal.newLauncher{value: fee}(address(listFactory), abi.encode(c));

        c.whitelistRoot = whitelist.FIELD();
        vm.prank(creator);
        vm.expectRevert(PrivateWhitelist.InvalidRoot.selector);
        portal.newLauncher{value: fee}(address(listFactory), abi.encode(c));
    }

    function test_theFactoryKeepsTheRulesOfOtherRaises() public {
        uint256 fee = portal.SALT_LOCK_FEE();
        WhitelistRaiseConfig memory c = _listConfig(OTHER_SEED, 0);
        c.quoteAdapter = address(0xBAD);
        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(WhitelistCrowdLauncherFactory.UnsupportedQuoteAdapter.selector, address(0xBAD))
        );
        portal.newLauncher{value: fee}(address(listFactory), abi.encode(c));

        c = _listConfig(OTHER_SEED, 0);
        c.vaultFactory = address(0xBAD);
        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(WhitelistCrowdLauncherFactory.UnsupportedVaultFactory.selector, address(0xBAD))
        );
        portal.newLauncher{value: fee}(address(listFactory), abi.encode(c));
    }

    function test_everySettingReachesTheRaise() public {
        WhitelistRaiseConfig memory c = _listConfig(OTHER_SEED, 2);
        c.auditor = auditor;
        c.creatorBps = 500;
        c.vestingDuration = 60 days;
        ConfidentialCrowdLauncher made = _create(c);
        assertEq(made.name(), c.name);
        assertEq(made.symbol(), c.symbol);
        assertEq(made.meta(), c.meta);
        assertEq(made.launchSalt(), c.salt);
        assertEq(made.minRaise(), c.minRaise);
        assertEq(made.hardCap(), c.hardCap);
        assertEq(made.walletCap(), c.walletCap);
        assertEq(made.saleDeadline(), block.timestamp + c.saleDuration);
        assertEq(made.quoteAdapter(), c.quoteAdapter);
        assertEq(made.vaultFactory(), c.vaultFactory);
        assertEq(made.auditor(), c.auditor);
        assertEq(made.creatorBps(), c.creatorBps);
        assertEq(made.vestingDuration(), c.vestingDuration);
        assertEq(made.minContributors(), c.minContributors);
        assertEq(made.creator(), creator);
        assertEq(whitelist.rootOf(address(made)), c.whitelistRoot);
        assertEq(listFactory.launcherDataSchema().fields.length, 15);
    }

    function test_twoMembersCannotBeCountedAsThree() public {
        raise = _createRaise(OTHER_SEED, 3);
        Proof memory p = _readProof("aliceOtherRaise");
        whitelist.join(address(raise), p.wallet, p.nullifier, p.points);
        p = _readProof("bobOtherRaise");
        whitelist.join(address(raise), p.wallet, p.nullifier, p.points);
        _wrapAndContribute(alice, raise, 200e6);
        _wrapAndContribute(bob, raise, 200e6);

        _finalizeAndUnwrap(raise, 0);
        assertEq(uint256(raise.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Refunding));
        vm.prank(alice);
        raise.refund();
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(alice), 200e6);
    }

    function test_membersLaunchOnFlapClaimTokensAndEarnDividends() public {
        _join("alice");
        _join("bob");
        _wrapAndContribute(alice, raise, 300e6);
        _wrapAndContribute(bob, raise, 100e6);
        _finalizeAndUnwrap(raise, 400e6);
        raise.launch();
        acl.cleanTransientStorage();
        assertEq(uint256(raise.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Launched));

        vm.prank(alice);
        raise.claim();
        acl.cleanTransientStorage();
        vm.prank(bob);
        raise.claim();
        acl.cleanTransientStorage();
        uint256 a = _clearShareBalanceOf(raise, alice);
        uint256 b = _clearShareBalanceOf(raise, bob);
        assertGt(b, 0);
        assertApproxEqAbs(a, 3 * b, 3);

        CrowdTaxVault vault = CrowdTaxVault(payable(raise.taxVault()));
        _mintUsd(address(vault), 40 ether);
        vault.syncRevenue();
        acl.cleanTransientStorage();
        vm.prank(alice);
        vault.claim();
        acl.cleanTransientStorage();
        assertApproxEqAbs(_clearClaimedTax(vault, alice), 30e6, 2);
    }

    function test_joiningCost() public {
        Proof memory p = _readProof("alice");
        uint256 before = gasleft();
        whitelist.join(address(raise), p.wallet, p.nullifier, p.points);
        uint256 used = before - gasleft();
        emit log_named_uint("gas to join", used);
        assertLt(used, 400_000);
    }
}
