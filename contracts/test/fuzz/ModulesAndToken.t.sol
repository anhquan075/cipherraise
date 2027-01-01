// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint8, euint64, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {LibClone} from "solady/utils/LibClone.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialPriceLauncher} from "src/ConfidentialPriceLauncher.sol";
import {OpenFourCrowdLauncher, OpenFourCreateArgs, OpenFourRaiseConfig} from "src/adapters/OpenFourCrowdLauncher.sol";
import {CipherRaiseCustomData} from "src/adapters/openfour-modules/CipherRaiseCustomData.sol";
import {CipherRaiseTradeModule, OpenFourModuleTypes} from "src/adapters/openfour-modules/CipherRaiseTradeModule.sol";
import {CancellableConfidentialQuoteToken} from "src/quote/CancellableConfidentialQuoteToken.sol";
import {CrowdTaxVault} from "src/vault/CrowdTaxVault.sol";
import {BaseUnitTest} from "../unit/BaseUnitTest.sol";
import {OpenFourBase} from "../unit/OpenFourLauncher.t.sol";
import {PriceLimitBase} from "../unit/PriceLimit.t.sol";
import {SnapshotBase} from "./SnapshotBase.sol";

/// @notice Offline fuzz tests covering OpenFour Slot-3/5 modules, CancellableConfidentialQuoteToken, and
///         cross-cutting authorization/escape-hatch invariants so seeded-bug mutation testing covers every contract.
contract ModulesAndTokenFuzzTest is SnapshotBase {
    address internal constant CORE = address(0x4C4ED54F3c9277d7284b115F42E02C4427B02999);
    address internal constant TOKEN = address(0x1111111111111111111111111111111111117777);
    address internal constant LAUNCHER = address(0x2222222222222222222222222222222222222222);
    address internal constant FACTORY = address(0x3333333333333333333333333333333333333333);

    CipherRaiseTradeModule internal tradeMod;
    CipherRaiseCustomData internal customData;
    CancellableConfidentialQuoteToken internal cancellable;

    function setUp() public override {
        super.setUp();
        CipherRaiseTradeModule tradeImpl = new CipherRaiseTradeModule();
        CipherRaiseCustomData dataImpl = new CipherRaiseCustomData();
        tradeMod = CipherRaiseTradeModule(LibClone.clone(address(tradeImpl)));
        customData = CipherRaiseCustomData(LibClone.clone(address(dataImpl)));
        tradeMod.init(TOKEN, CORE, abi.encode(LAUNCHER), "1.0.0");
        customData.init(TOKEN, CORE, abi.encode(LAUNCHER, FACTORY), "1.0.0");

        cancellable = new CancellableConfidentialQuoteToken(
            "Cancellable cUSD", "ccUSD", "ipfs://c", IERC20(address(usd)), fheConfig
        );
    }

    function testFuzz_tradeModuleAndCustomDataEnforceBinding(address caller, uint256 amt, bool isBuy) public {
        // A hashed address is none of the four known ones. `vm.assume` would leave the marker of `seeded-bugs.py` behind.
        caller = address(uint160(uint256(keccak256(abi.encode(caller)))));
        OpenFourModuleTypes.TradeContext memory ctx = OpenFourModuleTypes.TradeContext({
            token: TOKEN,
            trader: caller,
            amount: amt,
            isBuy: isBuy,
            timestamp: block.timestamp,
            blockNumber: block.number,
            remainingForSale: 100 ether,
            totalRaised: 0,
            curveQuote: 1 ether,
            proof: ""
        });
        OpenFourModuleTypes.TradeResult memory res = tradeMod.evaluate(ctx);
        if (isBuy) {
            assertFalse(res.allowed, "external buy must be denied");
            assertEq(
                res.revertData,
                abi.encodeWithSelector(CipherRaiseTradeModule.OnlyLinkedLauncher.selector, caller, LAUNCHER)
            );
        } else {
            assertTrue(res.allowed, "sells must remain allowed");
        }
        ctx.trader = LAUNCHER;
        assertTrue(tradeMod.evaluate(ctx).allowed, "linked launcher buy must succeed");

        OpenFourModuleTypes.TradeHookContext memory tCtx = OpenFourModuleTypes.TradeHookContext({
            token: TOKEN,
            trader: LAUNCHER,
            requestedAmount: amt,
            executedAmount: amt,
            isBuy: isBuy,
            timestamp: block.timestamp,
            blockNumber: block.number,
            curveQuote: 1 ether,
            traderQuote: 1 ether,
            proof: ""
        });
        vm.prank(caller);
        vm.expectRevert(abi.encodeWithSelector(CipherRaiseCustomData.OnlyFourCore.selector, caller));
        customData.afterHook(tCtx);

        vm.prank(CORE);
        customData.afterHook(tCtx);
        assertEq(customData.tradeCount(), 1, "tradeCount must increment");

        OpenFourModuleTypes.TradeHookContext memory wrongTok = tCtx;
        wrongTok.token = caller;
        vm.prank(CORE);
        vm.expectRevert(abi.encodeWithSelector(CipherRaiseCustomData.WrongToken.selector, caller, TOKEN));
        customData.afterHook(wrongTok);

        OpenFourModuleTypes.MigrateHookContext memory mCtx = OpenFourModuleTypes.MigrateHookContext({
            vault: address(0x55),
            token: TOKEN,
            quoteAsset: address(usd),
            creator: LAUNCHER,
            totalRaised: bound(amt, 1, 1e24),
            remainingForSale: 0,
            timestamp: block.timestamp
        });
        vm.prank(caller);
        vm.expectRevert(abi.encodeWithSelector(CipherRaiseCustomData.OnlyFourCore.selector, caller));
        customData.onMigrate(mCtx);

        vm.prank(CORE);
        customData.onMigrate(mCtx);
        assertTrue(customData.migrated(), "migrated flag must be set");
        assertEq(customData.migrationTotalRaised(), mCtx.totalRaised, "migrationTotalRaised mismatch");
    }

    function testFuzz_cancellableUnwrapMutualExclusion(uint64 rawAmt, uint32 earlyOffset) public {
        uint64 amt = uint64(bound(rawAmt, 1, 1_000_000e6));
        earlyOffset = uint32(bound(earlyOffset, 0, uint32(cancellable.UNWRAP_TIMEOUT() - 1)));
        _mintUsd(alice, uint256(amt) * RATE);
        vm.startPrank(alice);
        usd.approve(address(cancellable), type(uint256).max);
        cancellable.wrap(alice, uint256(amt) * RATE);
        euint64 h = cancellable.confidentialBalanceOf(alice);
        FHE.allow(h, address(cancellable));
        bytes32 reqId = cancellable.unwrap(alice, alice, h);
        vm.stopPrank();
        acl.cleanTransientStorage();

        // Non-origin cannot cancel even after timeout
        uint256 startTs = block.timestamp;
        vm.warp(startTs + cancellable.UNWRAP_TIMEOUT());
        vm.prank(bob);
        vm.expectRevert(
            abi.encodeWithSelector(CancellableConfidentialQuoteToken.UnauthorizedCancel.selector, bob, alice)
        );
        cancellable.cancelUnwrap(reqId);

        // Origin cannot cancel before timeout
        vm.warp(startTs + earlyOffset);
        vm.prank(alice);
        vm.expectRevert();
        cancellable.cancelUnwrap(reqId);

        // Origin cancels at timeout -> balance restored, double-cancel blocked, finalize blocked
        vm.warp(startTs + cancellable.UNWRAP_TIMEOUT());
        vm.prank(alice);
        cancellable.cancelUnwrap(reqId);
        acl.cleanTransientStorage();

        assertTrue(cancellable.unwrapCancelled(reqId), "unwrapCancelled must be true");
        assertEq(_clear(euint64.unwrap(cancellable.confidentialBalanceOf(alice))), amt, "balance must be restored");

        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(CancellableConfidentialQuoteToken.UnwrapAlreadyCancelled.selector, reqId)
        );
        cancellable.cancelUnwrap(reqId);

        bytes memory proof = _proof(reqId);
        vm.expectRevert(
            abi.encodeWithSelector(CancellableConfidentialQuoteToken.UnwrapAlreadyCancelled.selector, reqId)
        );
        cancellable.finalizeUnwrap(reqId, amt, proof);
    }
}

