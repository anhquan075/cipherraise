// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {SettledFork} from "./SettledFork.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IPortal} from "src/flap/IPortal.sol";
import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialCrowdLauncherFactory} from "src/ConfidentialCrowdLauncherFactory.sol";

/// @dev The raise config the `v3.0.0` factory still encodes, before `minContributors` was appended.
struct LegacyRaiseConfig {
    string name;
    string symbol;
    string meta;
    bytes32 salt;
    uint64 minRaise;
    uint64 hardCap;
    uint64 walletCap;
    uint32 saleDuration;
    address quoteAdapter;
    address vaultFactory;
    address auditor;
    uint16 creatorBps;
    uint32 vestingDuration;
}

contract LauncherUpgradeTest is Test {
    address internal constant HUB = 0x000042108465206185A077Edc3F3fd2b49060000;
    address internal constant TOKEN_IMPL = 0x7777c57ff7dc441c1715b2e36fa581c48B782222;
    address internal constant STAGED_LAUNCHER = 0x86D21a4461D2e94282b0952E8eb547Fc47bC3c30;

    /// @notice Pointing the legacy beacon at the `v3.2.0` implementation keeps existing raises working but
    ///         stops the legacy factory creating new ones, because `initialize` gained a field and its selector changed.
    function test_upgradingTheLegacyBeaconStopsTheLegacyFactoryCreatingRaises() public {
        SettledFork.select(vm.envOr("BSC_TESTNET_RPC_URL", string("https://bsc-testnet-rpc.publicnode.com")));
        assertEq(block.chainid, 97);
        ConfidentialCrowdLauncherFactory legacy =
            ConfidentialCrowdLauncherFactory(0x0E1265A330C048B074a93E33Ee24273F33f01342);
        address creator = address(0xC0DE0001);
        vm.deal(creator, 1 ether);

        // Control: before the upgrade the legacy factory still creates a raise.
        address created = _createLegacyRaise(legacy, creator, _mineSalt(1));
        assertTrue(created.code.length > 0, "legacy factory creates a raise before the upgrade");

        vm.prank(legacy.guardian());
        legacy.upgradeVaultImplementation(STAGED_LAUNCHER);
        assertEq(legacy.beaconImplementation(), STAGED_LAUNCHER);

        // After the upgrade the same call must fail, and a raise made earlier still reads through the new code.
        bytes32 salt = _mineSalt(2);
        uint256 fee = IPortal(HUB).SALT_LOCK_FEE();
        LegacyRaiseConfig memory cfg = _legacyConfig(salt);
        vm.prank(creator);
        vm.expectRevert();
        IPortal(HUB).newLauncher{value: fee, gas: 1_800_000}(address(legacy), abi.encode(cfg));
        assertEq(ConfidentialCrowdLauncher(payable(created)).version(), "v3.2.0");
    }

    function _legacyConfig(bytes32 salt) internal pure returns (LegacyRaiseConfig memory) {
        return LegacyRaiseConfig({
            name: "LegacyFactoryProbe",
            symbol: "LFP",
            meta: "ipfs://legacy-factory-probe",
            salt: salt,
            minRaise: 300e6,
            hardCap: 1000e6,
            walletCap: 500e6,
            saleDuration: 300,
            quoteAdapter: 0xA19dC75388615D48BD209E032D6Fa85F0F2e52E0,
            vaultFactory: 0x0F9BAD6BDE288D3a101a624c99031E860bb183f2,
            auditor: address(0),
            creatorBps: 0,
            vestingDuration: 0
        });
    }

    function _createLegacyRaise(ConfidentialCrowdLauncherFactory legacy, address creator, bytes32 salt)
        internal
        returns (address)
    {
        uint256 fee = IPortal(HUB).SALT_LOCK_FEE();
        LegacyRaiseConfig memory cfg = _legacyConfig(salt);
        vm.prank(creator);
        return IPortal(HUB).newLauncher{value: fee, gas: 1_800_000}(address(legacy), abi.encode(cfg));
    }

    function _mineSalt(uint256 seed) internal pure returns (bytes32 salt) {
        for (uint256 i = seed << 128;; ++i) {
            salt = keccak256(abi.encode(seed, i));
            if (uint16(uint160(Clones.predictDeterministicAddress(TOKEN_IMPL, salt, HUB))) == 0x7777) return salt;
        }
    }

    function test_upgradeRetainsRunTwoRefundAndRunFourClaim() public {
        _checkUpgrade(address(0));
    }

    function test_stagedLauncherRetainsRunTwoRefundAndRunFourClaim() public {
        _checkUpgrade(0x86D21a4461D2e94282b0952E8eb547Fc47bC3c30);
    }

    function _checkUpgrade(address candidate) internal {
        SettledFork.select(vm.envOr("BSC_TESTNET_RPC_URL", string("https://bsc-testnet-rpc.publicnode.com")));
        assertEq(block.chainid, 97);
        ConfidentialCrowdLauncherFactory factory =
            ConfidentialCrowdLauncherFactory(0x0E1265A330C048B074a93E33Ee24273F33f01342);
        ConfidentialCrowdLauncher failed =
            ConfidentialCrowdLauncher(payable(0x83ad0E86d23C55FedD0f44D11980006Bd1B3f023));
        ConfidentialCrowdLauncher live = ConfidentialCrowdLauncher(payable(0x8C3e607EdCA2B064D55cdE19428d0fC9d0D861f5));
        address refundee = 0x2deA1e5E45097476AbCbB9f325c646d4e87FdF2C;
        address holder = 0xb892f92b1d9DC71Bcdca2F9C3342aabEd5e51A50;
        assertTrue(failed.refunded(refundee));
        assertTrue(live.claimed(holder));
        address token = live.shareToken();
        address vault = live.taxVault();
        uint64 count = live.contributorCount();
        uint256 nonce = live.claimNonces(holder);

        ConfidentialCrowdLauncher next =
            candidate == address(0) ? new ConfidentialCrowdLauncher() : ConfidentialCrowdLauncher(payable(candidate));
        assertEq(next.version(), candidate == address(0) ? "v3.3.0" : "v3.2.0");
        vm.prank(factory.guardian());
        factory.upgradeVaultImplementation(address(next));
        assertEq(live.version(), next.version());
        assertEq(failed.version(), next.version());
        assertEq(live.shareToken(), token);
        assertEq(live.taxVault(), vault);
        assertEq(live.contributorCount(), count);
        assertEq(live.claimNonces(holder), nonce);
        assertTrue(live.hasContributed(holder));
        assertTrue(failed.hasContributed(refundee));
        assertTrue(failed.refunded(refundee));
        assertTrue(live.claimed(holder));
        vm.prank(refundee);
        vm.expectRevert(ConfidentialCrowdLauncher.AlreadyRefunded.selector);
        failed.refund();
        vm.prank(holder);
        vm.expectRevert(ConfidentialCrowdLauncher.AlreadyClaimed.selector);
        live.claim();
    }
}
