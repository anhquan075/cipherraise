// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Vm} from "forge-std/Vm.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {LibForgeFhevmHCU} from "@fhevm/forge/_host/LibForgeFhevmHCU.sol";
import {euint8, euint64, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialPriceLauncher} from "src/ConfidentialPriceLauncher.sol";
import {OpenFourCrowdLauncher, OpenFourRaiseConfig} from "src/adapters/OpenFourCrowdLauncher.sol";
import {OpenFourPriceLauncher} from "src/adapters/OpenFourPriceLauncher.sol";
import {OpenFourPriceLauncherFactory} from "src/adapters/OpenFourPriceLauncherFactory.sol";
import {CrowdTaxVault} from "src/vault/CrowdTaxVault.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";
import {OpenFourBase} from "./OpenFourLauncher.t.sol";
import {PriceLimitBase} from "./PriceLimit.t.sol";

interface IExecutorHCULimits {
    function getHCULimitAddress() external view returns (address);
}

library HCUFormat {
    uint256 internal constant MAX_TX_HCU = 20_000_000;
    uint256 internal constant MAX_DEPTH_HCU = 5_000_000;
    Vm private constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    function line(string memory system, string memory step, FhevmHCUMeter memory hcu, uint256 gasUsed)
        internal
        pure
        returns (string memory)
    {
        return string.concat(
            "[COST] ",
            system,
            " | ",
            step,
            " | txHCU=",
            vm.toString(hcu.transaction),
            " | depth=",
            vm.toString(hcu.maxHandle),
            " | gas=",
            vm.toString(gasUsed)
        );
    }
}

