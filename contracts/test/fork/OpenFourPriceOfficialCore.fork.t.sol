// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint8, euint64, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {OpenFourCreateArgs, OpenFourRaiseConfig} from "src/adapters/OpenFourCrowdLauncher.sol";
import {OpenFourPriceLauncher} from "src/adapters/OpenFourPriceLauncher.sol";
import {OpenFourPriceLauncherFactory} from "src/adapters/OpenFourPriceLauncherFactory.sol";
import {CipherRaiseCustomData} from "src/adapters/openfour-modules/CipherRaiseCustomData.sol";
import {CipherRaiseTradeModule} from "src/adapters/openfour-modules/CipherRaiseTradeModule.sol";
import {ShareTokenDeployer} from "src/ShareTokenDeployer.sol";
import {IZamaACL} from "../unit/BaseUnitTest.sol";
import {ICoreFork, IWBNBFork, OpenFourForkTest} from "./OpenFourFork.t.sol";
import {ICoreTrade, IRegistryFork, RegistryModuleMetadata, RegistryPreset} from "./OpenFourNativeModules.fork.t.sol";
import {SettledFork} from "./SettledFork.sol";

/// @notice Dual-chain fork test proving `OpenFourPriceLauncher` (`openfour-price-v0.1.0`) works with
///         Four.meme's OFFICIAL OpenFour Core + `CipherRaiseTradeModule` + `CipherRaiseCustomData` on both
///         BSC Testnet (chain 97) and BNB Chain Mainnet (chain 56, saleAmount <= 1B tokens).
abstract contract OpenFourPriceOfficialCoreBase is OpenFourForkTest {
    uint256 internal constant SEALED_PRICE_PRESET = 20261223;
    OpenFourPriceLauncherFactory internal priceFactory;

    function _registry() internal pure virtual returns (address);

    function _tradeModuleTagKey() internal pure returns (bytes32) {
        return keccak256("module.trade.cipherraise_sealed_v1");
    }

    function _customDataTagKey() internal pure returns (bytes32) {
        return keccak256("module.data.cipherraise_sealed_v1");
    }

    function _installModulesAndPreset(uint256 basePresetId) internal {
        address tradeImpl = address(new CipherRaiseTradeModule());
        address dataImpl = address(new CipherRaiseCustomData());
        address reg = ICoreFork(core).registry();
        assertEq(reg, _registry(), "registry mismatch");
        address regOwner = IRegistryFork(reg).owner();
        vm.startPrank(regOwner);
        IRegistryFork(reg).upsertModule(
            _tradeModuleTagKey(),
            tradeImpl,
            3,
            RegistryModuleMetadata(
                _tradeModuleTagKey(), "1.0.0", "CipherRaiseTrade", "Sealed buy gate", address(this), 0
            ),
            true
        );
        IRegistryFork(reg).upsertModule(
            _customDataTagKey(),
            dataImpl,
            5,
            RegistryModuleMetadata(
                _customDataTagKey(), "1.0.0", "CipherRaiseData", "Sealed raise attestation", address(this), 0
            ),
            true
        );
        RegistryPreset memory base = IRegistryFork(reg).getPreset(basePresetId);
        base.id = SEALED_PRICE_PRESET;
        base.tradeModuleId = _tradeModuleTagKey();
        base.customDataId = _customDataTagKey();
        IRegistryFork(reg).upsertPreset(base);
        vm.stopPrank();

        OpenFourPriceLauncher impl = new OpenFourPriceLauncher();
        address[] memory adapters = new address[](1);
        adapters[0] = address(wAdapter);
        priceFactory =
            new OpenFourPriceLauncherFactory(address(impl), core, address(shareDeployer), fheConfig, adapters);
    }

    function _bidWbnb(address user, OpenFourPriceLauncher launcher, uint64 amtUnits, uint8 lvl) internal {
        (externalEuint8 h, bytes memory p) = encryptUint8(lvl, address(launcher), user);
        vm.prank(user);
        launcher.setMaxPrice(h, p);
        acl.cleanTransientStorage();
        uint256 weiAmt = uint256(amtUnits) * wAdapter.rate();
        vm.deal(user, weiAmt + 1 ether);
        vm.startPrank(user);
        IWBNBFork(wbnb).deposit{value: weiAmt}();
        IWBNBFork(wbnb).approve(address(cWbnb), weiAmt);
        euint64 wrapped = cWbnb.wrap(user, weiAmt);
        cWbnb.confidentialTransferAndCall(address(launcher), wrapped, "");
        vm.stopPrank();
        acl.cleanTransientStorage();
    }

    function _priceProof(OpenFourPriceLauncher launcher) internal returns (bytes memory proof) {
        bytes32[] memory handles = new bytes32[](2);
        handles[0] = euint8.unwrap(launcher.openedLevel());
        handles[1] = euint64.unwrap(launcher.openedDemand());
        (, proof) = decryptPublicWithSignatures(handles);
    }

    function test_officialCoreUniformPriceLaunchBlocksSnipersAndSettlesWinnersAndLosers() public {
        OpenFourCreateArgs memory t = _template();
        _installModulesAndPreset(t.presetId);
        bytes32 salt = bytes32(uint256(0xCA11));
        address predicted = priceFactory.predictLauncher(creator, salt);

        t.presetId = SEALED_PRICE_PRESET;
        t.initParams.saleAmount = 800_000_000 ether;
        t.initParams.maxSupply = 1_000_000_000 ether;
        t.initParams.tradeParams = abi.encode(predicted);
        t.initParams.customDataParams = abi.encode(predicted, address(priceFactory));
        bytes32 pHash = keccak256(
            abi.encode(
                t.initParams.tokenParams,
                t.initParams.vaultParams,
                t.initParams.curveParams,
                t.initParams.tradeParams,
                t.initParams.migrateParams,
                t.initParams.customDataParams
            )
        );

        OpenFourRaiseConfig memory cfg = OpenFourRaiseConfig({
            name: "CipherPrice Four",
            symbol: "CPF4",
            meta: "ipfs://cpf4",
            minRaise: 2_000,
            hardCap: 9_000,
            walletCap: 4_000,
            saleDuration: 300,
            quoteAdapter: address(wAdapter),
            auditor: address(0),
            creatorBps: 0,
            vestingDuration: 0,
            presetId: SEALED_PRICE_PRESET,
            maxSupply: t.initParams.maxSupply,
            saleAmount: t.initParams.saleAmount,
            paramsHash: pHash,
            minContributors: 2
        });

        vm.prank(creator);
        OpenFourPriceLauncher launcher = OpenFourPriceLauncher(priceFactory.createDeterministic(cfg, salt));
        assertEq(address(launcher), predicted);
        assertEq(launcher.version(), "openfour-price-v0.1.0");
        acl.cleanTransientStorage();

        // Alice & Bob bid level 6 (3000 + 3000 = 6000); Carol bids level 0 (1500) -> clears level 4 (pool 6000)
        _bidWbnb(alice, launcher, 3_000, 6);
        _bidWbnb(bob, launcher, 3_000, 6);
        _bidWbnb(carol, launcher, 1_500, 0);

        vm.warp(launcher.saleDeadline());
        launcher.close();
        acl.cleanTransientStorage();

        uint8 level = uint8(_clear(euint8.unwrap(launcher.openedLevel())));
        uint64 demand = uint64(_clear(euint64.unwrap(launcher.openedDemand())));
        assertEq(level, 4, "expected clearing level 4 (pool 6000)");
        assertEq(demand, 6_000, "expected demand 6000 from Alice and Bob");

        launcher.finalize(level, demand, _priceProof(launcher));
        acl.cleanTransientStorage();

        bytes32 reqId = launcher.unwrapRequestId();
        cWbnb.finalizeUnwrap(reqId, 6_000, _proof(reqId));
        acl.cleanTransientStorage();

        t.requestId = 9001;
        t.validTimestamp = block.timestamp + 1 hours;
        t.createFee = 0;
        t.presaleQuote = 0;
        t.antiSniperEnabled = false;
        t.partner = address(0);
        t.initParams.name = cfg.name;
        t.initParams.symbol = cfg.symbol;
        t.initParams.tokenUri = cfg.meta;
        t.initParams.quoteAsset = wbnb;
        t.initParams.raiseAmount = (uint256(6_000) * wAdapter.rate() * 9_890) / 10_000;
        bytes memory enc = abi.encode(t);
        bytes32 digest =
            keccak256(abi.encodePacked("createOpenFourToken", block.chainid, address(launcher), keccak256(enc)));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(SIGNER_PK, MessageHashUtils.toEthSignedMessageHash(digest));
        launcher.launch(enc, abi.encodePacked(r, s, v));
        acl.cleanTransientStorage();

        address tok = launcher.launchedToken();
        assertGt(tok.code.length, 0, "token deployed");

        // External sniper buy MUST revert via CipherRaiseTradeModule
        address sniper = address(0x511E4);
        vm.deal(sniper, 2 ether);
        vm.startPrank(sniper);
        IWBNBFork(wbnb).deposit{value: 1 ether}();
        IWBNBFork(wbnb).approve(core, 1 ether);
        vm.expectRevert();
        ICoreTrade(core).buyByBudget(tok, 1 ether, 0, 0, "");
        vm.stopPrank();

        // Both winner (Alice) and loser (Carol) claim via the same claim() entrypoint
        vm.prank(alice);
        launcher.claim();
        acl.cleanTransientStorage();
        vm.prank(carol);
        launcher.claim();
        acl.cleanTransientStorage();
        assertTrue(launcher.claimed(alice));
        assertTrue(launcher.claimed(carol));
    }
}