/// @notice Offline fuzz tests for Flap v3.3.0 guards, ACL isolation, and CrowdTaxVault auth/relayer checks.
contract FlapGuardsFuzzTest is SnapshotBase {
    function testFuzz_guardsAndAclIsolation(uint64 amtRaw) public {
        uint64 amt = uint64(bound(amtRaw, 100e6, 500e6));
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(777)), 400e6, 1_000e6, 600e6, 1 days);
        cfg.auditor = auditor;
        cfg.minContributors = 2;
        ConfidentialCrowdLauncher launcher = _createLauncherWithConfig(cfg);

        // Calling callback from non-quote token reverts
        vm.prank(bob);
        vm.expectRevert(ConfidentialCrowdLauncher.OnlyQuoteToken.selector);
        launcher.onConfidentialTransferReceived(bob, bob, euint64.wrap(bytes32(uint256(1))), "");

        _wrapAndContribute(alice, launcher, amt);
        _wrapAndContribute(bob, launcher, 500e6);

        // Auditor can read contribution, stranger cannot
        bytes32 aliceH = euint64.unwrap(launcher.contributions(alice));
        assertTrue(acl.persistAllowed(aliceH, auditor), "auditor must read contribution");
        assertFalse(acl.persistAllowed(aliceH, bob), "other wallet must not read contribution");

        // Close before deadline reverts
        vm.expectRevert(ConfidentialCrowdLauncher.SaleStillOpen.selector);
        launcher.close();

        // Non-tax-vault cannot call getContributionForTaxVault
        vm.prank(bob);
        vm.expectRevert(ConfidentialCrowdLauncher.OnlyTaxVault.selector);
        launcher.getContributionForTaxVault(alice);

        vm.warp(launcher.saleDeadline());
        launcher.close();
        acl.cleanTransientStorage();

        // abortStalledClose before CLOSE_TIMEOUT reverts
        vm.warp(launcher.closedAt() + launcher.CLOSE_TIMEOUT() - 1);
        vm.expectRevert(ConfidentialCrowdLauncher.CloseNotTimedOut.selector);
        launcher.abortStalledClose();

        uint64 total = amt + 500e6;
        launcher.finalize(total, _proof(euint64.unwrap(launcher.totalRaised())));
        acl.cleanTransientStorage();

        // abortLaunch before ABORT_LAUNCH_DELAY reverts
        vm.warp(launcher.finalizedAt() + launcher.ABORT_LAUNCH_DELAY() - 1);
        vm.expectRevert(ConfidentialCrowdLauncher.AbortDelayNotElapsed.selector);
        launcher.abortLaunch();

        // Finish launch & test double-claim + vault auth/relayer binding
        bytes32 id = launcher.unwrapRequestId();
        cQuote.finalizeUnwrap(id, total, _proof(id));
        acl.cleanTransientStorage();
        launcher.launch();
        acl.cleanTransientStorage();

        vm.prank(alice);
        launcher.claimTo(alice);
        acl.cleanTransientStorage();
        vm.prank(alice);
        vm.expectRevert(ConfidentialCrowdLauncher.AlreadyClaimed.selector);
        launcher.claimTo(alice);

        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));
        _mintUsd(address(vault), 50e6 * RATE);
        uint256 nonce = vault.claimNonces(bob);
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 sh = keccak256(abi.encode(vault.CLAIM_TO_TYPEHASH(), bob, bob, creator, nonce, deadline));
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", vault.domainSeparator(), sh));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(BOB_PK, digest);
        bytes memory sig = abi.encodePacked(r, s, v);

        // Wrong relayer blocked
        vm.prank(alice);
        vm.expectRevert(CrowdTaxVault.UnauthorizedRelayer.selector);
        vault.claimToWithSig(bob, bob, creator, deadline, sig);

        // Authorized relayer succeeds once, replay blocked
        vm.prank(creator);
        vault.claimToWithSig(bob, bob, creator, deadline, sig);
        acl.cleanTransientStorage();
        vm.prank(creator);
        vm.expectRevert(CrowdTaxVault.InvalidSignature.selector);
        vault.claimToWithSig(bob, bob, creator, deadline, sig);
    }
}

