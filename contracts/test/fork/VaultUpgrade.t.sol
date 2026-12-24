// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {SettledFork} from "./SettledFork.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {CrowdTaxVault} from "src/vault/CrowdTaxVault.sol";
import {CrowdTaxVaultFactory} from "src/vault/CrowdTaxVaultFactory.sol";

contract VaultUpgradeTest is Test {
    function test_upgradePreservesRunFourRevenueAndPaidHandle() public {
        _checkUpgrade(address(0));
    }

    function test_stagedVaultPreservesRunFourRevenueAndPaidHandle() public {
        _checkUpgrade(0xF28E54aad9b8fC65732dD342A93Bbf6ca2Bd5D02);
    }

    function _checkUpgrade(address candidate) internal {
        SettledFork.select(vm.envOr("BSC_TESTNET_RPC_URL", string("https://bsc-testnet-rpc.publicnode.com")));
        assertEq(block.chainid, 97);
        CrowdTaxVaultFactory factory = CrowdTaxVaultFactory(0x0F9BAD6BDE288D3a101a624c99031E860bb183f2);
        CrowdTaxVault vault = CrowdTaxVault(payable(0xB3EA1f4AffEd5857CFBE9BaAD817Fe1DA1b5F6c1));
        address holder = 0xb892f92b1d9DC71Bcdca2F9C3342aabEd5e51A50;
        bytes32 paid = euint64.unwrap(vault.claimedTax(holder));
        uint256 revenue = vault.totalRevenueSynced();
        uint256 accumulator = vault.accRevenuePerUnit();
        uint256 nonce = vault.claimNonces(holder);
        assertGt(revenue, 0);
        assertNotEq(paid, bytes32(0));

        CrowdTaxVault next = candidate == address(0) ? new CrowdTaxVault() : CrowdTaxVault(payable(candidate));
        assertEq(next.version(), "v2.1.1");
        vm.prank(factory.guardian());
        factory.upgradeVaultImplementation(address(next));
        assertEq(vault.version(), next.version());
        assertEq(vault.launcher(), 0x8C3e607EdCA2B064D55cdE19428d0fC9d0D861f5);
        assertEq(vault.totalRevenueSynced(), revenue);
        assertEq(vault.accRevenuePerUnit(), accumulator);
        assertEq(vault.claimNonces(holder), nonce);
        assertEq(euint64.unwrap(vault.claimedTax(holder)), paid);
    }
}