/// @notice Measures Zama HCULimit v0.5.0 tx HCU, maxHandle depth, and gas for every step of
///         ConfidentialCrowdLauncher (v3.3.0) and CrowdTaxVault on a fork of BSC Testnet.
contract FlapAndVaultCostTest is BaseUnitTest {
    function _setCaps(uint48 perTransaction, uint48 perChain) private {
        address limit = IExecutorHCULimits(fheConfig.CoprocessorAddress).getHCULimitAddress();
        LibForgeFhevmHCU.setCaps(limit, address(acl), type(uint48).max, perTransaction, perChain);
    }

    function _limits(bool on) private {
        if (on) {
            _setCaps(uint48(HCUFormat.MAX_TX_HCU), uint48(HCUFormat.MAX_DEPTH_HCU));
            resetHCU();
        } else {
            disableHCULimits();
        }
    }

    function _record(string memory system, string memory step) private returns (FhevmHCUMeter memory hcu) {
        uint256 gasUsed = vm.lastCallGas().gasTotalUsed;
        hcu = lastHCU();
        assertLt(hcu.transaction, HCUFormat.MAX_TX_HCU, "exceeded 20M tx HCU");
        assertLt(hcu.maxHandle, HCUFormat.MAX_DEPTH_HCU, "exceeded 5M depth HCU");
        emit log(HCUFormat.line(system, step, hcu, gasUsed));
        acl.cleanTransientStorage();
        _limits(false);
    }

    function test_flapAndVaultAllSteps() public {
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(801)), 700e6, 1_000e6, 600e6, 1 days);
        cfg.minContributors = 3;
        cfg.auditor = auditor;
        uint256 fee = portal.SALT_LOCK_FEE();
        bytes memory data = abi.encode(cfg);

        _limits(true);
        vm.prank(creator);
        address at = portal.newLauncher{value: fee}(address(factory), data);
        _record("flap-v3.3.0", "create");
        ConfidentialCrowdLauncher launcher = ConfidentialCrowdLauncher(payable(at));

        // First contribution from Alice
        euint64 w1 = _wrap(alice, 500e6);
        _limits(true);
        vm.prank(alice);
        cQuote.confidentialTransferAndCall(address(launcher), w1, "");
        _record("flap-v3.3.0", "contribute (first)");

        // Second contribution from Alice (updates existing contribution + wallet cap check)
        euint64 w1b = _wrap(alice, 50e6);
        _limits(true);
        vm.prank(alice);
        cQuote.confidentialTransferAndCall(address(launcher), w1b, "");
        _record("flap-v3.3.0", "contribute (later)");

        // Over-cap contribution from Alice (refused branchlessly)
        euint64 w1c = _wrap(alice, 100e6);
        _limits(true);
        vm.prank(alice);
        cQuote.confidentialTransferAndCall(address(launcher), w1c, "");
        _record("flap-v3.3.0", "contribute (over-cap refused)");

        // Bob & Carol fill past hard cap (oversubscribed = 1,250e6 > 1,000e6)
        _wrapAndContribute(bob, launcher, 400e6);
        _wrapAndContribute(carol, launcher, 300e6);

        vm.warp(launcher.saleDeadline());
        _limits(true);
        launcher.close();
        _record("flap-v3.3.0", "close");

        bytes32 totalHandle = euint64.unwrap(launcher.totalRaised());
        bytes memory proof = _proof(totalHandle);
        _limits(true);
        launcher.finalize(1_250e6, proof);
        _record("flap-v3.3.0", "finalize (launch)");

        bytes32 reqId = launcher.unwrapRequestId();
        proof = _proof(reqId);
        _limits(true);
        cQuote.finalizeUnwrap(reqId, 1_000e6, proof);
        _record("flap-v3.3.0", "finalizeUnwrap");

        _limits(true);
        launcher.launch();
        _record("flap-v3.3.0", "launch");

        _limits(true);
        vm.prank(alice);
        launcher.claimTo(alice);
        _record("flap-v3.3.0", "claimTo (oversubscribed)");

        // CrowdTaxVault revenue sync, first claim, second claim, relayed claimToWithSig
        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));
        _mintUsd(address(vault), 100e6 * RATE);
        _limits(true);
        vault.syncRevenue();
        _record("crowd-tax-vault", "syncRevenue");

        _limits(true);
        vm.prank(alice);
        vault.claim();
        _record("crowd-tax-vault", "claim (first)");

        _mintUsd(address(vault), 100e6 * RATE);
        _limits(true);
        vm.prank(alice);
        vault.claim();
        _record("crowd-tax-vault", "claim (second)");

        _mintUsd(address(vault), 50e6 * RATE);
        uint256 nonce = vault.claimNonces(bob);
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 structHash =
            keccak256(abi.encode(vault.CLAIM_TO_TYPEHASH(), bob, bob, creator, nonce, deadline));
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", vault.domainSeparator(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(BOB_PK, digest);
        _limits(true);
        vm.prank(creator);
        vault.claimToWithSig(bob, bob, creator, deadline, abi.encodePacked(r, s, v));
        _record("crowd-tax-vault", "claimToWithSig (relayed)");
    }

    function test_flapNormalClaimAndEscapePaths() public {
        // Normal (non-oversubscribed) claimTo
        ConfidentialCrowdLauncher normal = _createLauncher(bytes32(uint256(802)), 500e6, 1_000e6, 1_000e6, 1 days);
        _wrapAndContribute(alice, normal, 600e6);
        vm.warp(normal.saleDeadline());
        normal.close();
        acl.cleanTransientStorage();
        normal.finalize(600e6, _proof(euint64.unwrap(normal.totalRaised())));
        acl.cleanTransientStorage();
        bytes32 id = normal.unwrapRequestId();
        cQuote.finalizeUnwrap(id, 600e6, _proof(id));
        acl.cleanTransientStorage();
        normal.launch();
        acl.cleanTransientStorage();
        _limits(true);
        vm.prank(alice);
        normal.claimTo(alice);
        _record("flap-v3.3.0", "claimTo (normal)");

        // Refund path (missed minRaise)
        ConfidentialCrowdLauncher miss = _createLauncher(bytes32(uint256(803)), 500e6, 1_000e6, 1_000e6, 1 days);
        _wrapAndContribute(alice, miss, 200e6);
        vm.warp(miss.saleDeadline());
        miss.close();
        acl.cleanTransientStorage();
        bytes memory proof = _proof(euint64.unwrap(miss.totalRaised()));
        _limits(true);
        miss.finalize(0, proof);
        _record("flap-v3.3.0", "finalize (refund)");
        _limits(true);
        vm.prank(alice);
        miss.refund();
        _record("flap-v3.3.0", "refund");

        // abortLaunch path
        ConfidentialCrowdLauncher stalled = _createLauncher(bytes32(uint256(804)), 500e6, 1_000e6, 1_000e6, 1 days);
        _wrapAndContribute(alice, stalled, 600e6);
        vm.warp(stalled.saleDeadline());
        stalled.close();
        acl.cleanTransientStorage();
        stalled.finalize(600e6, _proof(euint64.unwrap(stalled.totalRaised())));
        acl.cleanTransientStorage();
        id = stalled.unwrapRequestId();
        cQuote.finalizeUnwrap(id, 600e6, _proof(id));
        acl.cleanTransientStorage();
        vm.warp(stalled.finalizedAt() + stalled.ABORT_LAUNCH_DELAY());
        _limits(true);
        stalled.abortLaunch();
        _record("flap-v3.3.0", "abortLaunch");

        // abortStalledClose path
        ConfidentialCrowdLauncher closeStalled = _createLauncher(bytes32(uint256(805)), 500e6, 1_000e6, 1_000e6, 1 days);
        _wrapAndContribute(alice, closeStalled, 600e6);
        vm.warp(closeStalled.saleDeadline());
        closeStalled.close();
        acl.cleanTransientStorage();
        vm.warp(closeStalled.closedAt() + closeStalled.CLOSE_TIMEOUT());
        _limits(true);
        closeStalled.abortStalledClose();
        _record("flap-v3.3.0", "abortStalledClose");
    }
}