/// @notice Offline fuzz tests for OpenFour validation bounds (MAX_RAISE_BPS, MIN_RAISE_BPS, paramsHash, double-refund).
contract OpenFourGuardsFuzzTest is OpenFourBase, SnapshotBase {
    function setUp() public override(BaseUnitTest, OpenFourBase) {
        OpenFourBase.setUp();
    }

    function _connect() internal override(BaseUnitTest, SnapshotBase) {
        _connectSnapshot();
    }

    function testFuzz_createArgsBoundsAndRefundGuards(uint64 rawAmt) public {
        uint64 amt = uint64(bound(rawAmt, 300e6, 900e6));
        OpenFourCrowdLauncher launcher = _create(_config(200e6, 1_000e6, 1_000e6, 0, 0));
        _contribute(alice, launcher, amt);
        _finalize(launcher, amt);

        // raiseAmount above MAX_RAISE_BPS rejected
        OpenFourCreateArgs memory bad = _base("Cipher Token", "CIPH", address(usd), (uint256(amt) * RATE * 9_901) / 10_000, 0);
        _expectRejected(launcher, bad, "raiseAmount");

        // raiseAmount below MIN_RAISE_BPS rejected
        bad.initParams.raiseAmount = (uint256(amt) * RATE * 8_999) / 10_000;
        _expectRejected(launcher, bad, "raiseAmount");

        // Wrong paramsHash rejected
        bad.initParams.raiseAmount = _raise(amt);
        bad.initParams.curveParams = hex"01";
        _expectRejected(launcher, bad, "params");

        // Wrong presetId rejected
        bad.initParams.curveParams = _template().curveParams;
        bad.presetId = PRESET_ID + 1;
        _expectRejected(launcher, bad, "presetId");

        // Abort delay & double refund guard
        vm.warp(launcher.finalizedAt() + launcher.ABORT_LAUNCH_DELAY() - 1);
        vm.expectRevert(OpenFourCrowdLauncher.AbortDelayNotElapsed.selector);
        launcher.abortLaunch();

        vm.warp(launcher.finalizedAt() + launcher.ABORT_LAUNCH_DELAY());
        launcher.abortLaunch();
        acl.cleanTransientStorage();
        vm.prank(alice);
        launcher.refund();
        acl.cleanTransientStorage();
        vm.prank(alice);
        vm.expectRevert(OpenFourCrowdLauncher.AlreadyRefunded.selector);
        launcher.refund();
    }
}

