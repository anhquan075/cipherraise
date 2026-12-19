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
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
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
            paramsHash: bytes32(0)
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

    function _goodLaunch(OpenFourCrowdLauncher launcher, uint64 total) internal {
        bytes memory a = _args("Cipher Token", "CIPH", address(usd), uint256(total) * RATE, 0);
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(launcher), a));
    }

    function _share(OpenFourCrowdLauncher launcher, address holder) internal view returns (uint256) {
        return executor.clearValue(
            euint64.unwrap(ConfidentialQuoteToken(launcher.shareToken()).confidentialBalanceOf(holder))
        );
    }

    // ---- tests ----

    function test_fullRaiseCreatesTokenOnCoreBuysWithWholeTotalAndSharesProRata() public {
        OpenFourCrowdLauncher launcher = _create(_config(300e6, 2000e6, 1000e6, 0, 0));
        _contribute(alice, launcher, 500e6);
        _contribute(bob, launcher, 300e6);
        _contribute(carol, launcher, 200e6);
        _finalize(launcher, 1000e6);

        _goodLaunch(launcher, 1000e6);

        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Launched));
        address token = launcher.launchedToken();
        (address tokenCreator,,) = core.infos(token);
        assertEq(tokenCreator, address(launcher), "the launcher is the token's creator on Core");
        // 1000e18 quote in, 1% fee, 1000 tokens per quote: 990_000e18 tokens bought
        assertEq(launcher.reservedTokens(), 990_000 ether);
        assertEq(IERC20(address(usd)).balanceOf(address(launcher)), 0, "the whole total was spent");
        assertEq(IERC20(address(usd)).balanceOf(address(core)), 1000 ether);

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
        bytes memory a = _args("Cipher Token", "CIPH", address(usd), 500e6 * RATE, 0);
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
        bytes memory a = _args("Cipher Token", "CIPH", address(usd), 500e6 * RATE, 0);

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
        uint256 total = 500e6 * RATE;

        bytes memory a = _args("Other Name", "CIPH", address(usd), total, 0);
        vm.expectRevert(abi.encodeWithSelector(OpenFourCrowdLauncher.InvalidCreateArgs.selector, "name"));
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(launcher), a));

        a = _args("Cipher Token", "XXXX", address(usd), total, 0);
        vm.expectRevert(abi.encodeWithSelector(OpenFourCrowdLauncher.InvalidCreateArgs.selector, "symbol"));
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(launcher), a));

        a = _args("Cipher Token", "CIPH", address(0xDEAD), total, 0);
        vm.expectRevert(abi.encodeWithSelector(OpenFourCrowdLauncher.InvalidCreateArgs.selector, "quoteAsset"));
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(launcher), a));

        a = _args("Cipher Token", "CIPH", address(usd), total - 1, 0);
        vm.expectRevert(abi.encodeWithSelector(OpenFourCrowdLauncher.InvalidCreateArgs.selector, "raiseAmount"));
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(launcher), a));

        a = _args("Cipher Token", "CIPH", address(usd), total, 1);
        vm.expectRevert(abi.encodeWithSelector(OpenFourCrowdLauncher.InvalidCreateArgs.selector, "createFee"));
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(launcher), a));
    }

    function test_buyThatLeavesTooMuchQuoteUnspentReverts() public {
        OpenFourCrowdLauncher launcher = _create(_config(300e6, 2000e6, 1000e6, 0, 0));
        _contribute(alice, launcher, 500e6);
        _finalize(launcher, 500e6);
        core.setBuyCapOverride(100 ether); // the venue takes only 100 of 500

        bytes memory a = _args("Cipher Token", "CIPH", address(usd), 500e6 * RATE, 0);
        bytes memory sig = _sign(CORE_SIGNER_PK, address(launcher), a);
        vm.expectRevert(
            abi.encodeWithSelector(OpenFourCrowdLauncher.TooMuchQuoteUnspent.selector, 400 ether, 0.5 ether)
        );
        launcher.launch(a, sig);
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Unwrapping));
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

    function test_quoteSentToTheLauncherCannotBlockTheLaunch() public {
        OpenFourCrowdLauncher launcher = _readyLauncher(500e6);
        usd.mint(address(this), 100 ether);
        IERC20(address(usd)).transfer(address(launcher), 100 ether); // far above the 0.1% bound
        _goodLaunch(launcher, 500e6);
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Launched));
        assertEq(IERC20(address(usd)).balanceOf(address(launcher)), 100 ether, "the donation just sits there");
    }

    function test_unspentExactlyAtTheBoundPassesAndOneWeiMoreReverts() public {
        OpenFourCrowdLauncher launcher = _readyLauncher(500e6);
        uint256 quoteWei = 500e6 * RATE; // 500e18
        uint256 allowed = (quoteWei * 10) / 10_000;
        core.setBuyCapOverride(quoteWei - allowed - 1); // leaves allowed + 1 unspent
        bytes memory a = _args("Cipher Token", "CIPH", address(usd), quoteWei, 0);
        bytes memory sig = _sign(CORE_SIGNER_PK, address(launcher), a);
        vm.expectRevert(
            abi.encodeWithSelector(OpenFourCrowdLauncher.TooMuchQuoteUnspent.selector, allowed + 1, allowed)
        );
        launcher.launch(a, sig);

        core.setBuyCapOverride(quoteWei - allowed);
        a = _args("Cipher Token", "CIPH", address(usd), quoteWei, 0);
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(launcher), a));
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Launched));
    }

    function test_signedArgumentsCannotChangeWhatTheTokenIs() public {
        OpenFourCrowdLauncher launcher = _readyLauncher(500e6);
        uint256 quoteWei = 500e6 * RATE;

        OpenFourCreateArgs memory a = _base("Cipher Token", "CIPH", address(usd), quoteWei, 0);
        a.presetId = PRESET_ID + 1;
        _expectRejected(launcher, a, "presetId");

        a = _base("Cipher Token", "CIPH", address(usd), quoteWei, 0);
        a.initParams.maxSupply = MAX_SUPPLY * 2;
        _expectRejected(launcher, a, "maxSupply");

        a = _base("Cipher Token", "CIPH", address(usd), quoteWei, 0);
        a.initParams.saleAmount = SALE_AMOUNT / 2;
        _expectRejected(launcher, a, "saleAmount");

        a = _base("Cipher Token", "CIPH", address(usd), quoteWei, 0);
        a.initParams.tokenUri = "ipfs://other";
        _expectRejected(launcher, a, "tokenUri");

        a = _base("Cipher Token", "CIPH", address(usd), quoteWei * 100, 0);
        _expectRejected(launcher, a, "raiseAmount");
        a = _base("Cipher Token", "CIPH", address(usd), quoteWei * 2 + 1, 0);
        _expectRejected(launcher, a, "raiseAmount");

        a = _base("Cipher Token", "CIPH", address(usd), quoteWei, 0);
        a.partner = address(0xFEE);
        _expectRejected(launcher, a, "partner");

        a = _base("Cipher Token", "CIPH", address(usd), quoteWei, 0);
        a.antiSniperEnabled = true;
        _expectRejected(launcher, a, "antiSniper");

        a = _base("Cipher Token", "CIPH", address(usd), quoteWei, 0);
        a.presaleQuote = 1;
        _expectRejected(launcher, a, "presaleQuote");

        a = _base("Cipher Token", "CIPH", address(usd), quoteWei, 0);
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

        OpenFourCreateArgs memory a = _base("Cipher Token", "CIPH", address(usd), 500e6 * RATE, 0);
        _expectRejected(launcher, a, "params"); // blobs are empty, not the committed ones

        a = _base("Cipher Token", "CIPH", address(usd), 500e6 * RATE, 0);
        a.initParams.tokenParams = "t";
        bytes memory enc = abi.encode(a);
        launcher.launch(enc, _sign(CORE_SIGNER_PK, address(launcher), enc));
        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Launched));
    }

    function test_anyoneCanLaunchOnceButOnlyOnce() public {
        OpenFourCrowdLauncher launcher = _readyLauncher(500e6);
        bytes memory a = _args("Cipher Token", "CIPH", address(usd), 500e6 * RATE, 0);
        bytes memory sig = _sign(CORE_SIGNER_PK, address(launcher), a);
        vm.prank(address(0x574A9));
        launcher.launch(a, sig);

        bytes memory again = _args("Cipher Token", "CIPH", address(usd), 500e6 * RATE, 0);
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
        bytes memory a = _args("Cipher Token", "CIPH", address(usd), 500e6 * RATE, 0);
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

    function test_theImplementationItselfCannotBeInitialized() public {
        OpenFourCrowdLauncher impl = OpenFourCrowdLauncher(ofFactory.implementation());
        OpenFourRaiseConfig memory cfg = _config(300e6, 2000e6, 1000e6, 0, 0);
        vm.expectRevert();
        impl.initialize(address(core), creator, address(shareDeployer), fheConfig, cfg);
    }
}