/// @notice Measures Zama HCULimit v0.5.0 tx HCU, maxHandle depth, and gas for every step of OpenFourCrowdLauncher.
contract OpenFourCostTest is OpenFourBase {
    function _setCaps(uint48 perTransaction, uint48 perChain) private {
        address limit = IExecutorHCULimits(fheConfig.CoprocessorAddress).getHCULimitAddress();
        LibForgeFhevmHCU.setCaps(limit, address(acl), type(uint48).max, perTransaction, perChain);
    }

    function _limits(bool on) private {
        if (on) {
            _setCaps(uint48(HCUFormat.MAX_TX_HCU), uint48(HCUFormat.MAX_DEPTH_HCU));
            resetHCU();
        } else {
            disableHCULimits();
        }
    }

    function _record(string memory step) private {
        uint256 gasUsed = vm.lastCallGas().gasTotalUsed;
        FhevmHCUMeter memory hcu = lastHCU();
        assertLt(hcu.transaction, HCUFormat.MAX_TX_HCU, "exceeded 20M tx HCU");
        assertLt(hcu.maxHandle, HCUFormat.MAX_DEPTH_HCU, "exceeded 5M depth HCU");
        emit log(HCUFormat.line("openfour-v1.5.0", step, hcu, gasUsed));
        acl.cleanTransientStorage();
        _limits(false);
    }

    function test_openFourAllSteps() public {
        OpenFourRaiseConfig memory cfg = _config(300e6, 1_000e6, 800e6, 0, 0);
        cfg.minContributors = 2;
        _limits(true);
        vm.prank(creator);
        address at = ofFactory.create(cfg);
        _record("create");
        OpenFourCrowdLauncher launcher = OpenFourCrowdLauncher(payable(at));

        euint64 w1 = _wrap(alice, 600e6);
        _limits(true);
        vm.prank(alice);
        cQuote.confidentialTransferAndCall(address(launcher), w1, "");
        _record("contribute (first)");

        euint64 w2 = _wrap(alice, 100e6);
        _limits(true);
        vm.prank(alice);
        cQuote.confidentialTransferAndCall(address(launcher), w2, "");
        _record("contribute (later)");

        _contribute(bob, launcher, 500e6); // total 1,200e6 > 1,000e6 hardCap

        vm.warp(launcher.saleDeadline());
        _limits(true);
        launcher.close();
        _record("close");

        bytes32 totalH = euint64.unwrap(launcher.totalRaised());
        bytes memory proof = _proof(totalH);
        _limits(true);
        launcher.finalize(1_200e6, proof);
        _record("finalize");

        bytes32 reqId = launcher.unwrapRequestId();
        proof = _proof(reqId);
        _limits(true);
        cQuote.finalizeUnwrap(reqId, 1_000e6, proof);
        _record("finalizeUnwrap");

        bytes memory a = _args("Cipher Token", "CIPH", address(usd), _raise(1_000e6), 0);
        bytes memory sig = _sign(CORE_SIGNER_PK, address(launcher), a);
        _limits(true);
        launcher.launch(a, sig);
        _record("launch");

        _limits(true);
        vm.prank(alice);
        launcher.claimTo(alice);
        _record("claimTo");

        _limits(true);
        vm.prank(alice);
        launcher.claimLeftoverTo(alice);
        _record("claimLeftoverTo");

        // Escape paths: abortLaunch & refund
        OpenFourCrowdLauncher esc = _create(_config(300e6, 1_000e6, 800e6, 0, 0));
        _contribute(alice, esc, 500e6);
        _finalize(esc, 500e6);
        vm.warp(esc.finalizedAt() + esc.ABORT_LAUNCH_DELAY());
        _limits(true);
        esc.abortLaunch();
        _record("abortLaunch");
        _limits(true);
        vm.prank(alice);
        esc.refund();
        _record("refund");
    }
}

