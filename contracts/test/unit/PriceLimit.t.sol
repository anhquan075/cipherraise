// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Vm} from "forge-std/Vm.sol";
import {FHE, euint8, euint64, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialPriceLauncher} from "src/ConfidentialPriceLauncher.sol";
import {ConfidentialPriceLauncherFactory} from "src/ConfidentialPriceLauncherFactory.sol";
import {CancellableConfidentialQuoteToken} from "src/quote/CancellableConfidentialQuoteToken.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {Erc20QuoteAdapter} from "src/quote/Erc20QuoteAdapter.sol";
import {NativeQuoteAdapter} from "src/quote/NativeQuoteAdapter.sol";
import {CrowdTaxVault} from "src/vault/CrowdTaxVault.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

/// @dev The error of Zama's input verifier: the input was made for another wallet or contract.
interface IInputVerifierErrors {
    error InvalidSigner(address signer);
}

/// @dev The error of the KMS verifier: the signed values are not these.
interface IKMSVerifierErrors {
    error KMSInvalidSigner(address signer);
}

interface IWrappedNative is IERC20 {
    function deposit() external payable;
}

/// @notice Helpers for raises with hidden price limits.
abstract contract PriceLimitBase is BaseUnitTest {
    ConfidentialPriceLauncherFactory internal priceFactory;

    // Pool sizes 700, 800, ... 1400 USD, so level `k` is `700 + 100k`.
    uint64 internal constant LOW = 700e6;
    uint64 internal constant HIGH = 1400e6;

    function setUp() public virtual override {
        super.setUp();
        address[] memory adapters = new address[](1);
        adapters[0] = address(adapter);
        priceFactory = new ConfidentialPriceLauncherFactory(
            address(portal), guardian, address(vaultFactory), address(shareDeployer), fheConfig, adapters
        );
        _setPriceFloor(MIN_FLOOR_BPS);
    }

    function _setPriceFloor(uint16 bps) internal {
        (bool ok, bytes memory owner) = PORTAL_PROXY_ADMIN.staticcall(abi.encodeWithSignature("owner()"));
        require(ok);
        vm.prank(abi.decode(owner, (address)));
        portal.setLauncherFactoryMultiplier(address(priceFactory), bps, true);
    }

    function _createPrice(RaiseConfig memory cfg) internal returns (ConfidentialPriceLauncher launcher) {
        uint256 fee = portal.SALT_LOCK_FEE();
        vm.prank(creator);
        launcher =
            ConfidentialPriceLauncher(payable(portal.newLauncher{value: fee}(address(priceFactory), abi.encode(cfg))));
        acl.cleanTransientStorage();
    }

    function _priceRaise(uint256 salt, uint16 crowd) internal returns (ConfidentialPriceLauncher) {
        RaiseConfig memory cfg = _defaultConfig(bytes32(salt), LOW, HIGH, HIGH, 1 days);
        cfg.minContributors = crowd;
        return _createPrice(cfg);
    }

    function _setLevel(address user, ConfidentialPriceLauncher launcher, uint8 level) internal {
        (externalEuint8 handle, bytes memory proof) = encryptUint8(level, address(launcher), user);
        vm.prank(user);
        launcher.setMaxPrice(handle, proof);
        acl.cleanTransientStorage();
    }

    function _send(address user, ConfidentialPriceLauncher launcher, uint64 amount) internal {
        euint64 wrapped = _wrap(user, amount);
        vm.prank(user);
        cQuote.confidentialTransferAndCall(address(launcher), wrapped, "");
        acl.cleanTransientStorage();
    }

    function _bid(address user, ConfidentialPriceLauncher launcher, uint64 amount, uint8 level) internal {
        _setLevel(user, launcher, level);
        _send(user, launcher, amount);
    }

    function _closePrice(ConfidentialPriceLauncher launcher) internal returns (uint8 level, uint64 units) {
        vm.warp(launcher.saleDeadline());
        launcher.close();
        acl.cleanTransientStorage();
        level = uint8(_clear(euint8.unwrap(launcher.openedLevel())));
        units = uint64(_clear(euint64.unwrap(launcher.openedDemand())));
    }

    function _priceProof(ConfidentialPriceLauncher launcher) internal returns (bytes memory proof) {
        bytes32[] memory handles = new bytes32[](2);
        handles[0] = euint8.unwrap(launcher.openedLevel());
        handles[1] = euint64.unwrap(launcher.openedDemand());
        (, proof) = decryptPublicWithSignatures(handles);
    }

    function _finalizePrice(ConfidentialPriceLauncher launcher, uint8 level, uint64 units) internal {
        launcher.finalize(level, units, _priceProof(launcher));
        acl.cleanTransientStorage();
    }

    function _finishPriceUnwrap(ConfidentialPriceLauncher launcher) internal {
        bytes32 id = launcher.unwrapRequestId();
        cQuote.finalizeUnwrap(id, uint64(_clear(id)), _proof(id));
        acl.cleanTransientStorage();
    }

    /// Runs a raise from its deadline to the launched token and checks the two opened values.
    function _settle(ConfidentialPriceLauncher launcher, uint8 level, uint64 units) internal {
        (uint8 openedLevel, uint64 openedUnits) = _closePrice(launcher);
        assertEq(openedLevel, level, "clearing level");
        assertEq(openedUnits, units, "demand at the clearing level");
        _finalizePrice(launcher, level, units);
        _finishPriceUnwrap(launcher);
        launcher.launch();
        acl.cleanTransientStorage();
    }

    function _claimPrice(ConfidentialPriceLauncher launcher, address user) internal {
        vm.prank(user);
        launcher.claim();
        acl.cleanTransientStorage();
    }

    function _refundPrice(ConfidentialPriceLauncher launcher, address user) internal {
        vm.prank(user);
        launcher.refund();
        acl.cleanTransientStorage();
    }

    function _shares(ConfidentialPriceLauncher launcher, address user) internal returns (uint256) {
        return _clear(euint64.unwrap(ConfidentialQuoteToken(launcher.shareToken()).confidentialBalanceOf(user)));
    }

    function _state(ConfidentialPriceLauncher launcher, ConfidentialPriceLauncher.RaiseState expected) internal view {
        assertEq(uint8(launcher.state()), uint8(expected), "state");
    }

    /// The running figures of all eight levels stay sealed. Only the two values the launcher names may be public.
    function _assertLevelsSealed(ConfidentialPriceLauncher launcher) internal view {
        for (uint8 k; k < 8; ++k) {
            (bytes32 demand, bytes32 crowd) = launcher.levelHandles(k);
            assertFalse(acl.isAllowedForDecryption(demand), "demand at a level opened");
            assertFalse(acl.isAllowedForDecryption(crowd), "crowd at a level opened");
        }
    }
}