contract OpenFourPriceOfficialTestnetForkTest is OpenFourPriceOfficialCoreBase {
    function _coreUnderTest() internal pure override returns (address) {
        return 0xd6DAC7815A3B007822E0829bcDB3f193041285Db;
    }

    function _registry() internal pure override returns (address) {
        return 0xE5014c0616e528B0ABF7CC120A58032c1FbE7060;
    }
}

contract OpenFourPriceOfficialMainnetForkTest is OpenFourPriceOfficialCoreBase {
    function _coreUnderTest() internal pure override returns (address) {
        return 0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3;
    }

    function _registry() internal pure override returns (address) {
        return 0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94;
    }

    function _connect() internal override {
        FhevmChain memory chain = getFhevmChain("mainnet", "bnb_smart_chain");
        chain.rpcUrl = vm.envOr("BSC_RPC_URL", string("https://bsc-rpc.publicnode.com"));
        fhevm.createSelectFork(chain, SettledFork.select(chain.rpcUrl));
        assertEq(block.chainid, 56);
        acl = IZamaACL(chain.acl);
        fheConfig = CoprocessorConfig({
            ACLAddress: chain.acl, CoprocessorAddress: chain.fhevmExecutor, KMSVerifierAddress: chain.kmsVerifier
        });
        FHE.setCoprocessor(fheConfig);
        disableHCULimits();
    }

    function setUp() public override {
        _connect();
        alice = vm.addr(ALICE_PK);
        bob = vm.addr(BOB_PK);
        carol = vm.addr(CAROL_PK);
        shareDeployer = new ShareTokenDeployer();
        _openFactoryOnCore();
    }
}