/// @notice Measures Zama HCULimit v0.5.0 cost for ConfidentialPriceLauncher (price-v0.1.0) and explicitly asserts
///         identical tx HCU, maxHandle depth, and log shapes for winning vs losing claim() calls.
contract PriceLimitUniformityCostTest is PriceLimitBase {
    function _setCaps(uint48 perTransaction, uint48 perChain) private {
        address limit = IExecutorHCULimits(fheConfig.CoprocessorAddress).getHCULimitAddress();
        LibForgeFhevmHCU.setCaps(limit, address(acl), type(uint48).max, perTransaction, perChain);
    }

    function _limits(bool on) private {
        if (on) {
            _setCaps(uint48(HCUFormat.MAX_TX_HCU), uint48(HCUFormat.MAX_DEPTH_HCU));
            resetHCU();
        } else {
            disableHCULimits();
        }
    }

    function _record(string memory step) private returns (FhevmHCUMeter memory hcu) {
        uint256 gasUsed = vm.lastCallGas().gasTotalUsed;
        hcu = lastHCU();
        assertLt(hcu.transaction, HCUFormat.MAX_TX_HCU, "exceeded 20M tx HCU");
        assertLt(hcu.maxHandle, HCUFormat.MAX_DEPTH_HCU, "exceeded 5M depth HCU");
        emit log(HCUFormat.line("price-v0.1.0", step, hcu, gasUsed));
        acl.cleanTransientStorage();
        _limits(false);
    }

    function test_priceLimitAllStepsAndWinnerLoserClaimEquality() public {
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(901)), LOW, HIGH, HIGH, 1 days);
        cfg.minContributors = 3;
        cfg.auditor = auditor;
        uint256 fee = portal.SALT_LOCK_FEE();
        bytes memory data = abi.encode(cfg);

        _limits(true);
        vm.prank(creator);
        address at = portal.newLauncher{value: fee}(address(priceFactory), data);
        _record("create");
        ConfidentialPriceLauncher launcher = ConfidentialPriceLauncher(payable(at));

        (externalEuint8 hA, bytes memory pA) = encryptUint8(7, address(launcher), alice);
        _limits(true);
        vm.prank(alice);
        launcher.setMaxPrice(hA, pA);
        _record("setMaxPrice");
        euint64 wA = _wrap(alice, 700e6);
        _limits(true);
        vm.prank(alice);
        cQuote.confidentialTransferAndCall(address(launcher), wA, "");
        _record("contribute (first)");

        _setLevel(bob, launcher, 6);
        euint64 wB = _wrap(bob, 500e6);
        _limits(true);
        vm.prank(bob);
        cQuote.confidentialTransferAndCall(address(launcher), wB, "");
        _record("contribute (later)");

        _bid(carol, launcher, 300e6, 5);
        address dave = address(0xDA0E);
        _bid(dave, launcher, 200e6, 0);

        vm.warp(launcher.saleDeadline());
        _limits(true);
        launcher.close();
        _record("close");

        bytes memory proof = _priceProof(launcher);
        _limits(true);
        launcher.finalize(5, 1_500e6, proof);
        _record("finalize");

        bytes32 reqId = launcher.unwrapRequestId();
        proof = _proof(reqId);
        _limits(true);
        cQuote.finalizeUnwrap(reqId, 1_200e6, proof);
        _record("finalizeUnwrap");

        _limits(true);
        launcher.launch();
        _record("launch");

        // Winner claim (Alice)
        vm.recordLogs();
        _limits(true);
        vm.prank(alice);
        launcher.claim();
        FhevmHCUMeter memory winHcu = _record("claim (winner)");
        Vm.Log[] memory winLogs = vm.getRecordedLogs();

        // Loser claim (Dave)
        vm.recordLogs();
        _limits(true);
        vm.prank(dave);
        launcher.claim();
        FhevmHCUMeter memory loseHcu = _record("claim (loser)");
        Vm.Log[] memory loseLogs = vm.getRecordedLogs();

        // Crucial privacy assertion: winner and loser claims are indistinguishable in HCU, depth, and log shape.
        assertEq(winHcu.transaction, loseHcu.transaction, "winner vs loser claim tx HCU mismatch");
        assertEq(winHcu.maxHandle, loseHcu.maxHandle, "winner vs loser claim depth HCU mismatch");
        assertEq(winLogs.length, loseLogs.length, "winner vs loser claim log count mismatch");
        for (uint256 i; i < winLogs.length; ++i) {
            assertEq(winLogs[i].emitter, loseLogs[i].emitter, "log emitter mismatch");
            assertEq(winLogs[i].topics.length, loseLogs[i].topics.length, "log topic count mismatch");
            assertEq(winLogs[i].topics[0], loseLogs[i].topics[0], "log topic0 mismatch");
            assertEq(winLogs[i].data.length, loseLogs[i].data.length, "log data length mismatch");
        }

        // Second dividend claim
        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));
        _mintUsd(address(vault), 100e6 * RATE);
        vm.prank(alice);
        vault.claim();
        acl.cleanTransientStorage();
        _mintUsd(address(vault), 100e6 * RATE);
        _limits(true);
        vm.prank(alice);
        vault.claim();
        _record("dividend claim (second)");

        // Escape paths
        ConfidentialPriceLauncher esc = _priceRaise(902, 0);
        _bid(alice, esc, 700e6, 7);
        (uint8 lvl, uint64 units) = _closePrice(esc);
        _finalizePrice(esc, lvl, units);
        _finishPriceUnwrap(esc);
        vm.warp(esc.finalizedAt() + esc.ABORT_LAUNCH_DELAY());
        _limits(true);
        esc.abortLaunch();
        _record("abortLaunch");
        _limits(true);
        vm.prank(alice);
        esc.refund();
        _record("refund");
    }
}

