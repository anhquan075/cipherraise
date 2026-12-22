// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {Distribution, DistributionTarget} from "src/flap/Distribution.sol";
import {DirectLaunchVaultFactoryBase} from "src/flap/DirectLaunchVaultFactoryBase.sol";
import {VaultDataSchema, VaultUISchema} from "src/flap/IVaultSchemas.sol";
import {IPortalTypes} from "src/flap/IPortal.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {NativeQuoteAdapter} from "src/quote/NativeQuoteAdapter.sol";
import {CrowdTaxVault} from "src/vault/CrowdTaxVault.sol";
import {CrowdTaxVaultFactory} from "src/vault/CrowdTaxVaultFactory.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

interface IWBNB is IERC20 {
    function deposit() external payable;
}

contract TaxVaultV2Stub is CrowdTaxVault {
    function v2VaultMarker() external pure returns (uint256) {
        return 2;
    }
}

contract TaxVaultTest is BaseUnitTest {
    function _signVaultClaim(
        CrowdTaxVault vault,
        uint256 signerPk,
        address contributor,
        address recipient,
        address relayer,
        uint256 nonce,
        uint256 deadline
    ) internal view returns (bytes memory sig) {
        bytes32 structHash = keccak256(
            abi.encode(vault.CLAIM_TO_TYPEHASH(), contributor, recipient, relayer, nonce, deadline)
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", vault.domainSeparator(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerPk, digest);
        sig = abi.encodePacked(r, s, v);
    }

    function test_fiveWalletNetDividendsWithDirectAndRelayedClaims() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(5102)), 300e6, 2000e6, 1000e6, 1 days);
        address[5] memory holders = [alice, bob, carol, address(0xD01), address(0xD02)];
        uint64[5] memory credits = [uint64(131e6), 157e6, 179e6, 233e6, 300e6];
        for (uint256 i; i < holders.length; ++i) {
            _wrapAndContribute(holders[i], launcher, credits[i]);
            _wrap(holders[i], 73e6);
        }
        _finalizeAndUnwrap(launcher, 1000e6);
        launcher.launch();
        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));
        address relay = address(0x5E1A7);
        uint256 deadline = block.timestamp + 1 hours;
        uint256 revenue = 115_095_023;
        _mintUsd(address(vault), revenue * RATE);
        vault.syncRevenue();
        uint256 paid;
        for (uint256 i; i < holders.length; ++i) {
            address holder = holders[i];
            uint256 start = _clearBalanceOf(holder);
            if (holder == bob) {
                bytes memory sig = _signVaultClaim(vault, BOB_PK, bob, bob, relay, 0, deadline);
                vm.prank(relay);
                vault.claimToWithSig(bob, bob, relay, deadline, sig);
            } else {
                vm.prank(holder);
                vault.claim();
            }
            acl.cleanTransientStorage();
            uint256 expected = credits[i] * revenue / 1000e6;
            assertEq(_clearBalanceOf(holder) - start, expected);
            assertEq(_clearClaimedTax(vault, holder), expected);
            paid += expected;
        }
        assertEq(_clearBalanceOf(relay), 0);
        assertLt(revenue - paid, holders.length);
        assertEq(_clearBalanceOf(address(vault)), revenue - paid);
    }

    function test_twoWaveTaxRevenueProRataClaimToAndEip712Relay() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(5001)), 300e6, 2000e6, 1000e6, 1 days);
        _wrapAndContribute(alice, launcher, 750e6);
        _wrapAndContribute(bob, launcher, 250e6);

        _finalizeAndUnwrap(launcher, 1000e6);
        launcher.launch();

        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));
        assertEq(vaultFactory.factorySpecVersion(), "pl-v1");
        assertEq(vault.version(), "v2.1.1");

        // Wave 1: 400 USD trading tax flows into CrowdTaxVault
        _mintUsd(address(vault), 400e6 * RATE);
        uint64 added1 = vault.syncRevenue();
        assertEq(added1, 400e6);
        assertEq(vault.totalRevenueSynced(), 400e6);

        // Alice (75%) -> 300 cUSD; Bob (25%) claims through a named relayer and receives the full 100
        address aliceTaxDest = address(0xA1A1);
        vm.prank(alice);
        vault.claimTo(aliceTaxDest);
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(aliceTaxDest), 300e6);

        address bobTaxDest = address(0xB0B1);
        address relayer = address(0x5E1A7);
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sigB = _signVaultClaim(vault, BOB_PK, bob, bobTaxDest, relayer, 0, deadline);
        vm.prank(relayer);
        vault.claimToWithSig(bob, bobTaxDest, relayer, deadline, sigB);
        acl.cleanTransientStorage();

        assertEq(_clearBalanceOf(bobTaxDest), 100e6);
        assertEq(_clearBalanceOf(relayer), 0, "relayer is not paid by the vault");

        // Repeat claim with no new revenue pays 0
        vm.prank(alice);
        vault.claimTo(aliceTaxDest);
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(aliceTaxDest), 300e6);

        // Wave 2: 200 USD more flows in -> auto-synced inside claim()
        _mintUsd(address(vault), 200e6 * RATE);
        vm.prank(alice);
        vault.claim();
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(alice), 150e6, "alice receives 75% of wave 2 directly");

        vm.prank(bob);
        vault.claim();
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(bob), 50e6, "bob receives 25% of wave 2 directly");
    }

    /// A voucher signed before later revenue and a direct claim pays only what is still owed when it is used.
    function test_anOldVoucherPaysOnlyWhatIsStillOwed() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(5003)), 300e6, 2000e6, 1000e6, 1 days);
        _wrapAndContribute(alice, launcher, 750e6);
        _wrapAndContribute(bob, launcher, 250e6);
        _finalizeAndUnwrap(launcher, 1000e6);
        launcher.launch();
        acl.cleanTransientStorage();
        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));

        _mintUsd(address(vault), 400e6 * RATE);
        address dest = address(0xB0B2);
        address relayer = address(0x5E1A7);
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory voucher = _signVaultClaim(vault, BOB_PK, bob, dest, relayer, 0, deadline);

        vm.prank(bob);
        vault.claim(); // takes the first wave himself
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(bob), 100e6);

        _mintUsd(address(vault), 200e6 * RATE);
        vm.prank(relayer);
        vault.claimToWithSig(bob, dest, relayer, deadline, voucher);
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(dest), 50e6, "only the second wave");

        vm.prank(relayer);
        vm.expectRevert(); // the voucher is spent
        vault.claimToWithSig(bob, dest, relayer, deadline, voucher);
        vm.prank(alice);
        vault.claim();
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(alice), 450e6);
        assertEq(_clearBalanceOf(address(vault)), 0, "everything owed is paid, nothing more");
    }

    function test_strangerLauncherRejectedAndVaultSchemaAndGuardianUpgradeWork() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(5002)), 300e6, 2000e6, 1000e6, 1 days);
        _wrapAndContribute(alice, launcher, 500e6);
        _finalizeAndUnwrap(launcher, 500e6);
        launcher.launch();

        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));
        _mintUsd(address(vault), 100e6 * RATE);
        vm.prank(alice);
        vault.claim();
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(alice), 100e6);

        // Inspect schema & description
        VaultDataSchema memory ds = vaultFactory.vaultDataSchema();
        assertEq(ds.fields.length, 1);
        assertEq(ds.fields[0].name, "launcher");

        VaultUISchema memory ui = vault.vaultUISchema();
        assertEq(ui.vaultType, "CrowdTaxVault");
        assertEq(ui.methods.length, 4);
        assertTrue(bytes(vault.description()).length > 0);
        assertTrue(vaultFactory.isQuoteTokenSupported(address(usd)));
        assertFalse(vaultFactory.isQuoteTokenSupported(address(0)));

        // Non-hub calling newVault reverts NotHub
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(DirectLaunchVaultFactoryBase.NotHub.selector, alice));
        vaultFactory.newVault(address(0x1111), alice, 0, "");

        // Hub passing creator != declared launcher reverts UnauthorizedLauncher
        IPortalTypes.CreateTaxTokenParams memory p;
        p.quoteToken = address(usd);
        p.feeConfigs = new IPortalTypes.FeeConfig[](1);
        p.feeConfigs[0] = IPortalTypes.FeeConfig({
            feeType: IPortalTypes.FeeSlotType.VAULT,
            bps: 8000,
            configData: abi.encode(
                IPortalTypes.FeeConfigVault({
                    vaultFactory: address(vaultFactory), vaultData: abi.encode(address(launcher))
                })
            )
        });
        Distribution memory dist = Distribution({
            target: DistributionTarget.EXPLICIT, strategy: address(launcher), amount: 500_000_000 ether, configData: ""
        });

        vm.prank(address(portal));
        vm.expectRevert(
            abi.encodeWithSelector(CrowdTaxVaultFactory.UnauthorizedLauncher.selector, bob, address(launcher))
        );
        vaultFactory.newVault(address(0x2222), bob, 0, abi.encode(p, dist));

        // Direct getContributionForTaxVault from stranger reverts OnlyTaxVault
        vm.prank(bob);
        vm.expectRevert(ConfidentialCrowdLauncher.OnlyTaxVault.selector);
        launcher.getContributionForTaxVault(alice);

        // Guardian Beacon upgrade preserves vault state
        TaxVaultV2Stub v2 = new TaxVaultV2Stub();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(DirectLaunchVaultFactoryBase.NotGuardian.selector, alice));
        vaultFactory.upgradeVaultImplementation(address(v2));

        vm.prank(guardian);
        vaultFactory.upgradeVaultImplementation(address(v2));
        assertEq(vaultFactory.beaconImplementation(), address(v2));
        assertEq(TaxVaultV2Stub(payable(address(vault))).v2VaultMarker(), 2);
        assertEq(vault.totalRevenueSynced(), 100e6);
        assertEq(_clearClaimedTax(vault, alice), 100e6);
    }

    function test_claimToWithSigRevertsWhenNoRevenueWithoutBurningNonce() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(5003)), 300e6, 2000e6, 1000e6, 1 days);
        _wrapAndContribute(alice, launcher, 600e6);
        _wrapAndContribute(bob, launcher, 400e6);
        _finalizeAndUnwrap(launcher, 1000e6);
        launcher.launch();

        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));
        address bobDest = address(0xB0B777);
        address relayer = address(0x5E1A77);
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sigB = _signVaultClaim(vault, BOB_PK, bob, bobDest, relayer, 0, deadline);

        // Before tax revenue arrives -> reverts NoRevenueToClaim WITHOUT consuming nonce 0
        vm.prank(relayer);
        vm.expectRevert(CrowdTaxVault.NoRevenueToClaim.selector);
        vault.claimToWithSig(bob, bobDest, relayer, deadline, sigB);
        assertEq(vault.claimNonces(bob), 0, "nonce must remain unused on zero-revenue revert");

        // Tax arrives -> original signature still succeeds and pays the full amount to bobDest
        _mintUsd(address(vault), 250e6 * RATE);
        vm.prank(relayer);
        vault.claimToWithSig(bob, bobDest, relayer, deadline, sigB);
        acl.cleanTransientStorage();

        // Bob is 40% of raise -> 40% of 250e6 = 100e6
        assertEq(_clearBalanceOf(bobDest), 100e6);
        assertEq(_clearBalanceOf(relayer), 0);
        assertEq(vault.claimNonces(bob), 1);
    }

    function test_oversizedDonationDoesNotFreezeClaims() public {
        CrowdTaxVault vault = _vaultWithRevenue(5005);
        assertEq(vault.syncRevenue(), 250e6);
        // Another cUSD holder, so the wrapper's own uint64 supply limit binds before the vault's.
        _wrap(carol, 1e6);

        _mintUsd(address(vault), (uint256(1) << 64) * RATE);

        vm.prank(alice);
        vault.claim();
        acl.cleanTransientStorage();
        assertGe(_clearBalanceOf(alice), 150e6, "alice still receives her 60% of the earlier 250e6");

        uint256 wrapperUnits = usd.balanceOf(address(cQuote)) / RATE;
        assertEq(wrapperUnits, type(uint64).max, "sync fills the wrapper up to its limit");
        assertLe(vault.totalRevenueSynced(), type(uint64).max);
        assertGt(usd.balanceOf(address(vault)), 0, "excess stays in the vault");

        assertEq(vault.syncRevenue(), 0, "no room left, so nothing more is synced");
        vm.prank(bob);
        vault.claim();
        acl.cleanTransientStorage();
        assertGe(_clearBalanceOf(bob), 100e6, "bob still receives his 40% of the earlier 250e6");
    }

    /// Fixed inputs shared with the web app's typed-data builder; both sides must produce this digest.
    bytes32 internal constant VAULT_GOLDEN_DIGEST = 0x46873c4d63a247cbf83e0a7dfa50012ac4c0e9c9ea78532dc6c4d0357f564a1f;

    function test_vaultTypedDataMatchesTheFixedVectorUsedByTheWebApp() public pure {
        bytes32 domain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("CipherRaiseTaxVault"),
                keccak256("2"),
                uint256(97),
                address(0x1111111111111111111111111111111111111111)
            )
        );
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256(
                    "ClaimTo(address contributor,address recipient,address relayer,uint256 nonce,uint256 deadline)"
                ),
                address(0x2222222222222222222222222222222222222222),
                address(0x3333333333333333333333333333333333333333),
                address(0x4444444444444444444444444444444444444444),
                uint256(7),
                uint256(1_800_000_000)
            )
        );
        assertEq(keccak256(abi.encodePacked("\x19\x01", domain, structHash)), VAULT_GOLDEN_DIGEST);
    }

    function _vaultWithRevenue(uint256 salt) internal returns (CrowdTaxVault vault) {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(salt), 300e6, 2000e6, 1000e6, 1 days);
        _wrapAndContribute(alice, launcher, 600e6);
        _wrapAndContribute(bob, launcher, 400e6);
        _finalizeAndUnwrap(launcher, 1000e6);
        launcher.launch();
        vault = CrowdTaxVault(payable(launcher.taxVault()));
        _mintUsd(address(vault), 250e6 * RATE);
    }

    function test_vaultClaimBindsTheSubmitter() public {
        CrowdTaxVault vault = _vaultWithRevenue(5004);
        address dest = address(0xB0B888);
        address relayer = address(0x5E1A88);
        address other = address(0x07EE88);
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _signVaultClaim(vault, BOB_PK, bob, dest, relayer, 0, deadline);

        // A submitter other than the named relayer is refused before anything is synced or consumed.
        vm.prank(other);
        vm.expectRevert(CrowdTaxVault.UnauthorizedRelayer.selector);
        vault.claimToWithSig(bob, dest, relayer, deadline, sig);
        // Naming themselves as the relayer gets past the binding but not the signature, which names someone else.
        vm.prank(other);
        vm.expectRevert(CrowdTaxVault.InvalidSignature.selector);
        vault.claimToWithSig(bob, dest, other, deadline, sig);
        assertEq(vault.claimNonces(bob), 0);
        assertEq(vault.totalRevenueSynced(), 0, "a refused submitter must not trigger a sync");

        // The zero address can never be the submitter, so a signature naming it is unusable.
        bytes memory zeroSig = _signVaultClaim(vault, BOB_PK, bob, dest, address(0), 0, deadline);
        vm.prank(other);
        vm.expectRevert(CrowdTaxVault.UnauthorizedRelayer.selector);
        vault.claimToWithSig(bob, dest, address(0), deadline, zeroSig);

        // Tampering with any signed field is rejected.
        vm.prank(relayer);
        vm.expectRevert(CrowdTaxVault.InvalidSignature.selector);
        vault.claimToWithSig(bob, address(0xBAD1), relayer, deadline, sig);
        vm.prank(relayer);
        vm.expectRevert(CrowdTaxVault.InvalidSignature.selector);
        vault.claimToWithSig(bob, dest, relayer, deadline + 1, sig);

        // The named relayer succeeds once, then the nonce blocks a replay.
        vm.prank(relayer);
        vault.claimToWithSig(bob, dest, relayer, deadline, sig);
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(dest), 100e6);
        vm.prank(relayer);
        vm.expectRevert(CrowdTaxVault.InvalidSignature.selector);
        vault.claimToWithSig(bob, dest, relayer, deadline, sig);
    }

    function test_vaultRejectsSignaturesOverThePreviousStructAndDomain() public {
        CrowdTaxVault vault = _vaultWithRevenue(5005);
        address dest = address(0xB0B889);
        address relayer = address(0x5E1A89);
        uint256 deadline = block.timestamp + 1 hours;

        // Previous struct: a fee in basis points where the relayer now sits.
        bytes32 oldStruct = keccak256(
            abi.encode(
                keccak256(
                    "ClaimTo(address contributor,address recipient,uint16 relayerFeeBps,uint256 nonce,uint256 deadline)"
                ),
                bob,
                dest,
                uint256(0),
                uint256(0),
                deadline
            )
        );
        _expectBadSignature(vault, dest, relayer, deadline, vault.domainSeparator(), oldStruct);

        // Previous domain version.
        bytes32 oldDomain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("CipherRaiseTaxVault"),
                keccak256("1"),
                block.chainid,
                address(vault)
            )
        );
        bytes32 currentStruct =
            keccak256(abi.encode(vault.CLAIM_TO_TYPEHASH(), bob, dest, relayer, uint256(0), deadline));
        _expectBadSignature(vault, dest, relayer, deadline, oldDomain, currentStruct);
    }

    function _expectBadSignature(
        CrowdTaxVault vault,
        address dest,
        address relayer,
        uint256 deadline,
        bytes32 domain,
        bytes32 structHash
    ) internal {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(BOB_PK, keccak256(abi.encodePacked("\x19\x01", domain, structHash)));
        vm.prank(relayer);
        vm.expectRevert(CrowdTaxVault.InvalidSignature.selector);
        vault.claimToWithSig(bob, dest, relayer, deadline, abi.encodePacked(r, s, v));
    }

    function test_nativeVaultSyncsBothEthAndDirectWbnb() public {
        IWBNB wbnb = IWBNB(WBNB);
        ConfidentialQuoteToken cWbnb =
            new ConfidentialQuoteToken("Confidential WBNB", "cWBNB", "", IERC20(address(wbnb)), fheConfig);
        NativeQuoteAdapter nativeAdapter = new NativeQuoteAdapter(address(wbnb), address(cWbnb));

        vm.startPrank(guardian);
        factory.setQuoteAdapterAllowed(address(nativeAdapter), true);
        vaultFactory.setQuoteAdapter(address(nativeAdapter), true);
        vm.stopPrank();

        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(5004)), 1_000_000, 5_000_000, 2_000_000, 1 days);
        cfg.quoteAdapter = address(nativeAdapter);
        ConfidentialCrowdLauncher launcher = _createLauncherWithConfig(cfg);

        vm.startPrank(alice);
        wbnb.deposit{value: 1 ether}();
        wbnb.approve(address(cWbnb), 1 ether);
        euint64 wrapped = cWbnb.wrap(alice, 1 ether);
        cWbnb.confidentialTransferAndCall(address(launcher), wrapped, "");
        vm.stopPrank();
        acl.cleanTransientStorage();

        vm.warp(launcher.saleDeadline());
        launcher.close();
        bytes memory closeProof = _proof(euint64.unwrap(launcher.totalRaised()));
        launcher.finalize(1_000_000, closeProof);
        bytes32 reqId = launcher.unwrapRequestId();
        bytes memory unwrapProof = _proof(reqId);
        cWbnb.finalizeUnwrap(reqId, 1_000_000, unwrapProof);
        launcher.launch();

        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));
        // Receive BOTH native ETH and direct WBNB transfers (P3-H1 regression)
        (bool sentEth,) = payable(address(vault)).call{value: 0.4 ether}("");
        assertTrue(sentEth, "native ETH send failed");
        wbnb.deposit{value: 0.2 ether}();
        assertTrue(wbnb.transfer(address(vault), 0.2 ether), "WBNB send failed");

        uint64 added = vault.syncRevenue();
        assertEq(added, 600_000, "vault must wrap combined 0.4 ETH + 0.2 WBNB = 600,000 units");

        vm.prank(alice);
        vault.claim();
        acl.cleanTransientStorage();
        assertEq(_clear(euint64.unwrap(cWbnb.confidentialBalanceOf(alice))), 600_000);
    }

    /// @dev The vault pays `entitled - claimedTax` with no encrypted comparison, which is sound only while
    ///      `entitled = contrib * accRevenuePerUnit / ACC_PRECISION` never drops below the stored `claimedTax`.
    function _assertEntitlementMonotonic(uint256 salt, uint64[5] memory waves) internal {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(salt), 300e6, 2000e6, 1000e6, 1 days);
        address[3] memory users = [alice, bob, carol];
        uint64[3] memory contribs = [uint64(666_666_667), uint64(333_333_332), uint64(1)];
        for (uint256 i; i < 3; ++i) {
            _wrapAndContribute(users[i], launcher, contribs[i]);
        }
        _finalizeAndUnwrap(launcher, 1_000_000_000);
        launcher.launch();
        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));
        uint256 precision = vault.ACC_PRECISION();

        uint256[3] memory lastPaid;
        uint256 lastAcc;
        for (uint256 w; w < waves.length; ++w) {
            _mintUsd(address(vault), uint256(waves[w]) * RATE);
            vault.syncRevenue();
            uint256 acc = vault.accRevenuePerUnit();
            assertGe(acc, lastAcc, "accRevenuePerUnit only grows");
            lastAcc = acc;
            if (acc == 0) continue;

            for (uint256 i; i < 3; ++i) {
                // Bob skips odd waves so a claim also covers several waves at once.
                if (users[i] == bob && w % 2 == 1) continue;
                uint256 entitled = uint256(contribs[i]) * acc / precision;
                assertGe(entitled, lastPaid[i], "entitled never drops below claimedTax");

                uint256 balBefore = _clearBalanceOf(users[i]);
                vm.prank(users[i]);
                vault.claim();
                acl.cleanTransientStorage();

                assertEq(_clearBalanceOf(users[i]) - balBefore, entitled - lastPaid[i], "payout is the delta");
                assertEq(_clearClaimedTax(vault, users[i]), entitled, "claimedTax records entitled");
                assertEq(_clearBalanceOf(users[i]), entitled, "lifetime payouts equal entitled");
                lastPaid[i] = entitled;
            }
        }
    }

    function test_claimPaysEntitlementDeltaAcrossUnevenWaves() public {
        // Wave 1 leaves carol entitled to 0 on her first claim; a repeat of the same acc pays 0 to all.
        _assertEntitlementMonotonic(5100, [uint64(1), 7, 0, 1_000_001, 12_345_679]);
    }
}