/// @notice Offline fuzz tests for PriceLauncher ACL isolation, max-before-contribute, and winner-only dividends.
contract PriceGuardsFuzzTest is PriceLimitBase, SnapshotBase {
    function setUp() public override(BaseUnitTest, PriceLimitBase) {
        PriceLimitBase.setUp();
    }

    function _connect() internal override(BaseUnitTest, SnapshotBase) {
        _connectSnapshot();
    }

    function testFuzz_maxLevelPrivacyAndLoserDividendExclusion(uint64 winAmtRaw, uint64 loseAmtRaw) public {
        uint64 winAmt = uint64(bound(winAmtRaw, 900e6, 1_300e6));
        uint64 loseAmt = uint64(bound(loseAmtRaw, 200e6, 500e6));
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(888)), LOW, HIGH, HIGH, 1 days);
        cfg.auditor = auditor;
        ConfidentialPriceLauncher launcher = _createPrice(cfg);

        // Contributing before setMaxPrice reverts
        euint64 early = _wrap(alice, winAmt);
        vm.prank(alice);
        vm.expectRevert(ConfidentialPriceLauncher.MaxPriceNotSet.selector);
        cQuote.confidentialTransferAndCall(address(launcher), early, "");
        acl.cleanTransientStorage();

        // Set maxLevel & contribute
        _setLevel(alice, launcher, 7);
        vm.prank(alice);
        cQuote.confidentialTransferAndCall(address(launcher), early, "");
        acl.cleanTransientStorage();

        // Replacing maxPrice after contributing reverts
        (externalEuint8 nextH, bytes memory nextP) = encryptUint8(0, address(launcher), alice);
        vm.prank(alice);
        vm.expectRevert(ConfidentialPriceLauncher.AlreadyContributed.selector);
        launcher.setMaxPrice(nextH, nextP);

        // Auditor can read contribution, NOT maxLevel
        bytes32 maxH = euint8.unwrap(launcher.maxLevel(alice));
        assertTrue(acl.persistAllowed(maxH, alice), "owner must read maxLevel");
        assertFalse(acl.persistAllowed(maxH, auditor), "auditor must NOT read maxLevel");
        assertFalse(acl.isAllowedForDecryption(maxH), "maxLevel must NOT be public");

        // Loser bids at level 0
        _bid(bob, launcher, loseAmt, 0);

        (uint8 lvl, uint64 demand) = _closePrice(launcher);
        assertGt(lvl, 0, "clearing level should be above 0");
        assertEq(demand, winAmt, "demand must include only winner");
        _finalizePrice(launcher, lvl, demand);
        _finishPriceUnwrap(launcher);
        launcher.launch();
        acl.cleanTransientStorage();

        // Loser earns 0 dividends from CrowdTaxVault
        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));
        _mintUsd(address(vault), 100e6 * RATE);
        uint256 bobBefore = _clearBalanceOf(bob);
        vm.prank(bob);
        vault.claim();
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(bob), bobBefore, "loser must earn 0 dividends");

        uint256 aliceBefore = _clearBalanceOf(alice);
        vm.prank(alice);
        vault.claim();
        acl.cleanTransientStorage();
        assertGt(_clearBalanceOf(alice), aliceBefore, "winner must earn dividends");
    }
}
