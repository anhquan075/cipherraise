// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {CrowdTaxVault} from "src/vault/CrowdTaxVault.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

contract LaunchTest is BaseUnitTest {
    function test_launchHappyPathDeploysTokenWrapsReservedAndWiresTaxVault() public {
        bytes32 salt = bytes32(uint256(1001));
        ConfidentialCrowdLauncher launcher = _createLauncher(salt, 500e6, 2000e6, 1000e6, 1 days);

        _wrapAndContribute(alice, launcher, 600e6);
        _wrapAndContribute(bob, launcher, 400e6);

        // Before finalize -> launch reverts InvalidState
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidState.selector);
        launcher.launch();

        // Finalize (starts unwrap) but BEFORE finalizeUnwrap -> launch reverts QuoteNotUnwrapped
        vm.warp(launcher.saleDeadline());
        launcher.close();
        bytes memory closeProof = kms.signDecryptionProof(
            vm, KMS_SIGNER_PK, euint64.unwrap(launcher.totalRaised()), 1000e6
        );
        launcher.finalize(1000e6, closeProof);

        vm.expectRevert(ConfidentialCrowdLauncher.QuoteNotUnwrapped.selector);
        launcher.launch();

        // Complete unwrap -> underlying USD arrives at launcher
        bytes32 reqId = launcher.unwrapRequestId();
        bytes memory unwrapProof = kms.signDecryptionProof(vm, KMS_SIGNER_PK, reqId, 1000e6);
        cQuote.finalizeUnwrap(reqId, 1000e6, unwrapProof);
        assertEq(usd.balanceOf(address(launcher)), 1000e6 * RATE);

        // Permissionless launch succeeds cleanly
        vm.prank(carol);
        launcher.launch();

        assertEq(uint256(launcher.state()), uint256(ConfidentialCrowdLauncher.RaiseState.Launched));
        address token = launcher.launchedToken();
        address pool = launcher.launchedPool();
        address cToken = launcher.shareToken();
        address vault = launcher.taxVault();

        assertTrue(token != address(0), "launched token zero");
        assertTrue(pool != address(0), "launched pool zero");
        assertTrue(cToken != address(0), "shareToken zero");
        assertEq(vault, portal.launchVaultOf(token), "taxVault must match Portal-created vault");
        assertEq(CrowdTaxVault(payable(vault)).launcher(), address(launcher));
        assertEq(IERC20(address(usd)).balanceOf(pool), 1000e6 * RATE, "pool received full quote");
        assertEq(IERC20(token).balanceOf(pool), launcher.POOL_TOKEN(), "pool received 50% token supply");
        assertEq(IERC20(token).balanceOf(cToken), 500_000_000 ether, "cTOKEN holds 100% reserved tokens");
        assertEq(launcher.reservedUnits(), 500_000_000e6);
        assertEq(
            executor.clearValue(euint64.unwrap(ConfidentialQuoteToken(cToken).confidentialBalanceOf(address(launcher)))),
            500_000_000e6,
            "launcher holds all wrapped cTOKEN units"
        );

        // Double launch reverts
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidState.selector);
        launcher.launch();
    }

    function test_initializeDistributionUnauthorizedReverts() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(1002)), 500e6, 2000e6, 1000e6, 1 days);

        // Non-hub reverts NotHub
        vm.prank(alice);
        vm.expectRevert();
        launcher.initializeDistribution(address(usd), 100, "", bytes32(0));

        // Hub calling outside active launch() reverts NotLaunching
        vm.prank(address(portal));
        vm.expectRevert(ConfidentialCrowdLauncher.NotLaunching.selector);
        launcher.initializeDistribution(address(usd), 100, "", bytes32(0));
    }

    function test_launchWithoutVaultFactoryUsesLpBpsFeeConfig() public {
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(1003)), 500e6, 2000e6, 1000e6, 1 days);
        cfg.vaultFactory = address(0);
        ConfidentialCrowdLauncher launcher = _createLauncherWithConfig(cfg);

        _wrapAndContribute(alice, launcher, 500e6);
        _finalizeAndUnwrap(launcher, 500e6);
        launcher.launch();

        assertEq(launcher.taxVault(), address(0));
        assertEq(portal.launchVaultOf(launcher.launchedToken()), address(0));
    }
}