contract PriceLimitTest is PriceLimitBase {
    // ---- finding the price ----

    function test_poolSizesRiseInEvenStepsFromTheMinimumToTheCap() public {
        ConfidentialPriceLauncher launcher = _priceRaise(1, 0);
        for (uint8 k; k < 8; ++k) {
            assertEq(launcher.poolUnitsAt(k), LOW + uint64(k) * 100e6);
        }
    }

    /// Demand by level: 1400 at 0 and 1, 1100 at 2 to 4, 600 from 5. Level 4 needs exactly 1100, so it sets the price.
    function test_highestLevelThatExactlyFillsSetsOnePrice() public {
        ConfidentialPriceLauncher launcher = _priceRaise(2, 0);
        _bid(alice, launcher, 600e6, 7);
        _bid(bob, launcher, 500e6, 4);
        _bid(carol, launcher, 300e6, 1);
        _settle(launcher, 4, 1100e6);

        assertEq(launcher.poolUnits(), 1100e6);
        assertEq(launcher.excessUnits(), 0);
        assertEq(usd.balanceOf(launcher.launchedPool()), 1100e6 * RATE, "the pool opens at the winners' price");
        _claimPrice(launcher, alice);
        _claimPrice(launcher, bob);
        _claimPrice(launcher, carol);

        uint256 reserve = launcher.reservedUnits();
        assertEq(_shares(launcher, alice), 600e6 * reserve / 1100e6);
        assertEq(_shares(launcher, bob), 500e6 * reserve / 1100e6);
        assertEq(_shares(launcher, carol), 0, "below the price: no tokens");
        assertEq(_clearBalanceOf(alice), 0);
        assertEq(_clearBalanceOf(bob), 0);
        assertEq(_clearBalanceOf(carol), 300e6, "below the price: all money back");
        assertEq(_clearBalanceOf(address(launcher)), 0);
    }

    /// One unit less at level 4 drops the price to level 3, and the demand above that smaller pool goes back.
    function test_oneUnitShortOfALevelFallsToTheNextOne() public {
        ConfidentialPriceLauncher launcher = _priceRaise(3, 0);
        _bid(alice, launcher, 600e6, 7);
        _bid(bob, launcher, 500e6 - 1, 4);
        _bid(carol, launcher, 300e6, 1);
        _settle(launcher, 3, 1100e6 - 1);
        assertEq(launcher.poolUnits(), 1000e6);
        assertEq(launcher.excessUnits(), 100e6 - 1);
        _claimPrice(launcher, alice);
        assertEq(_clearBalanceOf(alice), uint256(600e6) * (100e6 - 1) / (1100e6 - 1));
    }

    function test_demandAboveTheCapPoolsTheCapAndReturnsTheRest() public {
        ConfidentialPriceLauncher launcher = _priceRaise(4, 0);
        _bid(alice, launcher, 900e6, 7);
        _bid(bob, launcher, 700e6, 7);
        _bid(carol, launcher, 300e6, 6);
        _settle(launcher, 7, 1600e6);
        assertEq(launcher.poolUnits(), HIGH);
        _claimPrice(launcher, alice);
        _claimPrice(launcher, bob);
        _claimPrice(launcher, carol);
        assertEq(_clearBalanceOf(alice), uint256(900e6) * 200e6 / 1600e6);
        assertEq(_clearBalanceOf(bob), uint256(700e6) * 200e6 / 1600e6);
        assertEq(_clearBalanceOf(carol), 300e6);
        assertEq(_shares(launcher, carol), 0);
    }

    /// Everybody accepts the lowest price only, so nobody loses and one transfer per claim is enough.
    function test_everybodyAtTheLowestLevel() public {
        ConfidentialPriceLauncher launcher = _priceRaise(5, 0);
        _bid(alice, launcher, 400e6, 0);
        _bid(bob, launcher, 300e6, 0);
        _settle(launcher, 0, 700e6);
        _claimPrice(launcher, alice);
        assertEq(_shares(launcher, alice), uint256(400e6) * launcher.reservedUnits() / 700e6);
        assertEq(_clearBalanceOf(alice), 0);
    }

    function test_aMaximumAboveTheLastLevelMeansAnyPrice() public {
        ConfidentialPriceLauncher launcher = _priceRaise(6, 0);
        _bid(alice, launcher, 800e6, 255);
        _bid(bob, launcher, 600e6, 8);
        _settle(launcher, 7, HIGH);
    }

    function test_noLevelFillsOpensTwoZerosAndRefundsEveryone() public {
        ConfidentialPriceLauncher launcher = _priceRaise(7, 0);
        _bid(alice, launcher, 400e6, 7);
        _bid(bob, launcher, 300e6 - 1, 7);
        (uint8 level, uint64 units) = _closePrice(launcher);
        assertEq(level, 0);
        assertEq(units, 0);
        _assertLevelsSealed(launcher);
        _finalizePrice(launcher, 0, 0);
        _state(launcher, ConfidentialPriceLauncher.RaiseState.Refunding);
        assertEq(launcher.revealedTotal(), 0);
        assertEq(launcher.poolUnits(), 0);
        assertEq(launcher.excessUnits(), 0);
        _refundPrice(launcher, alice);
        _refundPrice(launcher, bob);
        assertEq(_clearBalanceOf(alice), 400e6);
        assertEq(_clearBalanceOf(bob), 300e6 - 1);
        assertEq(_clearBalanceOf(address(launcher)), 0);
        vm.prank(alice);
        vm.expectRevert(ConfidentialPriceLauncher.AlreadyRefunded.selector);
        launcher.refund();
    }

    function test_aRaiseNobodyJoinedEndsInRefunding() public {
        ConfidentialPriceLauncher launcher = _priceRaise(8, 3);
        (uint8 level, uint64 units) = _closePrice(launcher);
        assertEq(uint256(level) + units, 0);
        _finalizePrice(launcher, 0, 0);
        _state(launcher, ConfidentialPriceLauncher.RaiseState.Refunding);
        vm.prank(alice);
        vm.expectRevert(ConfidentialPriceLauncher.NothingToRefund.selector);
        launcher.refund();
    }

    // ---- crowd per level ----

    /// Alice alone fills level 7. Opening its demand would open her amount, so the price is the highest level with three
    /// winners, although the raise as a whole has three wallets.
    function test_aLevelWithTooFewWinnersCannotSetThePrice() public {
        ConfidentialPriceLauncher launcher = _priceRaise(9, 3);
        _bid(alice, launcher, 1400e6, 7);
        _bid(bob, launcher, 200e6, 5);
        _bid(carol, launcher, 100e6, 2);
        (uint8 level, uint64 units) = _closePrice(launcher);
        assertEq(level, 2, "the first level three wallets accept");
        assertEq(units, 1700e6);
        _assertLevelsSealed(launcher);
    }

    /// A wallet with less than the counted unit (700 / 12 USD) does not make up the numbers.
    function test_dustDoesNotCountTowardsALevelsCrowd() public {
        ConfidentialPriceLauncher launcher = _priceRaise(10, 3);
        uint64 unit = launcher.minCountedUnit();
        _bid(alice, launcher, 900e6, 7);
        _bid(bob, launcher, 500e6, 7);
        _bid(carol, launcher, unit - 1, 7);
        (uint8 level, uint64 units) = _closePrice(launcher);
        assertEq(uint256(level) + units, 0, "two counted wallets are not three");
    }

    function test_exactlyTheCountedUnitCounts() public {
        ConfidentialPriceLauncher launcher = _priceRaise(11, 3);
        uint64 unit = launcher.minCountedUnit();
        _bid(alice, launcher, 900e6, 7);
        _bid(bob, launcher, 500e6, 7);
        _bid(carol, launcher, unit, 7);
        (uint8 level, uint64 units) = _closePrice(launcher);
        assertEq(level, 7);
        assertEq(units, 1400e6 + unit);
    }

    // ---- who may set what, and when ----

    /// Zama binds an encrypted input to the wallet and contract it was made for.
    function test_aCopiedMaximumIsRefused() public {
        ConfidentialPriceLauncher launcher = _priceRaise(12, 0);
        ConfidentialPriceLauncher other = _priceRaise(13, 0);
        (externalEuint8 handle, bytes memory proof) = encryptUint8(5, address(launcher), alice);
        vm.prank(alice);
        launcher.setMaxPrice(handle, proof);
        acl.cleanTransientStorage();

        // Bob repeats Alice's transaction.
        vm.prank(bob);
        vm.expectPartialRevert(IInputVerifierErrors.InvalidSigner.selector);
        launcher.setMaxPrice(handle, proof);

        // Bob names the value the launcher stored for Alice, as if it were already his.
        externalEuint8 stored = externalEuint8.wrap(euint8.unwrap(launcher.maxLevel(alice)));
        vm.prank(bob);
        vm.expectRevert(
            abi.encodeWithSelector(FHE.SenderNotAllowedToUseHandle.selector, externalEuint8.unwrap(stored), bob)
        );
        launcher.setMaxPrice(stored, "");

        // Alice's own input does not work on another raise either.
        vm.prank(alice);
        vm.expectPartialRevert(IInputVerifierErrors.InvalidSigner.selector);
        other.setMaxPrice(handle, proof);

        assertEq(euint8.unwrap(launcher.maxLevel(bob)), bytes32(0));
    }

    function test_aMaximumIsNeededFirstAndOneContributionIsFinal() public {
        ConfidentialPriceLauncher launcher = _priceRaise(14, 0);
        euint64 wrapped = _wrap(alice, 500e6);
        vm.prank(alice);
        vm.expectRevert(ConfidentialPriceLauncher.MaxPriceNotSet.selector);
        cQuote.confidentialTransferAndCall(address(launcher), wrapped, "");

        // Until the money is in, the maximum can change. The last one counts.
        _setLevel(alice, launcher, 0);
        _setLevel(alice, launcher, 6);
        _send(alice, launcher, 800e6);
        assertEq(_clear(euint8.unwrap(launcher.maxLevel(alice))), 6);

        (externalEuint8 handle, bytes memory proof) = encryptUint8(7, address(launcher), alice);
        vm.prank(alice);
        vm.expectRevert(ConfidentialPriceLauncher.AlreadyContributed.selector);
        launcher.setMaxPrice(handle, proof);

        wrapped = _wrap(alice, 100e6);
        vm.prank(alice);
        vm.expectRevert(ConfidentialPriceLauncher.AlreadyContributed.selector);
        cQuote.confidentialTransferAndCall(address(launcher), wrapped, "");
        assertEq(launcher.contributorCount(), 1);
    }

    function test_nothingIsAcceptedAfterTheDeadline() public {
        ConfidentialPriceLauncher launcher = _priceRaise(15, 0);
        _setLevel(alice, launcher, 3);
        euint64 wrapped = _wrap(alice, 500e6);
        (externalEuint8 handle, bytes memory proof) = encryptUint8(7, address(launcher), bob);
        vm.expectRevert(ConfidentialPriceLauncher.SaleStillOpen.selector);
        launcher.close();
        vm.warp(launcher.saleDeadline());
        vm.prank(alice);
        vm.expectRevert(ConfidentialPriceLauncher.SaleClosed.selector);
        cQuote.confidentialTransferAndCall(address(launcher), wrapped, "");
        vm.prank(bob);
        vm.expectRevert(ConfidentialPriceLauncher.SaleClosed.selector);
        launcher.setMaxPrice(handle, proof);
    }

    function test_onlyTheTokenMayReportATransfer() public {
        ConfidentialPriceLauncher launcher = _priceRaise(16, 0);
        _setLevel(alice, launcher, 3);
        euint64 wrapped = _wrap(alice, 500e6);
        vm.prank(alice);
        vm.expectRevert(ConfidentialPriceLauncher.OnlyQuoteToken.selector);
        launcher.onConfidentialTransferReceived(alice, alice, wrapped, "");
    }

    function test_anAmountAboveTheWalletLimitComesBackAndCountsNowhere() public {
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(17)), LOW, HIGH, 800e6, 1 days);
        ConfidentialPriceLauncher launcher = _createPrice(cfg);
        _bid(carol, launcher, 800e6 + 1, 7);
        assertEq(_clearBalanceOf(carol), 800e6 + 1);
        for (uint8 k; k < 8; ++k) {
            (bytes32 demand,) = launcher.levelHandles(k);
            assertEq(_clear(demand), 0);
        }
        _bid(alice, launcher, 800e6, 7);
        _bid(bob, launcher, 800e6, 7);
        _settle(launcher, 7, 1600e6);
        _claimPrice(launcher, carol);
        assertEq(_shares(launcher, carol), 0);
        assertEq(_clearBalanceOf(carol), 800e6 + 1, "nothing twice");
    }

    function test_theLevelsNeedRoomBetweenTheMinimumAndTheCap() public {
        uint256 fee = portal.SALT_LOCK_FEE();
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(18)), 100, 106, 106, 1 days);
        vm.prank(creator);
        vm.expectRevert(ConfidentialPriceLauncher.InvalidCaps.selector);
        portal.newLauncher{value: fee}(address(priceFactory), abi.encode(cfg));
        cfg.hardCap = 107;
        ConfidentialPriceLauncher launcher = _createPrice(cfg);
        for (uint8 k; k < 8; ++k) {
            assertEq(launcher.poolUnitsAt(k), 100 + k);
        }
    }

    // ---- what stays sealed ----

    function test_onlyTheOwnerReadsAMaximumAndOnlyTwoValuesOpen() public {
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(19)), LOW, HIGH, HIGH, 1 days);
        cfg.auditor = auditor;
        ConfidentialPriceLauncher launcher = _createPrice(cfg);
        _bid(alice, launcher, 800e6, 7);
        _bid(bob, launcher, 700e6, 5);
        bytes32 level = euint8.unwrap(launcher.maxLevel(alice));
        bytes32 amount = euint64.unwrap(launcher.contributions(alice));

        assertTrue(acl.persistAllowed(level, alice));
        assertTrue(acl.persistAllowed(level, address(launcher)));
        address[4] memory others = [bob, creator, guardian, auditor];
        for (uint256 i; i < 4; ++i) {
            assertFalse(acl.isAllowed(level, others[i]), "a stranger can read a maximum");
        }
        assertTrue(acl.persistAllowed(amount, auditor), "the auditor reads amounts, as on other raises");
        assertFalse(acl.isAllowed(amount, bob));

        _settle(launcher, 7 - 2, 1500e6);
        _claimPrice(launcher, alice);
        _claimPrice(launcher, bob);
        _assertLevelsSealed(launcher);
        assertFalse(acl.isAllowedForDecryption(level));
        assertFalse(acl.isAllowedForDecryption(amount));
        assertTrue(acl.isAllowedForDecryption(euint8.unwrap(launcher.openedLevel())));
        assertTrue(acl.isAllowedForDecryption(euint64.unwrap(launcher.openedDemand())));
    }

    struct Trace {
        bytes32 fheOps;
        uint256 fheOpCount;
        bytes32 events;
    }

    function _startTrace() private {
        vm.startStateDiffRecording();
        vm.recordLogs();
    }

    /// @dev The FHE operations in order and the events, which is what an observer can compare. See `Inference.t.sol`.
    function _endTrace() private returns (Trace memory t) {
        Vm.AccountAccess[] memory accesses = vm.stopAndReturnStateDiff();
        Vm.Log[] memory logs = vm.getRecordedLogs();
        acl.cleanTransientStorage();
        for (uint256 i; i < accesses.length; ++i) {
            if (accesses[i].account != fheConfig.CoprocessorAddress || accesses[i].data.length < 4) continue;
            t.fheOps = keccak256(abi.encode(t.fheOps, bytes4(accesses[i].data)));
            ++t.fheOpCount;
        }
        for (uint256 i; i < logs.length; ++i) {
            t.events = keccak256(abi.encode(t.events, logs[i].emitter, logs[i].topics[0]));
        }
    }

    function _assertSame(Trace memory a, Trace memory b, string memory what) private pure {
        assertGt(a.fheOpCount, 0, "a trace without FHE operations proves nothing");
        assertEq(a.fheOpCount, b.fheOpCount, what);
        assertEq(a.fheOps, b.fheOps, what);
        assertEq(a.events, b.events, what);
    }

    function _sendTrace(address user, ConfidentialPriceLauncher launcher, uint64 amount)
        private
        returns (Trace memory)
    {
        euint64 wrapped = _wrap(user, amount);
        _startTrace();
        vm.prank(user);
        cQuote.confidentialTransferAndCall(address(launcher), wrapped, "");
        return _endTrace();
    }

    function _claimTrace(address user, ConfidentialPriceLauncher launcher) private returns (Trace memory) {
        _startTrace();
        vm.prank(user);
        launcher.claim();
        return _endTrace();
    }

    /// Whatever the hidden maximum is, and whether a wallet won or lost, an observer sees the same operations and events.
    function test_maximumsAndLosersAreNotVisibleInOperationsOrEvents() public {
        ConfidentialPriceLauncher launcher = _priceRaise(20, 3);
        address dave = address(0xDA0E);
        _bid(dave, launcher, 100e6, 7);
        _setLevel(alice, launcher, 7);
        _setLevel(bob, launcher, 0);
        _setLevel(carol, launcher, 7);
        Trace memory high = _sendTrace(alice, launcher, 700e6);
        Trace memory low = _sendTrace(bob, launcher, 700e6);
        Trace memory refused = _sendTrace(carol, launcher, HIGH + 1);
        _assertSame(high, low, "maximum 7 against maximum 0");
        _assertSame(high, refused, "accepted against refused");

        address erin = address(0xE41B);
        address frank = address(0xF4A2);
        _bid(erin, launcher, 300e6, 7);
        _bid(frank, launcher, 100e6, 7);
        _settle(launcher, 5, 1200e6);
        Trace memory winner = _claimTrace(alice, launcher);
        Trace memory loser = _claimTrace(bob, launcher);
        assertGt(_shares(launcher, alice), 0);
        assertEq(_shares(launcher, bob), 0);
        _assertSame(winner, loser, "winner against loser");
    }

    // ---- settlement ----

    function test_finalizeTakesOnlyTheTwoSignedValues() public {
        ConfidentialPriceLauncher launcher = _priceRaise(21, 0);
        _bid(alice, launcher, 600e6, 7);
        _bid(bob, launcher, 500e6, 4);
        (uint8 level, uint64 units) = _closePrice(launcher);
        bytes memory proof = _priceProof(launcher);
        vm.expectPartialRevert(IKMSVerifierErrors.KMSInvalidSigner.selector);
        launcher.finalize(level + 1, units, proof);
        vm.expectPartialRevert(IKMSVerifierErrors.KMSInvalidSigner.selector);
        launcher.finalize(level, units + 1, proof);
        vm.expectPartialRevert(IKMSVerifierErrors.KMSInvalidSigner.selector);
        launcher.finalize(0, 0, proof);
        launcher.finalize(level, units, proof);
        assertEq(launcher.clearingLevel(), 4);
        assertEq(launcher.revealedTotal(), 1100e6);
        vm.expectRevert(ConfidentialPriceLauncher.InvalidState.selector);
        launcher.finalize(level, units, proof);
        vm.expectRevert(ConfidentialPriceLauncher.QuoteNotUnwrapped.selector);
        launcher.launch();
    }

    function test_claimsPayTheChosenRecipientOnceAndOnlyContributors() public {
        ConfidentialPriceLauncher launcher = _priceRaise(22, 0);
        _bid(alice, launcher, 1500e6 - 700e6, 7);
        _bid(bob, launcher, 700e6, 7);
        _bid(carol, launcher, 100e6, 0);
        vm.prank(alice);
        vm.expectRevert(ConfidentialPriceLauncher.InvalidState.selector);
        launcher.claim();
        _settle(launcher, 7, 1500e6);

        address fresh = address(0xF4E5);
        vm.prank(carol);
        launcher.claimTo(fresh);
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(fresh), 100e6, "the loser's money goes to the address they chose");

        address relayer = address(0x5E1A7);
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 structHash =
            keccak256(abi.encode(launcher.CLAIM_TO_TYPEHASH(), bob, bob, relayer, uint256(0), deadline));
        (uint8 v, bytes32 r, bytes32 s) =
            vm.sign(BOB_PK, keccak256(abi.encodePacked("\x19\x01", launcher.domainSeparator(), structHash)));
        vm.prank(alice);
        vm.expectRevert(ConfidentialPriceLauncher.UnauthorizedRelayer.selector);
        launcher.claimToWithSig(bob, bob, relayer, deadline, abi.encodePacked(r, s, v));
        vm.prank(relayer);
        launcher.claimToWithSig(bob, bob, relayer, deadline, abi.encodePacked(r, s, v));
        acl.cleanTransientStorage();
        assertEq(_shares(launcher, bob), uint256(700e6) * launcher.reservedUnits() / 1500e6);
        assertEq(_clearBalanceOf(bob), uint256(700e6) * 100e6 / 1500e6);

        vm.prank(bob);
        vm.expectRevert(ConfidentialPriceLauncher.AlreadyClaimed.selector);
        launcher.claim();
        vm.prank(creator);
        vm.expectRevert(ConfidentialPriceLauncher.NothingToClaim.selector);
        launcher.claim();
        vm.prank(alice);
        vm.expectRevert(ConfidentialPriceLauncher.RefundUnavailable.selector);
        launcher.refund();
    }

    /// Dividends follow the tokens: a losing wallet gets none and does not shrink the winners' part.
    function test_dividendsGoToWinnersOnly() public {
        ConfidentialPriceLauncher launcher = _priceRaise(23, 0);
        _bid(alice, launcher, 600e6, 7);
        _bid(bob, launcher, 500e6, 4);
        _bid(carol, launcher, 300e6, 1);
        _settle(launcher, 4, 1100e6);
        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));
        assertEq(vault.launcher(), address(launcher));

        for (uint256 wave = 1; wave <= 2; ++wave) {
            _mintUsd(address(vault), 220e6 * RATE);
            address[3] memory users = [alice, bob, carol];
            uint256[3] memory due = [uint256(120e6), 100e6, 0];
            for (uint256 i; i < 3; ++i) {
                uint256 before = _clearBalanceOf(users[i]);
                vm.prank(users[i]);
                vault.claim();
                acl.cleanTransientStorage();
                assertEq(_clearBalanceOf(users[i]) - before, due[i]);
                assertEq(_clearClaimedTax(vault, users[i]), due[i] * wave);
            }
        }
        vm.prank(alice);
        vm.expectRevert(ConfidentialPriceLauncher.OnlyTaxVault.selector);
        launcher.getContributionForTaxVault(alice);
    }

    function test_theCreatorShareComesOutOfTheDistributedTokens() public {
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(24)), LOW, HIGH, HIGH, 1 days);
        cfg.creatorBps = 1000;
        cfg.vestingDuration = 30 days;
        ConfidentialPriceLauncher launcher = _createPrice(cfg);
        _bid(alice, launcher, 700e6, 3);
        _settle(launcher, 0, 700e6);
        assertEq(IERC20(launcher.launchedToken()).balanceOf(launcher.vestingWallet()), 50_000_000 ether);
        assertEq(launcher.reservedUnits(), 450_000_000e6);
    }

    function test_launchesOnNativeBnb() public {
        ConfidentialQuoteToken cBnb =
            new ConfidentialQuoteToken("Confidential BNB", "cBNB", "", IERC20(WBNB), fheConfig);
        NativeQuoteAdapter native = new NativeQuoteAdapter(WBNB, address(cBnb));
        vm.startPrank(guardian);
        priceFactory.setQuoteAdapterAllowed(address(native), true);
        vaultFactory.setQuoteAdapter(address(native), true);
        vm.stopPrank();
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(25)), 7e6, 14e6, 14e6, 1 days);
        cfg.quoteAdapter = address(native);
        ConfidentialPriceLauncher launcher = _createPrice(cfg);

        _setLevel(alice, launcher, 7);
        vm.deal(alice, 20 ether);
        vm.startPrank(alice);
        IWrappedNative(WBNB).deposit{value: 14 ether}();
        IERC20(WBNB).approve(address(cBnb), 14 ether);
        euint64 wrapped = cBnb.wrap(alice, 14 ether);
        cBnb.confidentialTransferAndCall(address(launcher), wrapped, "");
        vm.stopPrank();
        acl.cleanTransientStorage();

        (uint8 level, uint64 units) = _closePrice(launcher);
        assertEq(level, 7);
        _finalizePrice(launcher, level, units);
        bytes32 id = launcher.unwrapRequestId();
        cBnb.finalizeUnwrap(id, units, _proof(id));
        launcher.launch();
        _state(launcher, ConfidentialPriceLauncher.RaiseState.Launched);
        assertEq(IERC20(WBNB).balanceOf(launcher.launchedPool()), 14 ether);
        assertEq(address(launcher).balance, 0);
    }

    // ---- ways out ----

    function test_aCloseZamaNeverAnswersRefundsEveryone() public {
        ConfidentialPriceLauncher launcher = _priceRaise(26, 0);
        _bid(alice, launcher, 800e6, 7);
        _bid(bob, launcher, 100e6, 0);
        _closePrice(launcher);
        vm.warp(launcher.closedAt() + launcher.CLOSE_TIMEOUT() - 1);
        vm.expectRevert(ConfidentialPriceLauncher.CloseNotTimedOut.selector);
        launcher.abortStalledClose();
        vm.warp(launcher.closedAt() + launcher.CLOSE_TIMEOUT());
        launcher.abortStalledClose();
        _refundPrice(launcher, alice);
        _refundPrice(launcher, bob);
        assertEq(_clearBalanceOf(alice), 800e6);
        assertEq(_clearBalanceOf(bob), 100e6);
        assertEq(_clearBalanceOf(address(launcher)), 0);
    }

    function test_aLaunchFlapRefusesRefundsWinnersAndLosersInFull() public {
        ConfidentialPriceLauncher launcher = _priceRaise(27, 0);
        _bid(alice, launcher, 900e6, 7);
        _bid(bob, launcher, 700e6, 7);
        _bid(carol, launcher, 300e6, 2);
        (uint8 level, uint64 units) = _closePrice(launcher);
        _finalizePrice(launcher, level, units);
        _finishPriceUnwrap(launcher);
        _setPriceFloor(10_000);
        vm.expectRevert();
        launcher.launch();
        vm.expectRevert(ConfidentialPriceLauncher.AbortDelayNotElapsed.selector);
        launcher.abortLaunch();
        vm.warp(launcher.finalizedAt() + launcher.ABORT_LAUNCH_DELAY());
        launcher.abortLaunch();
        acl.cleanTransientStorage();
        _refundPrice(launcher, alice);
        _refundPrice(launcher, bob);
        _refundPrice(launcher, carol);
        assertEq(_clearBalanceOf(alice), 900e6);
        assertEq(_clearBalanceOf(bob), 700e6);
        assertEq(_clearBalanceOf(carol), 300e6);
        assertEq(_clearBalanceOf(address(launcher)), 0);
    }

    function test_aStuckUnwrapIsCancelledAndRefundsEveryone() public {
        CancellableConfidentialQuoteToken token =
            new CancellableConfidentialQuoteToken("Cancellable cUSD", "ccUSD", "", IERC20(address(usd)), fheConfig);
        Erc20QuoteAdapter cAdapter = new Erc20QuoteAdapter(address(usd), address(token));
        vm.prank(guardian);
        priceFactory.setQuoteAdapterAllowed(address(cAdapter), true);
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(28)), LOW, HIGH, HIGH, 1 days);
        cfg.quoteAdapter = address(cAdapter);
        ConfidentialPriceLauncher launcher = _createPrice(cfg);
        address[2] memory users = [alice, bob];
        uint64[2] memory amounts = [uint64(900e6), 200e6];
        for (uint256 i; i < 2; ++i) {
            _setLevel(users[i], launcher, i == 0 ? 2 : 0);
            _mintUsd(users[i], amounts[i] * RATE);
            vm.startPrank(users[i]);
            usd.approve(address(token), amounts[i] * RATE);
            euint64 wrapped = token.wrap(users[i], amounts[i] * RATE);
            token.confidentialTransferAndCall(address(launcher), wrapped, "");
            vm.stopPrank();
            acl.cleanTransientStorage();
        }
        (uint8 level, uint64 units) = _closePrice(launcher);
        assertEq(level, 2);
        _finalizePrice(launcher, level, units);
        vm.warp(launcher.finalizedAt() + launcher.ABORT_LAUNCH_DELAY());
        launcher.abortLaunch();
        acl.cleanTransientStorage();
        for (uint256 i; i < 2; ++i) {
            _refundPrice(launcher, users[i]);
            assertEq(_clear(euint64.unwrap(token.confidentialBalanceOf(users[i]))), amounts[i]);
        }
    }

    // ---- deployment limits ----

    function test_theLauncherAndItsLibrariesFitTheCodeSizeLimit() public view {
        address impl = priceFactory.beaconImplementation();
        assertLe(impl.code.length, 24_576);
        assertEq(ConfidentialPriceLauncher(payable(impl)).version(), "price-v0.1.0");
    }
}
