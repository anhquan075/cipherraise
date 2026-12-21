// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {OpenFourCrowdLauncher, OpenFourCreateArgs, OpenFourRaiseConfig} from "src/adapters/OpenFourCrowdLauncher.sol";
import {OpenFourCrowdLauncherFactory} from "src/adapters/OpenFourCrowdLauncherFactory.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {Erc20QuoteAdapter} from "src/quote/Erc20QuoteAdapter.sol";
import {BaseUnitTest} from "../unit/BaseUnitTest.sol";
import {MockACL, MockFHEVMExecutor, MockKMSVerifier} from "../mocks/FheMocks.sol";

interface IWBNBFork {
    function deposit() external payable;
    function approve(address, uint256) external returns (bool);
}

interface ICoreFork {
    function setSigner(address) external;
    function signer() external view returns (address);
}

/// @notice Runs the launcher against OpenFour's REAL fork Core on a BSC testnet fork (nothing is sent on chain).
///         The deployer is impersonated to point `Core.signer` at a test key, so no real key is used. The
///         `createArgs` template is the exact call data of the hand-made token from the 19 Dec smoke run.
///         Run: `forge test --match-contract OpenFourForkTest --fork-url $BSC_TESTNET_RPC_URL`.
contract OpenFourForkTest is BaseUnitTest {
    address internal constant CORE = 0x4C4ED54F3c9277d7284b115F42E02C4427B02999;
    address internal constant DEPLOYER = 0xb892f92b1d9DC71Bcdca2F9C3342aabEd5e51A50;
    address internal constant WBNB = 0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd;
    uint256 internal constant SIGNER_PK = 0x0F0E0D;

    bytes internal constant TEMPLATE = hex"0000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000001a28e94fb070000000000000000000000000000000000000000000000000000019dfab455ea000000000000000000000000000000000000000000000000000000006b2699d10000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000001c0000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000002400000000000000000000000000000000000000000204fce5e3e25026110000000000000000000000000000000000000000000000019d971e4fe8401e7400000000000000000000000000000000000000000000000000000000011c37937e08000000000000000000000000000ae13d989dac2f0debff460ac112a837c89baa7cd00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000260000000000000000000000000000000000000000000000000000000000000028000000000000000000000000000000000000000000000000000000000000002a000000000000000000000000000000000000000000000000000000000000002c000000000000000000000000000000000000000000000000000000000000002e0000000000000000000000000000000000000000000000000000000000000030000000000000000000000000000000000000000000000000000000000000000064235373930360000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000642353739303600000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000";

    OpenFourCrowdLauncherFactory internal ofFactory;
    Erc20QuoteAdapter internal wAdapter;
    ConfidentialQuoteToken internal cWbnb;

    function setUp() public virtual override {
        string memory rpc = vm.envOr("BSC_TESTNET_RPC_URL", string("https://bsc-testnet-rpc.publicnode.com"));
        vm.createSelectFork(rpc);
        super.setUp();

        vm.prank(DEPLOYER);
        ICoreFork(CORE).setSigner(vm.addr(SIGNER_PK));

        cWbnb = new ConfidentialQuoteToken("Confidential WBNB", "cWBNB", "", IERC20(WBNB), fheConfig);
        wAdapter = new Erc20QuoteAdapter(WBNB, address(cWbnb));
        address[] memory adapters = new address[](1);
        adapters[0] = address(wAdapter);
        ofFactory = new OpenFourCrowdLauncherFactory(CORE, address(shareDeployer), fheConfig, adapters);
    }

    function _contributeWbnb(address user, OpenFourCrowdLauncher launcher, uint64 units6) internal {
        uint256 raw = uint256(units6) * wAdapter.rate();
        vm.deal(user, raw + 1 ether);
        vm.startPrank(user);
        IWBNBFork(WBNB).deposit{value: raw}();
        IWBNBFork(WBNB).approve(address(cWbnb), raw);
        euint64 wrapped = cWbnb.wrap(user, raw);
        cWbnb.confidentialTransferAndCall(address(launcher), wrapped, "");
        vm.stopPrank();
        acl.cleanTransientStorage();
    }

    function _newLauncher(OpenFourCreateArgs memory t, uint64 minimum, uint64 cap, uint64 limit)
        internal
        returns (OpenFourCrowdLauncher launcher)
    {
        OpenFourRaiseConfig memory cfg = OpenFourRaiseConfig({
            name: "CipherRaise OpenFour",
            symbol: "CROF",
            meta: t.initParams.tokenUri,
            minRaise: minimum,
            hardCap: cap,
            walletCap: limit,
            saleDuration: 300,
            quoteAdapter: address(wAdapter),
            auditor: address(0),
            creatorBps: 0,
            vestingDuration: 0,
            presetId: t.presetId,
            maxSupply: t.initParams.maxSupply,
            saleAmount: t.initParams.saleAmount,
            paramsHash: 0x4125a7de2b7ebb297ed101164351dbf402ccb4494075088ef534ff02b880a6c8,
            minContributors: 0
        });
        vm.prank(creator);
        launcher = OpenFourCrowdLauncher(ofFactory.create{gas: 3_000_000}(cfg));
        assertEq(launcher.version(), OpenFourCrowdLauncher(ofFactory.implementation()).version());
        acl.cleanTransientStorage();
    }

    function _finalizeTotal(OpenFourCrowdLauncher launcher, uint64 total) internal {
        vm.warp(launcher.saleDeadline());
        launcher.close();
        bytes32 handle = euint64.unwrap(launcher.totalRaised());
        launcher.finalize(total, kms.signDecryptionProof(vm, KMS_SIGNER_PK, handle, total));
        bytes32 reqId = launcher.unwrapRequestId();
        cWbnb.finalizeUnwrap(reqId, total, kms.signDecryptionProof(vm, KMS_SIGNER_PK, reqId, total));
    }

    function _signedArgs(OpenFourCreateArgs memory t, OpenFourCrowdLauncher launcher, uint256 quoteWei, uint256 bps)
        internal
        view
        returns (bytes memory enc, bytes memory sig)
    {
        t.requestId = uint256(keccak256("openfour-fork-test")) % 1e18;
        t.validTimestamp = block.timestamp + 1 hours;
        t.initParams.name = launcher.name();
        t.initParams.symbol = launcher.symbol();
        t.initParams.raiseAmount = (quoteWei * bps) / 10_000;
        enc = abi.encode(t);
        bytes32 digest =
            keccak256(abi.encodePacked("createOpenFourToken", block.chainid, address(launcher), keccak256(enc)));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(SIGNER_PK, MessageHashUtils.toEthSignedMessageHash(digest));
        sig = abi.encodePacked(r, s, v);
    }

    function _leftoverOf(OpenFourCrowdLauncher launcher, address who) internal returns (uint256) {
        vm.prank(who);
        launcher.claimLeftoverTo(who);
        acl.cleanTransientStorage();
        return executor.clearValue(euint64.unwrap(cWbnb.confidentialBalanceOf(who)));
    }

    function _shareOf(OpenFourCrowdLauncher launcher, address who) internal returns (uint256) {
        vm.prank(who);
        launcher.claim();
        acl.cleanTransientStorage();
        ConfidentialQuoteToken share = ConfidentialQuoteToken(launcher.shareToken());
        return executor.clearValue(euint64.unwrap(share.confidentialBalanceOf(who)));
    }

    function test_demoMicroAtMinimum() public {
        _launchAtMinimum(2000, 10_000, 4000);
    }

    function test_demoStandardAtMinimum() public {
        _launchAtMinimum(10_000, 50_000, 20_000);
    }

    function test_demoLargeAtMinimum() public {
        _launchAtMinimum(50_000, 200_000, 80_000);
    }

    function _launchAtMinimum(uint64 minimum, uint64 cap, uint64 limit) internal {
        OpenFourCreateArgs memory t = abi.decode(TEMPLATE, (OpenFourCreateArgs));
        OpenFourCrowdLauncher launcher = _newLauncher(t, minimum, cap, limit);
        _contributeWbnb(alice, launcher, minimum / 2);
        _contributeWbnb(bob, launcher, minimum / 2);
        _finalizeTotal(launcher, minimum);
        (bytes memory enc, bytes memory sig) = _signedArgs(t, launcher, minimum * wAdapter.rate(), 9890);
        launcher.launch{gas: 12_000_000}(enc, sig);
        assertGt(launcher.launchedToken().code.length, 0);
        assertEq(launcher.reservedTokens(), t.initParams.saleAmount);
        assertGt(launcher.leftoverUnits(), 0);
    }

    function test_launchOnTheRealForkCoreSellsTheCurveOutAndReturnsTheLeftover() public {
        OpenFourCreateArgs memory t = abi.decode(TEMPLATE, (OpenFourCreateArgs));
        OpenFourCrowdLauncher launcher = _newLauncher(t, 1000, 10_000, 5000);

        _contributeWbnb(alice, launcher, 2000); // 0.002 WBNB
        _contributeWbnb(bob, launcher, 1200);
        _contributeWbnb(carol, launcher, 800);
        _finalizeTotal(launcher, 4000);

        uint256 rate = wAdapter.rate();
        uint256 quoteWei = 4000 * rate;
        uint256 coreBefore = IERC20(WBNB).balanceOf(CORE);
        (bytes memory enc, bytes memory sig) = _signedArgs(t, launcher, quoteWei, 9900);
        vm.prank(address(0x574A9)); // a stranger sends launch
        launcher.launch(enc, sig);

        assertEq(uint8(launcher.state()), uint8(OpenFourCrowdLauncher.RaiseState.Launched));
        address token = launcher.launchedToken();
        assertGt(token.code.length, 0, "token exists on the real Core");
        // tokens(address) returns a struct whose head word 1 is the creator and word 17 is `exists`
        (bool ok, bytes memory ret) = CORE.staticcall(abi.encodeWithSignature("tokens(address)", token));
        assertTrue(ok);
        assertEq(address(uint160(uint256(_word(ret, 1)))), address(launcher), "the launcher is the creator on Core");
        assertEq(uint256(_word(ret, 17)), 1, "Core knows the token");

        assertEq(launcher.reservedTokens(), t.initParams.saleAmount, "the buy sold the curve out");
        uint256 leftover = launcher.leftoverWei();
        uint256 raiseAmount = (quoteWei * 9_900) / 10_000;
        assertGe(leftover, quoteWei - raiseAmount, "Core handed back at least the budget beyond the raise");
        assertLe(leftover, quoteWei - raiseAmount + 1e9, "and kept about the raise amount");
        assertEq(launcher.leftoverUnits(), leftover / rate);
        assertEq(IERC20(WBNB).balanceOf(address(launcher)), leftover % rate, "only sub-unit dust stays as WBNB");
        assertEq(
            executor.clearValue(euint64.unwrap(cWbnb.confidentialBalanceOf(address(launcher)))),
            launcher.leftoverUnits(),
            "the leftover is held as cWBNB"
        );
        emit log_named_uint("WBNB Core kept", IERC20(WBNB).balanceOf(CORE) - coreBefore);
        emit log_named_uint("leftover wei", leftover);

        uint256 units = launcher.reservedUnits();
        assertEq(_shareOf(launcher, alice), units / 2);
        assertEq(_shareOf(launcher, bob), (units * 3) / 10);
        assertEq(_shareOf(launcher, carol), units / 5);

        uint256 left = launcher.leftoverUnits();
        assertEq(_leftoverOf(launcher, alice), (left * 2000) / 4000);
        assertEq(_leftoverOf(launcher, bob), (left * 1200) / 4000);
        assertEq(_leftoverOf(launcher, carol), (left * 800) / 4000);
    }

    function _word(bytes memory data, uint256 i) internal pure returns (bytes32 w) {
        assembly {
            w := mload(add(add(data, 32), mul(i, 32)))
        }
    }
}