/// @notice Measures Zama HCULimit v0.5.0 cost for OpenFourPriceLauncher (openfour-price-v0.1.0) and explicitly asserts
///         identical tx HCU, maxHandle depth, and log shapes for winning vs losing claim() calls.
contract OpenFourPriceCostTest is OpenFourBase {
    uint64 internal constant LOW = 700e6;
    uint64 internal constant HIGH = 1_400e6;
    OpenFourPriceLauncherFactory internal priceOfFactory;

    function setUp() public override {
        OpenFourBase.setUp();
        OpenFourPriceLauncher impl = new OpenFourPriceLauncher();
        address[] memory adapters = new address[](1);
        adapters[0] = address(adapter);
        priceOfFactory = new OpenFourPriceLauncherFactory(
            address(impl), address(core), address(shareDeployer), fheConfig, adapters
        );
    }

    function _setCaps(uint48 perTransaction, uint48 perChain) private {
        address limit = IExecutorHCULimits(fheConfig.CoprocessorAddress).getHCULimitAddress();
        LibForgeFhevmHCU.setCaps(limit, address(acl), type(uint48).max, perTransaction, perChain);
    }

    function _limits(bool on) private {
        if (on) {
            _setCaps(uint48(HCUFormat.MAX_TX_HCU), uint48(HCUFormat.MAX_DEPTH_HCU));
            resetHCU();
        } else {
            disableHCULimits();
        }
    }

    function _record(string memory step) private returns (FhevmHCUMeter memory hcu) {
        uint256 gasUsed = vm.lastCallGas().gasTotalUsed;
        hcu = lastHCU();
        assertLt(hcu.transaction, HCUFormat.MAX_TX_HCU, "exceeded 20M tx HCU");
        assertLt(hcu.maxHandle, HCUFormat.MAX_DEPTH_HCU, "exceeded 5M depth HCU");
        emit log(HCUFormat.line("openfour-price-v0.1.0", step, hcu, gasUsed));
        acl.cleanTransientStorage();
        _limits(false);
    }

    function _bid(address user, OpenFourPriceLauncher launcher, uint64 amt, uint8 lvl) private {
        (externalEuint8 h, bytes memory p) = encryptUint8(lvl, address(launcher), user);
        vm.prank(user);
        launcher.setMaxPrice(h, p);
        acl.cleanTransientStorage();
        euint64 w = _wrap(user, amt);
        vm.prank(user);
        cQuote.confidentialTransferAndCall(address(launcher), w, "");
        acl.cleanTransientStorage();
    }

    function _priceProof(OpenFourPriceLauncher launcher) private returns (bytes memory proof) {
        bytes32[] memory handles = new bytes32[](2);
        handles[0] = euint8.unwrap(launcher.openedLevel());
        handles[1] = euint64.unwrap(launcher.openedDemand());
        (, proof) = decryptPublicWithSignatures(handles);
    }

    function test_openFourPriceAllStepsAndWinnerLoserClaimEquality() public {
        OpenFourRaiseConfig memory cfg = _config(LOW, HIGH, HIGH, 0, 0);
        cfg.minContributors = 3;
        cfg.auditor = auditor;

        _limits(true);
        vm.prank(creator);
        address at = priceOfFactory.create(cfg);
        _record("create");
        OpenFourPriceLauncher launcher = OpenFourPriceLauncher(payable(at));

        (externalEuint8 hA, bytes memory pA) = encryptUint8(7, address(launcher), alice);
        _limits(true);
        vm.prank(alice);
        launcher.setMaxPrice(hA, pA);
        _record("setMaxPrice");
        euint64 wA = _wrap(alice, 700e6);
        _limits(true);
        vm.prank(alice);
        cQuote.confidentialTransferAndCall(address(launcher), wA, "");
        _record("contribute (first)");

        (externalEuint8 hB, bytes memory pB) = encryptUint8(6, address(launcher), bob);
        vm.prank(bob);
        launcher.setMaxPrice(hB, pB);
        acl.cleanTransientStorage();
        euint64 wB = _wrap(bob, 500e6);
        _limits(true);
        vm.prank(bob);
        cQuote.confidentialTransferAndCall(address(launcher), wB, "");
        _record("contribute (later)");

        _bid(carol, launcher, 300e6, 5);
        address dave = address(0xDA0E);
        _bid(dave, launcher, 200e6, 0);

        vm.warp(launcher.saleDeadline());
        _limits(true);
        launcher.close();
        _record("close");

        bytes memory proof = _priceProof(launcher);
        _limits(true);
        launcher.finalize(5, 1_500e6, proof);
        _record("finalize");

        bytes32 reqId = launcher.unwrapRequestId();
        proof = _proof(reqId);
        _limits(true);
        cQuote.finalizeUnwrap(reqId, 1_200e6, proof);
        _record("finalizeUnwrap");

        bytes memory a = _args("Cipher Token", "CIPH", address(usd), _raise(1_200e6), 0);
        bytes memory sig = _sign(CORE_SIGNER_PK, address(launcher), a);
        _limits(true);
        launcher.launch(a, sig);
        _record("launch");

        _measureWinnerVsLoser(launcher, dave);
        _measureEscape();
    }

    function _measureWinnerVsLoser(OpenFourPriceLauncher launcher, address dave) private {
        vm.recordLogs();
        _limits(true);
        vm.prank(alice);
        launcher.claim();
        FhevmHCUMeter memory winHcu = _record("claim (winner)");
        Vm.Log[] memory winLogs = vm.getRecordedLogs();

        vm.recordLogs();
        _limits(true);
        vm.prank(dave);
        launcher.claim();
        FhevmHCUMeter memory loseHcu = _record("claim (loser)");
        Vm.Log[] memory loseLogs = vm.getRecordedLogs();

        assertEq(winHcu.transaction, loseHcu.transaction, "winner vs loser claim tx HCU mismatch");
        assertEq(winHcu.maxHandle, loseHcu.maxHandle, "winner vs loser claim depth HCU mismatch");
        assertEq(winLogs.length, loseLogs.length, "winner vs loser claim log count mismatch");
        for (uint256 i; i < winLogs.length; ++i) {
            assertEq(winLogs[i].emitter, loseLogs[i].emitter, "log emitter mismatch");
            assertEq(winLogs[i].topics.length, loseLogs[i].topics.length, "log topic count mismatch");
            assertEq(winLogs[i].topics[0], loseLogs[i].topics[0], "log topic0 mismatch");
            assertEq(winLogs[i].data.length, loseLogs[i].data.length, "log data length mismatch");
        }
    }

    function _measureEscape() private {
        OpenFourRaiseConfig memory cfg = _config(LOW, HIGH, HIGH, 0, 0);
        vm.prank(creator);
        OpenFourPriceLauncher esc = OpenFourPriceLauncher(payable(priceOfFactory.create(cfg)));
        acl.cleanTransientStorage();
        _bid(alice, esc, 700e6, 7);
        vm.warp(esc.saleDeadline());
        esc.close();
        acl.cleanTransientStorage();
        esc.finalize(0, 700e6, _priceProof(esc));
        acl.cleanTransientStorage();
        bytes32 reqId = esc.unwrapRequestId();
        cQuote.finalizeUnwrap(reqId, 700e6, _proof(reqId));
        acl.cleanTransientStorage();
        vm.warp(esc.finalizedAt() + esc.ABORT_LAUNCH_DELAY());
        _limits(true);
        esc.abortLaunch();
        _record("abortLaunch");
        _limits(true);
        vm.prank(alice);
        esc.refund();
        _record("refund");
    }
}

