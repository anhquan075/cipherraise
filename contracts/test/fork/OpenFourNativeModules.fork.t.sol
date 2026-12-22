// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {LibClone} from "solady/utils/LibClone.sol";
import {CipherRaiseTradeModule, OpenFourModuleTypes} from "src/adapters/openfour-modules/CipherRaiseTradeModule.sol";
import {CipherRaiseCustomData} from "src/adapters/openfour-modules/CipherRaiseCustomData.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {OpenFourCreateArgs, OpenFourCrowdLauncher, OpenFourRaiseConfig} from "src/adapters/OpenFourCrowdLauncher.sol";
import {OpenFourCrowdLauncherFactory} from "src/adapters/OpenFourCrowdLauncherFactory.sol";
import {IWBNBFork, OpenFourDeployedForkTest, OpenFourForkTest} from "./OpenFourFork.t.sol";

struct RegistryModuleMetadata {
    bytes32 moduleId;
    string version;
    string name;
    string description;
    address author;
    uint16 feeShareBps;
}

struct RegistryPreset {
    uint256 id;
    string name;
    string description;
    string version;
    bool active;
    bool createEnabled;
    address validator;
    bytes32 tokenModuleId;
    bytes32 vaultModuleId;
    bytes32 curveModuleId;
    bytes32 tradeModuleId;
    bytes32 migrateModuleId;
    bytes32 tokenImplId;
    bytes32 customDataId;
    address author;
}

interface IRegistryFork {
    function upsertModule(
        bytes32 moduleKey,
        address implementation,
        uint8 kind,
        RegistryModuleMetadata calldata metadata,
        bool active
    ) external;
    function upsertPreset(RegistryPreset calldata preset) external;
    function getPreset(uint256 id) external view returns (RegistryPreset memory);
}

interface ICoreTrade {
    error CoreErrBudgetNotExecutable();
    error CoreErrTradeRejected();

    function buy(address token, uint256 amount, uint256 maxPay, uint256 options, bytes calldata proof) external payable;
    function createToken(bytes calldata createArgs, bytes calldata signature) external payable returns (address);
    function buyByBudget(address token, uint256 maxPay, uint256 minOut, uint256 options, bytes calldata proof)
        external
        payable;
}

/// @notice Fork test proving `CipherRaiseTradeModule` (Slot 3) and `CipherRaiseCustomData` (Slot 5)
///         operate cleanly alongside a live `OpenFourCrowdLauncher` (`openfour-v1.4.0`) deployed against
///         our BSC Testnet OpenFour fork (`Core` `0x4C4ED54F...`, `Registry` `0xcEFf50BB...`).
contract OpenFourNativeModulesForkTest is OpenFourForkTest {
    address internal constant REGISTRY = 0xcEFf50BBFba6735D879dC76B52931dF4d2b21F50;

    function test_nativeModulesEnforceLinkedLauncherAndAttestOnFork() public {
        assertGt(CORE.code.length, 0, "OpenFour fork Core missing");
        assertGt(REGISTRY.code.length, 0, "OpenFour fork Registry missing");

        OpenFourRaiseConfig memory cfg = OpenFourRaiseConfig({
            name: "CipherRaise Modular",
            symbol: "CRMOD",
            meta: "ipfs://cipherraise-mod",
            minRaise: 1000,
            hardCap: 5000,
            walletCap: 2000,
            saleDuration: 300,
            quoteAdapter: address(wAdapter),
            auditor: address(0),
            creatorBps: 0,
            vestingDuration: 0,
            presetId: 1,
            maxSupply: 1_000_000_000 ether,
            saleAmount: 800_000_000 ether,
            paramsHash: 0x4125a7de2b7ebb297ed101164351dbf402ccb4494075088ef534ff02b880a6c8,
            minContributors: 3
        });

        vm.prank(creator);
        address launcher = ofFactory.create{gas: 3_000_000}(cfg);
        assertEq(OpenFourCrowdLauncher(launcher).version(), "openfour-v1.4.0");
        assertEq(OpenFourCrowdLauncher(launcher).minContributors(), 3);

        address fakeToken = address(0x9999999999999999999999999999999999997777);
        CipherRaiseTradeModule tradeMod = CipherRaiseTradeModule(LibClone.clone(address(new CipherRaiseTradeModule())));
        CipherRaiseCustomData customData = CipherRaiseCustomData(LibClone.clone(address(new CipherRaiseCustomData())));
        tradeMod.init(fakeToken, CORE, abi.encode(launcher), "1.0.0");
        customData.init(fakeToken, CORE, abi.encode(launcher, address(ofFactory)), "1.0.0");

        // External buyer blocked non-revertingly.
        OpenFourModuleTypes.TradeContext memory ctx = OpenFourModuleTypes.TradeContext({
            token: fakeToken,
            trader: bob,
            amount: 100e18,
            isBuy: true,
            timestamp: block.timestamp,
            blockNumber: block.number,
            remainingForSale: 800_000_000 ether,
            totalRaised: 0,
            curveQuote: 1 ether,
            proof: ""
        });
        OpenFourModuleTypes.TradeResult memory denied = tradeMod.evaluate(ctx);
        assertFalse(denied.allowed);
        assertGt(denied.revertData.length, 0);

        // Linked launcher allowed even while `state == Open/Unwrapping` (no launchedToken dependency).
        ctx.trader = launcher;
        assertTrue(tradeMod.evaluate(ctx).allowed);

        // Core records migration provenance.
        vm.prank(CORE);
        customData.onMigrate(
            OpenFourModuleTypes.MigrateHookContext({
                vault: address(0),
                token: fakeToken,
                quoteAsset: WBNB,
                creator: launcher,
                totalRaised: 0.01 ether,
                remainingForSale: 0,
                timestamp: block.timestamp
            })
        );
        assertTrue(customData.migrated());
        assertEq(customData.migrationTotalRaised(), 0.01 ether);
    }
}

