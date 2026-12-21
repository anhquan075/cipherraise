// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {LibClone} from "solady/utils/LibClone.sol";
import {
    CipherRaiseTradeModule,
    OpenFourModuleTypes
} from "src/adapters/openfour-modules/CipherRaiseTradeModule.sol";
import {CipherRaiseCustomData} from "src/adapters/openfour-modules/CipherRaiseCustomData.sol";

/// @notice Verifies OpenFour Slot-3 (`Trade`) & Slot-5 (`CustomData`) modules against the exact
///         `four-meme-community/openfour-docs` ABI signatures and non-reverting `evaluate()` contract.
contract OpenFourNativeModulesTest is Test {
    address internal constant CORE = address(0x4C4ED54F3c9277d7284b115F42E02C4427B02999);
    address internal constant TOKEN = address(0x1111111111111111111111111111111111117777);
    address internal constant LAUNCHER = address(0x2222222222222222222222222222222222222222);
    address internal constant FACTORY = address(0x3333333333333333333333333333333333333333);
    address internal constant STRANGER = address(0x4444444444444444444444444444444444444444);

    CipherRaiseTradeModule internal tradeMod;
    CipherRaiseCustomData internal customData;

    function setUp() public {
        CipherRaiseTradeModule tradeImpl = new CipherRaiseTradeModule();
        CipherRaiseCustomData dataImpl = new CipherRaiseCustomData();

        tradeMod = CipherRaiseTradeModule(LibClone.clone(address(tradeImpl)));
        customData = CipherRaiseCustomData(LibClone.clone(address(dataImpl)));

        tradeMod.init(TOKEN, CORE, abi.encode(LAUNCHER), "1.0.0");
        customData.init(TOKEN, CORE, abi.encode(LAUNCHER, FACTORY), "1.0.0");
    }

    function test_descriptorsAndSchemasMatchOpenFourSpec() public view {
        (bytes8 tradeTagId, string memory tradeTag, string memory tradeVer) = tradeMod.descriptor();
        assertEq(tradeTagId, bytes8(keccak256(bytes("module.trade.cipherraise_sealed_v1"))));
        assertEq(tradeTag, "module.trade.cipherraise_sealed_v1");
        assertEq(tradeVer, "1.0.0");

        OpenFourModuleTypes.ModuleEncodeSchema memory tradeSchema = tradeMod.moduleEncodeSchema();
        assertEq(tradeSchema.kind, "trade");
        assertEq(tradeSchema.version, 1);
        assertEq(tradeSchema.params.length, 1);
        assertEq(tradeSchema.params[0].abiType, "address");

        (bytes8 dataTagId, string memory dataTag, string memory dataVer) = customData.descriptor();
        assertEq(dataTagId, bytes8(keccak256(bytes("module.data.cipherraise_sealed_v1"))));
        assertEq(dataTag, "module.data.cipherraise_sealed_v1");
        assertEq(dataVer, "1.0.0");

        OpenFourModuleTypes.ModuleEncodeSchema memory dataSchema = customData.moduleEncodeSchema();
        assertEq(dataSchema.kind, "customData");
        assertEq(dataSchema.params.length, 2);
    }

    function test_tradeModuleBlocksExternalBuyNonRevertingAndAllowsLinkedLauncher() public view {
        OpenFourModuleTypes.TradeContext memory ctx = OpenFourModuleTypes.TradeContext({
            token: TOKEN,
            trader: STRANGER,
            amount: 100e18,
            isBuy: true,
            timestamp: block.timestamp,
            blockNumber: block.number,
            remainingForSale: 500e18,
            totalRaised: 0,
            curveQuote: 1 ether,
            proof: ""
        });

        OpenFourModuleTypes.TradeResult memory denied = tradeMod.evaluate(ctx);
        assertFalse(denied.allowed);
        assertEq(
            denied.revertData,
            abi.encodeWithSelector(CipherRaiseTradeModule.OnlyLinkedLauncher.selector, STRANGER, LAUNCHER)
        );

        ctx.trader = LAUNCHER;
        OpenFourModuleTypes.TradeResult memory allowed = tradeMod.evaluate(ctx);
        assertTrue(allowed.allowed);
        assertEq(allowed.revertData.length, 0);

        // Sells by anyone are permitted (post-launch liquidity unaffected).
        ctx.trader = STRANGER;
        ctx.isBuy = false;
        assertTrue(tradeMod.evaluate(ctx).allowed);
    }

    function test_customDataEnforcesCoreAndRecordsMigrationAttestation() public {
        OpenFourModuleTypes.TradeHookContext memory tCtx = OpenFourModuleTypes.TradeHookContext({
            token: TOKEN,
            trader: LAUNCHER,
            requestedAmount: 100e18,
            executedAmount: 100e18,
            isBuy: true,
            timestamp: block.timestamp,
            blockNumber: block.number,
            curveQuote: 1 ether,
            traderQuote: 1 ether,
            proof: ""
        });

        vm.prank(STRANGER);
        vm.expectRevert(abi.encodeWithSelector(CipherRaiseCustomData.OnlyFourCore.selector, STRANGER));
        customData.afterHook(tCtx);

        vm.prank(CORE);
        customData.afterHook(tCtx);
        assertEq(customData.tradeCount(), 1);

        OpenFourModuleTypes.MigrateHookContext memory mCtx = OpenFourModuleTypes.MigrateHookContext({
            vault: address(0x5555),
            token: TOKEN,
            quoteAsset: address(0x6666),
            creator: LAUNCHER,
            totalRaised: 2.5 ether,
            remainingForSale: 0,
            timestamp: 1234567
        });

        vm.prank(STRANGER);
        vm.expectRevert(abi.encodeWithSelector(CipherRaiseCustomData.OnlyFourCore.selector, STRANGER));
        customData.onMigrate(mCtx);

        vm.prank(CORE);
        customData.onMigrate(mCtx);
        assertTrue(customData.migrated());
        assertEq(customData.migrationTotalRaised(), 2.5 ether);
        assertEq(customData.migratedAt(), 1234567);
    }
}
