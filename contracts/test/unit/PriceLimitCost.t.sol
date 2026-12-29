// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {LibForgeFhevmHCU} from "@fhevm/forge/_host/LibForgeFhevmHCU.sol";
import {euint64, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialPriceLauncher} from "src/ConfidentialPriceLauncher.sol";
import {CrowdTaxVault} from "src/vault/CrowdTaxVault.sol";
import {PriceLimitBase} from "./PriceLimit.t.sol";

interface IExecutorLimits {
    function getHCULimitAddress() external view returns (address);
}

/// @notice Zama refuses a transaction above 20,000,000 HCU in total or 5,000,000 along its longest chain. These tests run
///         every step with both limits on and record what it used. On the fork, the contract
///         that counts is Zama's own on BSC Testnet, `HCULimit v0.5.0`.
contract PriceLimitCostTest is PriceLimitBase {
    uint256 internal constant MAX_TX = 20_000_000;
    uint256 internal constant MAX_CHAIN = 5_000_000;

    function _setCaps(uint48 perTransaction, uint48 perChain) private {
        address limit = IExecutorLimits(fheConfig.CoprocessorAddress).getHCULimitAddress();
        LibForgeFhevmHCU.setCaps(limit, address(acl), type(uint48).max, perTransaction, perChain);
    }

    function _limits(bool on) private {
        if (on) {
            _setCaps(uint48(MAX_TX), uint48(MAX_CHAIN));
            resetHCU();
        } else {
            disableHCULimits();
        }
    }

    function _record(string memory step) private {
        uint256 gasUsed = vm.lastCallGas().gasTotalUsed;
        FhevmHCUMeter memory hcu = lastHCU();
        assertLt(hcu.transaction, MAX_TX);
        assertLt(hcu.maxHandle, MAX_CHAIN);
        emit log_named_uint(string.concat(step, " gas"), gasUsed);
        emit log_named_uint(string.concat(step, " HCU"), hcu.transaction);
        emit log_named_uint(string.concat(step, " longest chain"), hcu.maxHandle);
        acl.cleanTransientStorage();
        _limits(false);
    }

    function _measuredBid(
        string memory step,
        address user,
        ConfidentialPriceLauncher launcher,
        uint64 amount,
        uint8 level
    ) private {
        (externalEuint8 handle, bytes memory proof) = encryptUint8(level, address(launcher), user);
        _limits(true);
        vm.prank(user);
        launcher.setMaxPrice(handle, proof);
        _record("setMaxPrice");
        euint64 wrapped = _wrap(user, amount);
        _limits(true);
        vm.prank(user);
        cQuote.confidentialTransferAndCall(address(launcher), wrapped, "");
        _record(step);
    }

    function test_everyStepStaysInsideZamasLimits() public {
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(40)), LOW, HIGH, HIGH, 1 days);
        cfg.minContributors = 3;
        cfg.auditor = auditor;
        uint256 fee = portal.SALT_LOCK_FEE();
        bytes memory data = abi.encode(cfg);
        _limits(true);
        vm.prank(creator);
        address at = portal.newLauncher{value: fee}(address(priceFactory), data);
        _record("create");
        ConfidentialPriceLauncher launcher = ConfidentialPriceLauncher(payable(at));

        _measuredBid("contribute, first", alice, launcher, 700e6, 7);
        _measuredBid("contribute, later", bob, launcher, 500e6, 6);
        _bid(carol, launcher, 300e6, 5);
        _bid(address(0xDA0E), launcher, 200e6, 0);

        vm.warp(launcher.saleDeadline());
        _limits(true);
        launcher.close();
        _record("close");
        bytes memory proof = _priceProof(launcher);
        _limits(true);
        launcher.finalize(5, 1500e6, proof);
        _record("finalize");
        bytes32 id = launcher.unwrapRequestId();
        proof = _proof(id);
        _limits(true);
        cQuote.finalizeUnwrap(id, 1200e6, proof);
        _record("finalizeUnwrap");
        _limits(true);
        launcher.launch();
        _record("launch");
        _limits(true);
        vm.prank(alice);
        launcher.claim();
        _record("claim, winner");
        _limits(true);
        vm.prank(address(0xDA0E));
        launcher.claim();
        _record("claim, loser");

        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));
        _mintUsd(address(vault), 100e6 * RATE);
        vm.prank(alice);
        vault.claim();
        _mintUsd(address(vault), 100e6 * RATE);
        _limits(true);
        vm.prank(alice);
        vault.claim();
        _record("dividend claim, second");
    }

    function test_theWaysOutStayInsideZamasLimits() public {
        ConfidentialPriceLauncher launcher = _priceRaise(41, 0);
        _bid(alice, launcher, 700e6, 7);
        (uint8 level, uint64 units) = _closePrice(launcher);
        _finalizePrice(launcher, level, units);
        _finishPriceUnwrap(launcher);
        vm.warp(launcher.finalizedAt() + launcher.ABORT_LAUNCH_DELAY());
        _limits(true);
        launcher.abortLaunch();
        _record("abortLaunch");
        _limits(true);
        vm.prank(alice);
        launcher.refund();
        _record("refund");
    }

    /// The limits really are on in the two tests above.
    function test_aLowerLimitStopsAContribution() public {
        ConfidentialPriceLauncher launcher = _priceRaise(42, 3);
        _setLevel(alice, launcher, 7);
        euint64 wrapped = _wrap(alice, 700e6);
        _setCaps(1_000_000, 1_000_000);
        vm.prank(alice);
        vm.expectRevert();
        cQuote.confidentialTransferAndCall(address(launcher), wrapped, "");
    }
}
