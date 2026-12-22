// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Vm} from "forge-std/Vm.sol";
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {LibClone} from "solady/utils/LibClone.sol";
import {LauncherFactoryBase} from "src/flap/LauncherFactoryBase.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialCrowdLauncherFactory} from "src/ConfidentialCrowdLauncherFactory.sol";
import {Erc20QuoteAdapter} from "src/quote/Erc20QuoteAdapter.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

contract LauncherV2Stub is ConfidentialCrowdLauncher {
    function v2Marker() external pure returns (uint256) {
        return 2;
    }
}

/// A contributor that sends an encrypted zero, encrypting and sending in one transaction.
contract ZeroContributor {
    constructor(CoprocessorConfig memory fheConfig_) {
        FHE.setCoprocessor(fheConfig_);
    }

    function send(ConfidentialQuoteToken quote, address launcher) external {
        euint64 zero = FHE.asEuint64(0);
        FHE.allowTransient(zero, address(quote));
        quote.confidentialTransferAndCall(launcher, zero, "");
    }
}

contract AccessTest is BaseUnitTest {
    function test_persistentAclOnlyForOwnerAndLauncherAndOptionalAuditor() public {
        // The auditor is part of the creation payload, so it is final from the first block.
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(40)), 200e6, 1000e6, 800e6, 1 days);
        cfg.auditor = auditor;
        ConfidentialCrowdLauncher launcher = _createLauncherWithConfig(cfg);
        assertEq(launcher.auditor(), auditor);

        _wrapAndContribute(alice, launcher, 300e6);
        // Transient storage has already been cleaned by _wrapAndContribute
        bytes32 aliceHandle = euint64.unwrap(launcher.contributions(alice));
        bytes32 totalHandle = euint64.unwrap(launcher.totalRaised());

        assertTrue(acl.persistAllowed(aliceHandle, address(launcher)), "launcher keeps access");
        assertTrue(acl.persistAllowed(aliceHandle, alice), "contributor keeps access");
        assertTrue(acl.persistAllowed(aliceHandle, auditor), "auditor granted access");
        assertFalse(acl.isAllowed(aliceHandle, bob), "stranger must NOT have access");
        assertFalse(acl.isAllowed(aliceHandle, creator), "creator must NOT have access unless auditor");

        // Total is NOT publicly decryptable before close
        assertFalse(acl.isAllowedForDecryption(totalHandle));
        assertFalse(acl.isAllowedForDecryption(aliceHandle));

        // Nobody, including the creator and the guardian, can change the auditor afterwards.
        bytes memory setAuditorCall = abi.encodeWithSignature("setAuditor(address)", bob);
        vm.prank(creator);
        (bool creatorOk,) = address(launcher).call(setAuditorCall);
        assertFalse(creatorOk, "creator cannot replace the auditor");
        vm.prank(guardian);
        (bool guardianOk,) = address(launcher).call(setAuditorCall);
        assertFalse(guardianOk, "guardian cannot replace the auditor");
        assertEq(launcher.auditor(), auditor);

        // Only the gated value becomes publicly decryptable on close, never the running total or a contribution
        vm.warp(block.timestamp + 1 days);
        launcher.close();
        assertTrue(acl.isAllowedForDecryption(euint64.unwrap(launcher.totalRaised())));
        assertFalse(acl.isAllowedForDecryption(totalHandle));
        assertFalse(acl.isAllowedForDecryption(aliceHandle));
    }

    function test_auditorEventIsEmittedOnlyWhenAnAuditorIsConfigured() public {
        bytes32 auditorSet = keccak256("AuditorSet(address)");

        vm.recordLogs();
        _createLauncher(bytes32(uint256(45)), 200e6, 1000e6, 800e6, 1 days);
        Vm.Log[] memory plain = vm.getRecordedLogs();
        for (uint256 i; i < plain.length; ++i) {
            assertTrue(plain[i].topics[0] != auditorSet, "no auditor, no event");
        }

        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(46)), 200e6, 1000e6, 800e6, 1 days);
        cfg.auditor = auditor;
        vm.recordLogs();
        _createLauncherWithConfig(cfg);
        Vm.Log[] memory withAuditor = vm.getRecordedLogs();
        uint256 seen;
        for (uint256 i; i < withAuditor.length; ++i) {
            if (withAuditor[i].topics[0] == auditorSet) {
                ++seen;
                assertEq(address(uint160(uint256(withAuditor[i].topics[1]))), auditor);
            }
        }
        assertEq(seen, 1);
    }

    function test_factoryOnlyHubAndGuardianOnlyBeaconUpgradePreservesState() public {
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(41)), 200e6, 1000e6, 800e6, 1 days);
        bytes memory data = abi.encode(cfg);

        // Non-hub calling newLauncher directly reverts
        uint256 fee = portal.SALT_LOCK_FEE();
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(LauncherFactoryBase.NotHub.selector, creator));
        factory.newLauncher{value: fee}(creator, data);

        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(41)), 200e6, 1000e6, 800e6, 1 days);
        _wrapAndContribute(alice, launcher, 250e6);

        // Non-guardian calling upgradeVaultImplementation reverts
        LauncherV2Stub v2Impl = new LauncherV2Stub();
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(LauncherFactoryBase.NotGuardian.selector, creator));
        factory.upgradeVaultImplementation(address(v2Impl));

        // Guardian upgrade succeeds and preserves proxy state
        vm.prank(guardian);
        factory.upgradeVaultImplementation(address(v2Impl));
        assertEq(factory.beaconImplementation(), address(v2Impl));
        assertEq(LauncherV2Stub(payable(address(launcher))).v2Marker(), 2);
        assertEq(_clearContribution(launcher, alice), 250e6, "state preserved across beacon upgrade");
        assertEq(launcher.creator(), creator);
    }

    function test_unapprovedQuoteAdapterRevertsAndGuardianCanAllow() public {
        // Testnet WBNB is a real token that cUSD does not wrap.
        // Deploy adapter pointing to a mismatch or valid wrapper
        vm.expectRevert(Erc20QuoteAdapter.UnderlyingMismatch.selector);
        new Erc20QuoteAdapter(WBNB, address(cQuote));

        // Rogue adapter wrapping cQuote with unapproved address
        Erc20QuoteAdapter unapproved = new Erc20QuoteAdapter(address(usd), address(cQuote));
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(42)), 200e6, 1000e6, 800e6, 1 days);
        cfg.quoteAdapter = address(unapproved);
        uint256 fee = portal.SALT_LOCK_FEE();

        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(
                ConfidentialCrowdLauncherFactory.UnsupportedQuoteAdapter.selector, address(unapproved)
            )
        );
        portal.newLauncher{value: fee}(address(factory), abi.encode(cfg));

        // Non-guardian cannot whitelist adapter
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(LauncherFactoryBase.NotGuardian.selector, creator));
        factory.setQuoteAdapterAllowed(address(unapproved), true);

        // Guardian whitelists adapter -> newLauncher succeeds
        vm.prank(guardian);
        factory.setQuoteAdapterAllowed(address(unapproved), true);
        assertTrue(factory.allowedQuoteAdapters(address(unapproved)));

        ConfidentialCrowdLauncher launcher = _createLauncherWithConfig(cfg);
        assertEq(launcher.quoteAdapter(), address(unapproved));
    }

    function test_atomicAuditorInRaiseConfigPreventsFrontRun() public {
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(43)), 200e6, 1000e6, 800e6, 1 days);
        cfg.auditor = auditor;
        ConfidentialCrowdLauncher launcher = _createLauncherWithConfig(cfg);
        assertEq(launcher.auditor(), auditor);

        // Attacker attempts 0-value callback before any real contribution -> auditor remains set
        new ZeroContributor(fheConfig).send(cQuote, address(launcher));
        acl.cleanTransientStorage();

        _wrapAndContribute(alice, launcher, 300e6);
        bytes32 aliceHandle = euint64.unwrap(launcher.contributions(alice));
        assertTrue(acl.persistAllowed(aliceHandle, auditor), "atomic auditor must retain ACL access");
    }

    function test_creatorBoundProxySaltAvoidsCrossCreatorCollision() public {
        bytes32 seed = bytes32(uint256(44));
        bytes32 sharedSalt = _mineSalt(seed); // the salt the config really carries
        ConfidentialCrowdLauncher launcher1 = _createLauncher(seed, 200e6, 1000e6, 800e6, 1 days);

        address expectedCreatorBound = LibClone.predictDeterministicAddressERC1967BeaconProxy(
            factory.beacon(), keccak256(abi.encode(creator, sharedSalt)), address(factory)
        );
        address rawSaltAddr =
            LibClone.predictDeterministicAddressERC1967BeaconProxy(factory.beacon(), sharedSalt, address(factory));
        address aliceBoundAddr = LibClone.predictDeterministicAddressERC1967BeaconProxy(
            factory.beacon(), keccak256(abi.encode(alice, sharedSalt)), address(factory)
        );

        assertEq(address(launcher1), expectedCreatorBound, "proxy must use creator-bound CREATE2 salt");
        assertTrue(address(launcher1) != rawSaltAddr, "proxy salt must not use raw launch salt");
        assertTrue(aliceBoundAddr != expectedCreatorBound, "distinct creators must map to distinct proxies");
    }

    /// The two factories keep separate adapter lists. If the vault factory does not take the quote, the raise would
    /// open, collect money and then fail every launch.
    function test_raiseWithATaxVaultNeedsAQuoteTheVaultFactoryTakes() public {
        vm.prank(guardian);
        vaultFactory.setQuoteAdapter(address(adapter), false);
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(45)), 200e6, 1000e6, 800e6, 1 days);
        uint256 fee = portal.SALT_LOCK_FEE();
        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(ConfidentialCrowdLauncherFactory.UnsupportedQuoteAdapter.selector, address(adapter))
        );
        portal.newLauncher{value: fee}(address(factory), abi.encode(cfg));

        cfg.vaultFactory = address(0); // without a tax vault the raise is fine
        _createLauncherWithConfig(cfg);
    }
}
