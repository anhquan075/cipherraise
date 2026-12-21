// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {LibClone} from "solady/utils/LibClone.sol";
import {
    CipherRaiseTradeModule,
    OpenFourModuleTypes
} from "src/adapters/openfour-modules/CipherRaiseTradeModule.sol";
import {CipherRaiseCustomData} from "src/adapters/openfour-modules/CipherRaiseCustomData.sol";
import {OpenFourCrowdLauncher, OpenFourRaiseConfig} from "src/adapters/OpenFourCrowdLauncher.sol";
import {OpenFourCrowdLauncherFactory} from "src/adapters/OpenFourCrowdLauncherFactory.sol";
import {OpenFourForkTest} from "./OpenFourFork.t.sol";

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