/// @notice Registers the DEPLOYED Slot-3 and Slot-5 modules in our fork's real Registry (locally, as its owner) and runs
///         a raise through the real Core with them: Core itself builds the module proxies and calls every hook.
contract OpenFourModulesInCoreForkTest is OpenFourDeployedForkTest {
    IRegistryFork internal constant REG = IRegistryFork(0xcEFf50BBFba6735D879dC76B52931dF4d2b21F50);
    uint256 internal constant BONDING_V1 = 1778027615722;
    uint256 internal constant SEALED_PRESET = 999_000_097; // local to this test
    address internal constant TRADE_IMPL = 0x33c712C5822CDb4405f047F63924139B10Cb4c1e;
    address internal constant DATA_IMPL = 0xab45ccDf38B890EFD154616Be7Ce57Aeff7dc3c4;

    function _registerModules() internal {
        bytes32 tradeKey = keccak256("module.trade.cipherraise_sealed_v1");
        bytes32 dataKey = keccak256("module.data.cipherraise_sealed_v1");
        RegistryPreset memory p = REG.getPreset(BONDING_V1);
        p.id = SEALED_PRESET;
        p.name = "CipherRaise sealed raise";
        p.tradeModuleId = tradeKey;
        p.customDataId = dataKey;
        vm.startPrank(DEPLOYER);
        REG.upsertModule(
            tradeKey, TRADE_IMPL, 3, RegistryModuleMetadata(tradeKey, "1.0.0", "Trade", "", DEPLOYER, 0), true
        );
        REG.upsertModule(dataKey, DATA_IMPL, 5, RegistryModuleMetadata(dataKey, "1.0.0", "Data", "", DEPLOYER, 0), true);
        REG.upsertPreset(p);
        vm.stopPrank();
    }

    function _sign(bytes memory enc, address caller) internal view returns (bytes memory) {
        bytes32 digest = keccak256(abi.encodePacked("createOpenFourToken", block.chainid, caller, keccak256(enc)));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(SIGNER_PK, MessageHashUtils.toEthSignedMessageHash(digest));
        return abi.encodePacked(r, s, v);
    }

    function _args(address launcher) internal view returns (OpenFourCreateArgs memory t) {
        t = abi.decode(TEMPLATE, (OpenFourCreateArgs));
        t.presetId = SEALED_PRESET;
        t.initParams.tradeParams = abi.encode(launcher);
        t.initParams.customDataParams = abi.encode(launcher, address(ofFactory));
    }

    /// @dev The modules must name the launcher before it exists, so its address is derived from the factory's nonce.
    function _sealedRaise() internal returns (OpenFourCrowdLauncher launcher, OpenFourCreateArgs memory t) {
        address predicted = vm.computeCreateAddress(address(ofFactory), vm.getNonce(address(ofFactory)));
        t = _args(predicted);
        OpenFourRaiseConfig memory cfg = OpenFourRaiseConfig({
            name: "CipherRaise OpenFour",
            symbol: "CROF",
            meta: "",
            minRaise: 1000,
            hardCap: 3000,
            walletCap: 1000,
            saleDuration: 300,
            quoteAdapter: address(wAdapter),
            auditor: address(0),
            creatorBps: 0,
            vestingDuration: 0,
            presetId: SEALED_PRESET,
            maxSupply: t.initParams.maxSupply,
            saleAmount: t.initParams.saleAmount,
            paramsHash: keccak256(
                abi.encode(
                    bytes(""), bytes(""), bytes(""), t.initParams.tradeParams, bytes(""), t.initParams.customDataParams
                )
            ),
            minContributors: 3
        });
        vm.prank(creator);
        launcher = OpenFourCrowdLauncher(ofFactory.create{gas: 3_000_000}(cfg));
        assertEq(address(launcher), predicted, "the launcher address is known before it is created");
        acl.cleanTransientStorage();
    }

    function _moduleOf(address token, uint256 word) internal view returns (address) {
        (bool ok, bytes memory ret) = CORE.staticcall(abi.encodeWithSignature("tokens(address)", token));
        assertTrue(ok);
        return address(uint160(uint256(_word(ret, word))));
    }

    function test_coreRunsBothModulesThroughALaunch() public {
        _registerModules();
        (OpenFourCrowdLauncher launcher, OpenFourCreateArgs memory t) = _sealedRaise();
        _contributeWbnb(alice, launcher, 700);
        _contributeWbnb(bob, launcher, 600);
        _contributeWbnb(carol, launcher, 500);

        vm.warp(launcher.saleDeadline());
        launcher.close();
        bytes32 crowd = euint64.unwrap(launcher.nonzeroCount());
        launcher.confirmCrowd(3, kms.signDecryptionProof(vm, KMS_SIGNER_PK, crowd, 3));
        bytes32 handle = euint64.unwrap(launcher.totalRaised());
        launcher.finalize(1800, kms.signDecryptionProof(vm, KMS_SIGNER_PK, handle, 1800));
        bytes32 reqId = launcher.unwrapRequestId();
        cWbnb.finalizeUnwrap(reqId, 1800, kms.signDecryptionProof(vm, KMS_SIGNER_PK, reqId, 1800));

        (bytes memory enc, bytes memory sig) = _signedArgs(t, launcher, 1800 * wAdapter.rate(), 9890);
        uint256 gasBefore = gasleft();
        launcher.launch{gas: 12_000_000}(enc, sig);
        emit log_named_uint("launch gas", gasBefore - gasleft());

        address token = launcher.launchedToken();
        CipherRaiseTradeModule trade = CipherRaiseTradeModule(_moduleOf(token, 12));
        CipherRaiseCustomData data = CipherRaiseCustomData(_moduleOf(token, 15));
        assertEq(trade.linkedLauncher(), address(launcher));
        assertEq(trade.boundToken(), token);
        assertEq(trade.fourCore(), CORE);
        assertEq(data.linkedLauncher(), address(launcher));
        assertEq(data.factory(), address(ofFactory));
        assertEq(data.tradeCount(), 1, "Core recorded the launcher's buy");
        assertTrue(data.migrated(), "Core called onMigrate");
        assertEq(data.migrationRemainingForSale(), 0);
        assertEq(launcher.reservedTokens(), t.initParams.saleAmount);
    }

    function test_coreRefusesAnOutsideBuyerWhileTheCurveIsOpen() public {
        _registerModules();
        (OpenFourCrowdLauncher launcher,) = _sealedRaise();
        OpenFourCreateArgs memory t = _args(address(launcher));
        t.requestId = 77;
        t.validTimestamp = block.timestamp + 1 hours;
        bytes memory enc = abi.encode(t);
        vm.prank(creator);
        address token = ICoreTrade(CORE).createToken(enc, _sign(enc, creator));

        vm.deal(bob, 1 ether);
        vm.startPrank(bob);
        IWBNBFork(WBNB).deposit{value: 0.001 ether}();
        IWBNBFork(WBNB).approve(CORE, 0.001 ether);
        // This Core answers a module refusal with its own error and drops the module's reason. A budget buy tries
        // smaller sizes, is refused at each one, and ends in a different general error.
        vm.expectRevert(ICoreTrade.CoreErrTradeRejected.selector);
        ICoreTrade(CORE).buy(token, 1e24, 0.001 ether, 0, "");
        vm.expectRevert(ICoreTrade.CoreErrBudgetNotExecutable.selector);
        ICoreTrade(CORE).buyByBudget(token, 0.001 ether, 0, 0, "");
        vm.stopPrank();

        // The same buy from the linked launcher goes through, so the refusal is about who buys and nothing else.
        vm.deal(address(launcher), 1 ether);
        vm.startPrank(address(launcher));
        IWBNBFork(WBNB).deposit{value: 0.001 ether}();
        IWBNBFork(WBNB).approve(CORE, 0.001 ether);
        ICoreTrade(CORE).buy(token, 1e24, 0.001 ether, 0, "");
        vm.stopPrank();
        assertGt(IERC20(token).balanceOf(address(launcher)), 0);
    }
}
