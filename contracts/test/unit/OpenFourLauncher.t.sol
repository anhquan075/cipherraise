// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {
    OpenFourCrowdLauncher,
    OpenFourCreateArgs,
    OpenFourInitParams,
    OpenFourRaiseConfig
} from "src/adapters/OpenFourCrowdLauncher.sol";
import {OpenFourCrowdLauncherFactory} from "src/adapters/OpenFourCrowdLauncherFactory.sol";
import {CancellableConfidentialQuoteToken} from "src/quote/CancellableConfidentialQuoteToken.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {Erc20QuoteAdapter} from "src/quote/Erc20QuoteAdapter.sol";
import {MockOpenFourCore} from "../mocks/MockOpenFourCore.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

contract OpenFourLauncherTest is BaseUnitTest {
    uint256 internal constant CORE_SIGNER_PK = 0x51671E2;
    uint256 internal constant PRESET_ID = 1;
    uint256 internal constant MAX_SUPPLY = 1_000_000_000 ether;
    uint256 internal constant SALE_AMOUNT = 800_000_000 ether;

    MockOpenFourCore internal core;
    OpenFourCrowdLauncherFactory internal ofFactory;
    uint256 internal nextRequestId = 1;

    function setUp() public override {
        super.setUp();
        core = new MockOpenFourCore(vm.addr(CORE_SIGNER_PK));
        address[] memory adapters = new address[](1);
        adapters[0] = address(adapter);
        ofFactory = new OpenFourCrowdLauncherFactory(address(core), address(shareDeployer), fheConfig, adapters);
    }

    // ---- helpers ----

    function _config(uint64 minRaise, uint64 hardCap, uint64 walletCap, uint16 creatorBps, uint32 vesting)
        internal
        view
        returns (OpenFourRaiseConfig memory)
    {
        return OpenFourRaiseConfig({
            name: "Cipher Token",
            symbol: "CIPH",
            meta: "ipfs://cipher-meta",
            minRaise: minRaise,
            hardCap: hardCap,
            walletCap: walletCap,
            saleDuration: 1 days,
            quoteAdapter: address(adapter),
            auditor: address(0),
            creatorBps: creatorBps,
            vestingDuration: vesting,
            presetId: PRESET_ID,
            maxSupply: MAX_SUPPLY,
            saleAmount: SALE_AMOUNT,
            paramsHash: keccak256(abi.encode(bytes(""), bytes(""), bytes(""), bytes(""), bytes(""), bytes(""))),
            minContributors: 0
        });
    }

    function _create(OpenFourRaiseConfig memory cfg) internal returns (OpenFourCrowdLauncher launcher) {
        vm.prank(creator);
        launcher = OpenFourCrowdLauncher(ofFactory.create(cfg));
        acl.cleanTransientStorage();
    }

    function _contribute(address user, OpenFourCrowdLauncher launcher, uint64 amount6Dec) internal {
        euint64 wrapped = _wrap(user, amount6Dec);
        vm.prank(user);
        cQuote.confidentialTransferAndCall(address(launcher), wrapped, "");
        acl.cleanTransientStorage();
    }

    function _finalize(OpenFourCrowdLauncher launcher, uint64 total) internal {
        vm.warp(launcher.saleDeadline());
        launcher.close();
        bytes32 handle = euint64.unwrap(launcher.totalRaised());
        launcher.finalize(total, kms.signDecryptionProof(vm, KMS_SIGNER_PK, handle, total));
        bytes32 reqId = launcher.unwrapRequestId();
        if (reqId != bytes32(0)) {
            cQuote.finalizeUnwrap(reqId, total, kms.signDecryptionProof(vm, KMS_SIGNER_PK, reqId, total));
        }
    }

    function _base(string memory name_, string memory symbol_, address quote, uint256 raiseAmount, uint256 fee)
        internal
        returns (OpenFourCreateArgs memory a)
    {
        a.requestId = nextRequestId++;
        a.presetId = PRESET_ID;
        a.validTimestamp = block.timestamp + 1 hours;
        a.createFee = fee;
        a.initParams = OpenFourInitParams({
            name: name_,
            symbol: symbol_,
            tokenUri: "ipfs://cipher-meta",
            maxSupply: MAX_SUPPLY,
            saleAmount: SALE_AMOUNT,
            raiseAmount: raiseAmount,
            quoteAsset: quote,
            tokenSalt: bytes32(0),
            tokenParams: "",
            vaultParams: "",
            curveParams: "",
            tradeParams: "",
            migrateParams: "",
            customDataParams: ""
        });
    }

    function _args(string memory name_, string memory symbol_, address quote, uint256 raiseAmount, uint256 fee)
        internal
        returns (bytes memory)
    {
        return abi.encode(_base(name_, symbol_, quote, raiseAmount, fee));
    }

    function _expectRejected(OpenFourCrowdLauncher launcher, OpenFourCreateArgs memory a, string memory reason)
        internal
    {
        bytes memory enc = abi.encode(a);
        bytes memory sig = _sign(CORE_SIGNER_PK, address(launcher), enc);
        vm.expectRevert(abi.encodeWithSelector(OpenFourCrowdLauncher.InvalidCreateArgs.selector, reason));
        launcher.launch(enc, sig);
    }

    function _readyLauncher(uint64 total) internal returns (OpenFourCrowdLauncher launcher) {
        launcher = _create(_config(300e6, 2000e6, 1000e6, 0, 0));
        _contribute(alice, launcher, total);
        _finalize(launcher, total);
    }

    function _sign(uint256 pk, address caller, bytes memory createArgs) internal view returns (bytes memory) {
        bytes32 digest =
            keccak256(abi.encodePacked("createOpenFourToken", block.chainid, caller, keccak256(createArgs)));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, MessageHashUtils.toEthSignedMessageHash(digest));
        return abi.encodePacked(r, s, v);
    }

    /// @dev Largest raiseAmount the launcher accepts for `total`: the budget then covers the curve after the fee.
    function _raise(uint64 total) internal pure returns (uint256) {
        return (uint256(total) * RATE * 9_900) / 10_000;
    }

    function _goodLaunch(OpenFourCrowdLauncher launcher, uint64 total) internal {
        bytes memory a = _args("Cipher Token", "CIPH", address(usd), _raise(total), 0);
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(launcher), a));
    }

    function _claimLeftover(OpenFourCrowdLauncher launcher, address who, address to) internal {
        vm.prank(who);
        launcher.claimLeftoverTo(to);
        acl.cleanTransientStorage();
    }

    function _share(OpenFourCrowdLauncher launcher, address holder) internal view returns (uint256) {
        return executor.clearValue(
            euint64.unwrap(ConfidentialQuoteToken(launcher.shareToken()).confidentialBalanceOf(holder))
        );
    }

    // ---- tests ----

    function test_fullRaiseCreatesTokenOnCoreBuysWithWholeTotalAndSharesProRata() public {
        OpenFourCrowdLauncher launcher = _create(_config(300e6, 2000e6, 1000e6, 0, 0));
        assertEq(launcher.version(), "openfour-v1.4.0");
        _contribute(alice, launcher, 500e6);
        _contribute(bob, launcher, 300e6);
        _contribute(carol, launcher, 200e6);
        _finalize(launcher, 1000e6);

        _goodLaunch(launcher, 1000e6);

        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Launched));
        address token = launcher.launchedToken();
        (address tokenCreator,,,,,,) = core.infos(token);
        assertEq(tokenCreator, address(launcher), "the launcher is the token's creator on Core");
        (,,,,,, bool migrated) = core.infos(token);
        assertTrue(migrated, "the buy sold the curve out");
        assertEq(launcher.reservedTokens(), SALE_AMOUNT, "the launcher holds the whole sale amount");
        assertEq(IERC20(address(usd)).balanceOf(address(core)), 990 ether, "Core kept exactly the raise amount");
        assertEq(launcher.leftoverWei(), 10 ether, "the budget minus the raise came back");
        assertEq(launcher.leftoverUnits(), 10e6);
        assertEq(IERC20(address(usd)).balanceOf(address(launcher)), 0, "the leftover is wrapped, no plain quote left");
        assertEq(_clearBalanceOf(address(launcher)), 10e6, "the launcher holds the leftover as cQuote");

        vm.prank(alice);
        launcher.claim();
        acl.cleanTransientStorage();
        vm.prank(bob);
        launcher.claim();
        acl.cleanTransientStorage();
        address fresh = address(0xF00D01);
        vm.prank(carol);
        launcher.claimTo(fresh);
        acl.cleanTransientStorage();

        uint256 units = launcher.reservedUnits();
        assertEq(_share(launcher, alice), units / 2);
        assertEq(_share(launcher, bob), (units * 3) / 10);
        assertEq(_share(launcher, fresh), units / 5);

        vm.prank(alice);
        vm.expectRevert(OpenFourCrowdLauncher.AlreadyClaimed.selector);
        launcher.claim();
    }

    function test_creatorTrancheIsAShareOfWhatTheBuyReturned() public {
        OpenFourCrowdLauncher launcher = _create(_config(300e6, 2000e6, 1000e6, 1000, 30 days));
        assertEq(launcher.creatorTranche(), 0, "unknown before the buy");
        _contribute(alice, launcher, 400e6);
        _contribute(bob, launcher, 600e6);
        _finalize(launcher, 1000e6);
        _goodLaunch(launcher, 1000e6);

        uint256 bought = launcher.reservedTokens();
        assertEq(launcher.creatorTranche(), bought / 10);
        assertEq(IERC20(launcher.launchedToken()).balanceOf(launcher.vestingWallet()), bought / 10);
    }

    function test_launchRevertsBeforeTheQuoteIsUnwrappedAndBeforeFinalize() public {
        OpenFourCrowdLauncher launcher = _create(_config(300e6, 2000e6, 1000e6, 0, 0));
        _contribute(alice, launcher, 500e6);
        bytes memory a = _args("Cipher Token", "CIPH", address(usd), _raise(500e6), 0);
        bytes memory sig = _sign(CORE_SIGNER_PK, address(launcher), a);

        vm.expectRevert(OpenFourCrowdLauncher.InvalidState.selector);
        launcher.launch(a, sig);

        vm.warp(launcher.saleDeadline());
        launcher.close();
        bytes32 handle = euint64.unwrap(launcher.totalRaised());
        launcher.finalize(500e6, kms.signDecryptionProof(vm, KMS_SIGNER_PK, handle, 500e6));
        vm.expectRevert(OpenFourCrowdLauncher.QuoteNotUnwrapped.selector);
        launcher.launch(a, sig);
    }

    function test_signatureFromTheWrongSignerOrForAnotherCallerIsRejected() public {
        OpenFourCrowdLauncher launcher = _create(_config(300e6, 2000e6, 1000e6, 0, 0));
        _contribute(alice, launcher, 500e6);
        _finalize(launcher, 500e6);
        bytes memory a = _args("Cipher Token", "CIPH", address(usd), _raise(500e6), 0);

        vm.expectRevert(MockOpenFourCore.BadSignature.selector);
        launcher.launch(a, _sign(0xBAD, address(launcher), a));

        vm.expectRevert(MockOpenFourCore.BadSignature.selector);
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(0xBEEF), a));

        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Unwrapping), "nothing changed");
    }

    function test_launcherRejectsArgumentsThatDoNotMatchTheRaise() public {
        OpenFourCrowdLauncher launcher = _create(_config(300e6, 2000e6, 1000e6, 0, 0));
        _contribute(alice, launcher, 500e6);
        _finalize(launcher, 500e6);
        uint256 total = _raise(500e6);

        bytes memory a = _args("Other Name", "CIPH", address(usd), total, 0);
        vm.expectRevert(abi.encodeWithSelector(OpenFourCrowdLauncher.InvalidCreateArgs.selector, "name"));
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(launcher), a));

        a = _args("Cipher Token", "XXXX", address(usd), total, 0);
        vm.expectRevert(abi.encodeWithSelector(OpenFourCrowdLauncher.InvalidCreateArgs.selector, "symbol"));
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(launcher), a));

        a = _args("Cipher Token", "CIPH", address(0xDEAD), total, 0);
        vm.expectRevert(abi.encodeWithSelector(OpenFourCrowdLauncher.InvalidCreateArgs.selector, "quoteAsset"));
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(launcher), a));

        a = _args("Cipher Token", "CIPH", address(usd), total + 1, 0);
        vm.expectRevert(abi.encodeWithSelector(OpenFourCrowdLauncher.InvalidCreateArgs.selector, "raiseAmount"));
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(launcher), a));

        a = _args("Cipher Token", "CIPH", address(usd), total, 1);
        vm.expectRevert(abi.encodeWithSelector(OpenFourCrowdLauncher.InvalidCreateArgs.selector, "createFee"));
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(launcher), a));
    }

    function test_buyThatDoesNotSellTheCurveOutReverts() public {
        OpenFourCrowdLauncher launcher = _readyLauncher(500e6);
        core.setBuyCapOverride(100 ether); // the venue takes only 100 of 500
        uint256 expectedBought = (99 ether * SALE_AMOUNT) / _raise(500e6);

        bytes memory a = _args("Cipher Token", "CIPH", address(usd), _raise(500e6), 0);
        bytes memory sig = _sign(CORE_SIGNER_PK, address(launcher), a);
        vm.expectRevert(
            abi.encodeWithSelector(OpenFourCrowdLauncher.CurveNotSoldOut.selector, expectedBought, SALE_AMOUNT)
        );
        launcher.launch(a, sig);
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Unwrapping));
    }

    function test_tokensReachingTheLauncherBeforeTheBuyCannotFakeASellOut() public {
        OpenFourCrowdLauncher launcher = _readyLauncher(500e6);
        core.setMintOnCreate(SALE_AMOUNT); // a full sale amount lands before the buy
        core.setBuyCapOverride(100 ether); // and the buy itself is partial
        uint256 expectedBought = (99 ether * SALE_AMOUNT) / _raise(500e6);

        bytes memory a = _args("Cipher Token", "CIPH", address(usd), _raise(500e6), 0);
        bytes memory sig = _sign(CORE_SIGNER_PK, address(launcher), a);
        vm.expectRevert(
            abi.encodeWithSelector(OpenFourCrowdLauncher.CurveNotSoldOut.selector, expectedBought, SALE_AMOUNT)
        );
        launcher.launch(a, sig);
    }

    function test_raiseAmountMustCoverTheCurveAndNotBeTooThin() public {
        OpenFourCrowdLauncher launcher = _readyLauncher(500e6);
        uint256 quoteWei = 500e6 * RATE;
        uint256 lowest = (quoteWei * 9_000) / 10_000;

        _expectRejected(launcher, _base("Cipher Token", "CIPH", address(usd), _raise(500e6) + 1, 0), "raiseAmount");
        _expectRejected(launcher, _base("Cipher Token", "CIPH", address(usd), lowest - 1, 0), "raiseAmount");

        // The lowest accepted raise still sells out; the other 10% comes back as leftover.
        bytes memory a = _args("Cipher Token", "CIPH", address(usd), lowest, 0);
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(launcher), a));
        assertEq(launcher.reservedTokens(), SALE_AMOUNT);
        assertEq(launcher.leftoverWei(), quoteWei - lowest);
        assertEq(launcher.leftoverUnits(), 50e6);
    }

    function test_abortLaunchOpensRefundsAfterTheDelay() public {
        OpenFourCrowdLauncher launcher = _create(_config(300e6, 2000e6, 1000e6, 0, 0));
        _contribute(alice, launcher, 500e6);
        _finalize(launcher, 500e6);

        vm.expectRevert(OpenFourCrowdLauncher.AbortDelayNotElapsed.selector);
        launcher.abortLaunch();

        vm.warp(block.timestamp + 24 hours);
        launcher.abortLaunch();
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Refunding));

        vm.prank(alice);
        launcher.refund();
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(alice), 500e6, "alice got her whole contribution back");
    }

    // ---- minContributors (CheckingCrowd) and cancellable unwrap ----

    function _minCrowdConfig(uint64 minRaise, uint64 hardCap, uint64 walletCap, uint16 minContrib)
        internal
        view
        returns (OpenFourRaiseConfig memory cfg)
    {
        cfg = _config(minRaise, hardCap, walletCap, 0, 0);
        cfg.minContributors = minContrib;
    }

    function _openCrowdCheck(OpenFourCrowdLauncher launcher) internal returns (bytes32 countHandle) {
        vm.warp(launcher.saleDeadline());
        launcher.close();
        countHandle = euint64.unwrap(launcher.nonzeroCount());
    }

    function test_minContributorsRejectsTwoWhaleConfig() public {
        // (3 - 1) * 500 == 1000 >= hardCap, so two wallets could fill the raise alone.
        OpenFourRaiseConfig memory cfg = _minCrowdConfig(500e6, 1000e6, 500e6, 3);
        vm.prank(creator);
        vm.expectRevert(OpenFourCrowdLauncher.InvalidCaps.selector);
        ofFactory.create(cfg);
    }

    function test_belowMinContributorsSealsTotalAndRefunds() public {
        // minCountedUnit = 900e6 / (3 * 4) = 75e6
        OpenFourCrowdLauncher launcher = _create(_minCrowdConfig(900e6, 1000e6, 400e6, 3));
        assertEq(launcher.minCountedUnit(), 75e6);
        _contribute(alice, launcher, 400e6);
        _contribute(bob, launcher, 400e6);

        bytes32 countHandle = _openCrowdCheck(launcher);
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.CheckingCrowd));
        assertFalse(acl.isAllowedForDecryption(euint64.unwrap(launcher.totalRaised())), "total stays sealed");
        assertEq(executor.clearValue(countHandle), 2);

        launcher.confirmCrowd(2, kms.signDecryptionProof(vm, KMS_SIGNER_PK, countHandle, 2));
        assertTrue(launcher.crowdFailed());
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Refunding));
        assertFalse(acl.isAllowedForDecryption(euint64.unwrap(launcher.totalRaised())), "total remains sealed");

        vm.prank(alice);
        launcher.refund();
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(alice), 400e6);
        vm.prank(bob);
        launcher.refund();
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(bob), 400e6);
    }

    function test_dustWalletsAndRepeatDepositsCountOnceAtMost() public {
        OpenFourCrowdLauncher launcher = _create(_minCrowdConfig(900e6, 1000e6, 400e6, 3));
        _contribute(alice, launcher, 40e6);
        _contribute(alice, launcher, 40e6); // crosses the 75e6 unit across two calls: counts once
        address[4] memory dusts = [address(0xD1), address(0xD2), address(0xD3), address(0xD4)];
        for (uint256 i; i < dusts.length; ++i) {
            _contribute(dusts[i], launcher, 1e6);
        }
        assertEq(executor.clearValue(euint64.unwrap(launcher.nonzeroCount())), 1);
    }

    function test_confirmCrowdPassResetsClosedAtOpensTotalAndLetsFinalizeRun() public {
        OpenFourCrowdLauncher launcher = _create(_minCrowdConfig(300e6, 1000e6, 400e6, 3));
        _contribute(alice, launcher, 150e6);
        _contribute(bob, launcher, 150e6);
        _contribute(carol, launcher, 150e6);

        bytes32 countHandle = _openCrowdCheck(launcher);
        // Confirm just before the timeout: closedAt must restart, so an immediate abort is refused.
        vm.warp(launcher.closedAt() + launcher.CLOSE_TIMEOUT() - 10);
        launcher.confirmCrowd(3, kms.signDecryptionProof(vm, KMS_SIGNER_PK, countHandle, 3));

        assertFalse(launcher.crowdFailed());
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Closing));
        assertEq(launcher.closedAt(), uint64(block.timestamp));
        assertTrue(acl.isAllowedForDecryption(euint64.unwrap(launcher.totalRaised())));
        vm.expectRevert(OpenFourCrowdLauncher.CloseNotTimedOut.selector);
        launcher.abortStalledClose();

        bytes32 totalHandle = euint64.unwrap(launcher.totalRaised());
        launcher.finalize(450e6, kms.signDecryptionProof(vm, KMS_SIGNER_PK, totalHandle, 450e6));
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Unwrapping));
    }

    function test_confirmCrowdRejectsAWrongCountAndAWrongState() public {
        OpenFourCrowdLauncher launcher = _create(_minCrowdConfig(300e6, 1000e6, 400e6, 3));
        _contribute(alice, launcher, 150e6);
        bytes memory early = kms.signDecryptionProof(vm, KMS_SIGNER_PK, bytes32(uint256(1)), 3);

        vm.expectRevert(OpenFourCrowdLauncher.InvalidState.selector);
        launcher.confirmCrowd(3, early);

        bytes32 countHandle = _openCrowdCheck(launcher);
        // The proof signs a count of 1; claiming 3 must not verify.
        bytes memory proofForOne = kms.signDecryptionProof(vm, KMS_SIGNER_PK, countHandle, 1);
        vm.expectRevert();
        launcher.confirmCrowd(3, proofForOne);
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.CheckingCrowd));
    }

    function test_abortStalledCloseWorksFromCheckingCrowd() public {
        OpenFourCrowdLauncher launcher = _create(_minCrowdConfig(300e6, 1000e6, 400e6, 3));
        _contribute(alice, launcher, 150e6);
        _openCrowdCheck(launcher);

        vm.expectRevert(OpenFourCrowdLauncher.CloseNotTimedOut.selector);
        launcher.abortStalledClose();

        vm.warp(launcher.closedAt() + launcher.CLOSE_TIMEOUT());
        launcher.abortStalledClose();
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Refunding));
        assertFalse(launcher.crowdFailed(), "a timeout abort is not a failed crowd check");

        vm.prank(alice);
        launcher.refund();
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(alice), 150e6);
    }

    function test_abortLaunchCancelsAStalledUnwrapOnACancellableWrapper() public {
        CancellableConfidentialQuoteToken cancellable =
            new CancellableConfidentialQuoteToken("Cancellable cUSD", "ccUSD", "", IERC20(address(usd)), fheConfig);
        Erc20QuoteAdapter cAdapter = new Erc20QuoteAdapter(address(usd), address(cancellable));
        address[] memory adapters = new address[](1);
        adapters[0] = address(cAdapter);
        OpenFourCrowdLauncherFactory cFactory =
            new OpenFourCrowdLauncherFactory(address(core), address(shareDeployer), fheConfig, adapters);

        OpenFourRaiseConfig memory cfg = _config(300e6, 2000e6, 1000e6, 0, 0);
        cfg.quoteAdapter = address(cAdapter);
        vm.prank(creator);
        OpenFourCrowdLauncher launcher = OpenFourCrowdLauncher(cFactory.create(cfg));
        acl.cleanTransientStorage();

        uint256 raw = uint256(500e6) * RATE;
        usd.mint(alice, raw);
        vm.startPrank(alice);
        usd.approve(address(cancellable), raw);
        euint64 wrapped = cancellable.wrap(alice, raw);
        cancellable.confidentialTransferAndCall(address(launcher), wrapped, "");
        vm.stopPrank();
        acl.cleanTransientStorage();

        vm.warp(launcher.saleDeadline());
        launcher.close();
        bytes32 totalHandle = euint64.unwrap(launcher.totalRaised());
        launcher.finalize(500e6, kms.signDecryptionProof(vm, KMS_SIGNER_PK, totalHandle, 500e6));
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Unwrapping));
        bytes32 reqId = launcher.unwrapRequestId();
        assertTrue(reqId != bytes32(0));

        // The KMS never completes finalizeUnwrap. Before the delay the abort is refused.
        vm.expectRevert(OpenFourCrowdLauncher.AbortDelayNotElapsed.selector);
        launcher.abortLaunch();

        vm.warp(launcher.finalizedAt() + 24 hours);
        vm.prank(carol);
        launcher.abortLaunch();
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Refunding));
        assertTrue(cancellable.unwrapCancelled(reqId));

        vm.prank(alice);
        launcher.refund();
        acl.cleanTransientStorage();
        assertEq(executor.clearValue(euint64.unwrap(cancellable.confidentialBalanceOf(alice))), 500e6);
    }

    function test_belowMinRaiseRefundsAndNeverLaunches() public {
        OpenFourCrowdLauncher launcher = _create(_config(300e6, 2000e6, 1000e6, 0, 0));
        _contribute(alice, launcher, 100e6);
        _finalize(launcher, 100e6);
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Refunding));

        vm.prank(alice);
        launcher.refund();
        acl.cleanTransientStorage();
        assertEq(_clearBalanceOf(alice), 100e6);
    }

    function test_factoryRejectsUnlistedAdapterAndLaunchersCannotBeReinitialized() public {
        OpenFourRaiseConfig memory cfg = _config(300e6, 2000e6, 1000e6, 0, 0);
        cfg.quoteAdapter = address(0xABCD);
        vm.expectRevert(abi.encodeWithSelector(OpenFourCrowdLauncherFactory.UnsupportedQuoteAdapter.selector, address(0xABCD)));
        ofFactory.create(cfg);

        OpenFourCrowdLauncher launcher = _create(_config(300e6, 2000e6, 1000e6, 0, 0));
        OpenFourRaiseConfig memory again = _config(300e6, 2000e6, 1000e6, 0, 0);
        vm.expectRevert();
        launcher.initialize(address(core), creator, address(shareDeployer), fheConfig, again);
    }

    function test_contributionHandleIsReadableOnlyByTheContributor() public {
        OpenFourCrowdLauncher launcher = _create(_config(300e6, 2000e6, 1000e6, 0, 0));
        _contribute(alice, launcher, 500e6);
        _contribute(bob, launcher, 200e6);
        bytes32 aliceHandle = euint64.unwrap(launcher.contributions(alice));
        assertTrue(acl.isAllowed(aliceHandle, alice), "the contributor can decrypt her own");
        assertFalse(acl.isAllowed(aliceHandle, bob), "another contributor cannot");
        assertFalse(acl.isAllowed(aliceHandle, address(0xBAD)), "a stranger cannot");
        assertEq(launcher.revealedTotal(), 0, "nothing is public before close");
    }

    function test_quoteSentToTheLauncherNeitherBlocksTheLaunchNorChangesTheLeftover() public {
        OpenFourCrowdLauncher launcher = _readyLauncher(500e6);
        usd.mint(address(this), 100 ether);
        IERC20(address(usd)).transfer(address(launcher), 100 ether);
        _goodLaunch(launcher, 500e6);
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Launched));
        assertEq(launcher.leftoverWei(), 500e6 * RATE - _raise(500e6), "only Core's refund counts as leftover");
        assertEq(launcher.leftoverUnits(), 5e6);
        assertEq(IERC20(address(usd)).balanceOf(address(launcher)), 100 ether, "the donation just sits there");
    }

    function test_leftoverClaimsAreProRataFlooredAndNeverExceedTheReserve() public {
        OpenFourCrowdLauncher launcher = _create(_config(300e6, 2000e6, 1000e6, 0, 0));
        uint64 aIn = 333_000_001;
        uint64 bIn = 333_000_001;
        uint64 cIn = 333_999_998;
        _contribute(alice, launcher, aIn);
        _contribute(bob, launcher, bIn);
        _contribute(carol, launcher, cIn);
        _finalize(launcher, 1000e6);
        _goodLaunch(launcher, 1000e6);

        uint256 units = launcher.leftoverUnits();
        assertEq(units, 10e6);
        address fresh = address(0xF00D02);
        _claimLeftover(launcher, alice, alice);
        _claimLeftover(launcher, bob, bob);
        _claimLeftover(launcher, carol, fresh);

        uint256 aGot = _clearBalanceOf(alice);
        uint256 bGot = _clearBalanceOf(bob);
        uint256 cGot = _clearBalanceOf(fresh);
        assertEq(aGot, (uint256(aIn) * units) / 1000e6);
        assertEq(bGot, (uint256(bIn) * units) / 1000e6);
        assertEq(cGot, (uint256(cIn) * units) / 1000e6);
        assertLe(aGot + bGot + cGot, units, "claims never exceed the reserve");
        assertEq(_clearBalanceOf(address(launcher)), units - aGot - bGot - cGot, "only floor dust remains");

        vm.prank(alice);
        vm.expectRevert(OpenFourCrowdLauncher.AlreadyClaimed.selector);
        launcher.claimLeftoverTo(alice);
    }

    function test_contributorFlagsAreTrackedIndependently() public {
        OpenFourCrowdLauncher launcher = _create(_config(300e6, 2000e6, 1000e6, 0, 0));
        assertFalse(launcher.hasContributed(alice));
        _contribute(alice, launcher, 500e6);
        _contribute(alice, launcher, 100e6);
        _contribute(bob, launcher, 400e6);
        assertEq(launcher.contributorCount(), 2, "a repeat contribution is not a new contributor");
        assertTrue(launcher.hasContributed(alice));
        assertFalse(launcher.claimed(alice));
        assertFalse(launcher.leftoverClaimed(alice));
        assertFalse(launcher.refunded(alice));

        _finalize(launcher, 1000e6);
        _goodLaunch(launcher, 1000e6);

        vm.prank(alice);
        launcher.claim();
        acl.cleanTransientStorage();
        assertTrue(launcher.claimed(alice));
        assertFalse(launcher.leftoverClaimed(alice), "claiming the share leaves the leftover claimable");

        _claimLeftover(launcher, alice, alice);
        assertTrue(launcher.leftoverClaimed(alice));
        assertTrue(launcher.claimed(alice));
        assertTrue(launcher.hasContributed(alice));
        assertFalse(launcher.refunded(alice));
        assertFalse(launcher.claimed(bob) || launcher.leftoverClaimed(bob), "flags are per contributor");

        _claimLeftover(launcher, bob, bob);
        assertTrue(launcher.leftoverClaimed(bob));
        assertFalse(launcher.claimed(bob), "claiming the leftover leaves the share claimable");
    }

    function test_refundSetsOnlyTheRefundedFlag() public {
        OpenFourCrowdLauncher launcher = _create(_config(300e6, 2000e6, 1000e6, 0, 0));
        _contribute(alice, launcher, 100e6);
        _finalize(launcher, 100e6);

        vm.prank(alice);
        launcher.refund();
        acl.cleanTransientStorage();
        assertTrue(launcher.refunded(alice));
        assertTrue(launcher.hasContributed(alice));
        assertFalse(launcher.claimed(alice) || launcher.leftoverClaimed(alice));

        vm.prank(alice);
        vm.expectRevert(OpenFourCrowdLauncher.AlreadyRefunded.selector);
        launcher.refund();
    }

    function test_leftoverGoesOnlyToContributorsAndStaysPrivate() public {
        OpenFourCrowdLauncher launcher = _create(_config(300e6, 2000e6, 1000e6, 0, 0));
        _contribute(alice, launcher, 600e6);
        _contribute(bob, launcher, 400e6);
        _finalize(launcher, 1000e6);

        vm.prank(alice);
        vm.expectRevert(OpenFourCrowdLauncher.InvalidState.selector);
        launcher.claimLeftoverTo(alice);

        _goodLaunch(launcher, 1000e6);

        vm.prank(alice);
        vm.expectRevert(OpenFourCrowdLauncher.ZeroAddress.selector);
        launcher.claimLeftoverTo(address(0));

        address stranger = address(0x5742);
        _claimLeftover(launcher, stranger, stranger);
        assertEq(_clearBalanceOf(stranger), 0, "a non-contributor gets nothing");

        _claimLeftover(launcher, alice, alice);
        assertEq(_clearBalanceOf(alice), 6e6);
        bytes32 aliceHandle = euint64.unwrap(cQuote.confidentialBalanceOf(alice));
        assertTrue(acl.isAllowed(aliceHandle, alice), "the contributor can decrypt her leftover");
        assertFalse(acl.isAllowed(aliceHandle, bob), "another contributor cannot");
        assertFalse(acl.isAllowed(aliceHandle, stranger), "a stranger cannot");

        // The token share claim is separate and still works after the leftover claim.
        vm.prank(alice);
        launcher.claim();
        acl.cleanTransientStorage();
        assertEq(_share(launcher, alice), (uint256(launcher.reservedUnits()) * 6) / 10);
    }

    function test_leftoverBelowOneUnitStaysAsDustAndCannotBeClaimed() public {
        OpenFourCrowdLauncher launcher = _create(_config(50, 2000e6, 1000e6, 0, 0));
        _contribute(alice, launcher, 50); // 50 units: the 1% leftover is half a unit
        _finalize(launcher, 50);
        _goodLaunch(launcher, 50);

        assertEq(launcher.leftoverWei(), 50 * RATE - _raise(50));
        assertEq(launcher.leftoverUnits(), 0);
        assertEq(IERC20(address(usd)).balanceOf(address(launcher)), launcher.leftoverWei(), "sub-unit dust stays");
        vm.prank(alice);
        vm.expectRevert(OpenFourCrowdLauncher.NoLeftover.selector);
        launcher.claimLeftoverTo(alice);
    }

    function test_signedArgumentsCannotChangeWhatTheTokenIs() public {
        OpenFourCrowdLauncher launcher = _readyLauncher(500e6);
        uint256 quoteWei = 500e6 * RATE;
        uint256 raise = _raise(500e6);

        OpenFourCreateArgs memory a = _base("Cipher Token", "CIPH", address(usd), raise, 0);
        a.presetId = PRESET_ID + 1;
        _expectRejected(launcher, a, "presetId");

        a = _base("Cipher Token", "CIPH", address(usd), raise, 0);
        a.initParams.maxSupply = MAX_SUPPLY * 2;
        _expectRejected(launcher, a, "maxSupply");

        a = _base("Cipher Token", "CIPH", address(usd), raise, 0);
        a.initParams.saleAmount = SALE_AMOUNT / 2;
        _expectRejected(launcher, a, "saleAmount");

        a = _base("Cipher Token", "CIPH", address(usd), raise, 0);
        a.initParams.tokenUri = "ipfs://other";
        _expectRejected(launcher, a, "tokenUri");

        a = _base("Cipher Token", "CIPH", address(usd), quoteWei * 100, 0);
        _expectRejected(launcher, a, "raiseAmount");
        a = _base("Cipher Token", "CIPH", address(usd), quoteWei, 0); // the whole budget: no room for the fee
        _expectRejected(launcher, a, "raiseAmount");
        a = _base("Cipher Token", "CIPH", address(usd), raise + 1, 0);
        _expectRejected(launcher, a, "raiseAmount");
        a = _base("Cipher Token", "CIPH", address(usd), (quoteWei * 9_000) / 10_000 - 1, 0);
        _expectRejected(launcher, a, "raiseAmount");

        a = _base("Cipher Token", "CIPH", address(usd), raise, 0);
        a.partner = address(0xFEE);
        _expectRejected(launcher, a, "partner");

        a = _base("Cipher Token", "CIPH", address(usd), raise, 0);
        a.antiSniperEnabled = true;
        _expectRejected(launcher, a, "antiSniper");

        a = _base("Cipher Token", "CIPH", address(usd), raise, 0);
        a.presaleQuote = 1;
        _expectRejected(launcher, a, "presaleQuote");

        a = _base("Cipher Token", "CIPH", address(usd), raise, 0);
        a.validTimestamp = block.timestamp - 1;
        _expectRejected(launcher, a, "validTimestamp");

        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Unwrapping), "nothing launched");
    }

    function test_committedParamsHashIsEnforcedWhenSet() public {
        OpenFourRaiseConfig memory cfg = _config(300e6, 2000e6, 1000e6, 0, 0);
        cfg.paramsHash = keccak256(abi.encode(bytes("t"), bytes(""), bytes(""), bytes(""), bytes(""), bytes("")));
        OpenFourCrowdLauncher launcher = _create(cfg);
        _contribute(alice, launcher, 500e6);
        _finalize(launcher, 500e6);

        OpenFourCreateArgs memory a = _base("Cipher Token", "CIPH", address(usd), _raise(500e6), 0);
        _expectRejected(launcher, a, "params"); // blobs are empty, not the committed ones

        a = _base("Cipher Token", "CIPH", address(usd), _raise(500e6), 0);
        a.initParams.tokenParams = "t";
        bytes memory enc = abi.encode(a);
        launcher.launch(enc, _sign(CORE_SIGNER_PK, address(launcher), enc));
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Launched));
    }

    function test_anyoneCanLaunchOnceButOnlyOnce() public {
        OpenFourCrowdLauncher launcher = _readyLauncher(500e6);
        bytes memory a = _args("Cipher Token", "CIPH", address(usd), _raise(500e6), 0);
        bytes memory sig = _sign(CORE_SIGNER_PK, address(launcher), a);
        vm.prank(address(0x574A9));
        launcher.launch(a, sig);

        bytes memory again = _args("Cipher Token", "CIPH", address(usd), _raise(500e6), 0);
        vm.expectRevert(OpenFourCrowdLauncher.InvalidState.selector);
        launcher.launch(again, _sign(CORE_SIGNER_PK, address(launcher), again));

        vm.warp(block.timestamp + 24 hours);
        vm.expectRevert(OpenFourCrowdLauncher.InvalidState.selector);
        launcher.abortLaunch();
        vm.prank(alice);
        vm.expectRevert(OpenFourCrowdLauncher.RefundUnavailable.selector);
        launcher.refund();
    }

    function test_claimBeforeLaunchReverts() public {
        OpenFourCrowdLauncher launcher = _readyLauncher(500e6);
        vm.prank(alice);
        vm.expectRevert(OpenFourCrowdLauncher.InvalidState.selector);
        launcher.claim();
    }

    function test_launchAfterAbortReverts() public {
        OpenFourCrowdLauncher launcher = _readyLauncher(500e6);
        vm.warp(block.timestamp + 24 hours);
        launcher.abortLaunch();
        bytes memory a = _args("Cipher Token", "CIPH", address(usd), _raise(500e6), 0);
        bytes memory sig = _sign(CORE_SIGNER_PK, address(launcher), a);
        vm.expectRevert(OpenFourCrowdLauncher.InvalidState.selector);
        launcher.launch(a, sig);
    }

    function test_invalidTokenCommitmentsAreRejectedAtCreation() public {
        OpenFourRaiseConfig memory cfg = _config(300e6, 2000e6, 1000e6, 0, 0);
        cfg.presetId = 0;
        vm.expectRevert(OpenFourCrowdLauncher.InvalidToken.selector);
        ofFactory.create(cfg);

        cfg = _config(300e6, 2000e6, 1000e6, 0, 0);
        cfg.maxSupply = 10_000_000_000_001 ether; // above MAX_COMMITTED_SUPPLY
        vm.expectRevert(OpenFourCrowdLauncher.InvalidToken.selector);
        ofFactory.create(cfg);

        cfg = _config(300e6, 2000e6, 1000e6, 0, 0);
        cfg.saleAmount = cfg.maxSupply + 1;
        vm.expectRevert(OpenFourCrowdLauncher.InvalidToken.selector);
        ofFactory.create(cfg);
    }

    function test_createWithZeroParamsHashReverts() public {
        OpenFourRaiseConfig memory cfg = _config(300e6, 2000e6, 1000e6, 0, 0);
        cfg.paramsHash = bytes32(0);
        vm.prank(creator);
        vm.expectRevert(OpenFourCrowdLauncher.InvalidToken.selector);
        ofFactory.create(cfg);
    }

    function test_theImplementationItselfCannotBeInitialized() public {
        OpenFourCrowdLauncher impl = OpenFourCrowdLauncher(ofFactory.implementation());
        OpenFourRaiseConfig memory cfg = _config(300e6, 2000e6, 1000e6, 0, 0);
        vm.expectRevert();
        impl.initialize(address(core), creator, address(shareDeployer), fheConfig, cfg);
    }
}
