// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialCrowdLauncherFactory} from "src/ConfidentialCrowdLauncherFactory.sol";

contract LauncherUpgradeTest is Test {
    function test_upgradeRetainsRunTwoRefundAndRunFourClaim() public {
        _checkUpgrade(address(0));
    }

    function test_stagedLauncherRetainsRunTwoRefundAndRunFourClaim() public {
        _checkUpgrade(0x86D21a4461D2e94282b0952E8eb547Fc47bC3c30);
    }

    function _checkUpgrade(address candidate) internal {
        vm.createSelectFork(vm.envOr("BSC_TESTNET_RPC_URL", string("https://bsc-testnet-rpc.publicnode.com")));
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
        assertEq(next.version(), "v3.2.0");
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