/// @notice Repeat the presets and three-wallet payout test with the deployed v1.4 factory and its clones.
contract OpenFourDeployedForkTest is OpenFourForkTest {
    function setUp() public override {
        super.setUp();
        assertEq(block.chainid, 97);
        ofFactory = OpenFourCrowdLauncherFactory(0xe3BdF68E053C05858835A405abC84284975568B9);
        wAdapter = Erc20QuoteAdapter(0xA52a7538ebF486E85f707A063a2Be67aA5a623be);
        assertEq(ofFactory.implementation(), 0x40E857c952a75D9b9D4F7B8EDFe7cEe92075FD64);
        assertEq(OpenFourCrowdLauncher(ofFactory.implementation()).version(), "openfour-v1.4.0");
        assertEq(ofFactory.openFourCore(), CORE);
        assertEq(wAdapter.confidentialQuoteToken(), 0xFC337eBFf8bd53377bC2237AEbAdB2589F47fdD5);

        // Only the local fork uses mock FHE endpoints and a clean wrapper with no pre-existing handles.
        fheConfig = ofFactory.fheConfig();
        assertEq(fheConfig.ACLAddress, 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36);
        assertEq(fheConfig.CoprocessorAddress, 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08);
        assertEq(fheConfig.KMSVerifierAddress, 0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB);
        acl = MockACL(fheConfig.ACLAddress);
        executor = MockFHEVMExecutor(fheConfig.CoprocessorAddress);
        vm.cloneAccount(address(new MockACL()), address(acl));
        vm.cloneAccount(address(new MockFHEVMExecutor(acl)), address(executor));
        acl.setExecutor(address(executor));
        vm.cloneAccount(address(kms), fheConfig.KMSVerifierAddress);
        kms = MockKMSVerifier(fheConfig.KMSVerifierAddress);
        vm.allowCheatcodes(address(kms)); // MockKMSVerifier uses vm.sign for local proofs.
        cWbnb = new ConfidentialQuoteToken("Confidential WBNB", "cWBNB", "", IERC20(WBNB), fheConfig);
        vm.mockCall(address(wAdapter), abi.encodeCall(wAdapter.confidentialQuoteToken, ()), abi.encode(address(cWbnb)));
    }
}
