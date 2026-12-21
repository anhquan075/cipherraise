// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {LaunchVaultAddresses} from "src/flap/LaunchVaultAddresses.sol";
import {CancellableConfidentialQuoteToken} from "src/quote/CancellableConfidentialQuoteToken.sol";
import {Erc20QuoteAdapter} from "src/quote/Erc20QuoteAdapter.sol";
import {NativeQuoteAdapter} from "src/quote/NativeQuoteAdapter.sol";
import {CrowdTaxVaultFactory} from "src/vault/CrowdTaxVaultFactory.sol";
import {ConfidentialCrowdLauncherFactory} from "src/ConfidentialCrowdLauncherFactory.sol";
import {OpenFourCrowdLauncherFactory} from "src/adapters/OpenFourCrowdLauncherFactory.sol";
import {CipherRaiseTradeModule} from "src/adapters/openfour-modules/CipherRaiseTradeModule.sol";
import {CipherRaiseCustomData} from "src/adapters/openfour-modules/CipherRaiseCustomData.sol";

/// @title DeployV320BSCTestnet
/// @notice Deploys CipherRaise `v3.2.0` (Flap MinCrowd + cancellable unwrap) and `openfour-v1.4.0`
///         alongside the existing `v3.0.0`/`v1.3.0` factories, reusing `ShareTokenDeployer`.
///         Also deploys reference `CipherRaiseTradeModule` and `CipherRaiseCustomData` implementations.
contract DeployV320BSCTestnet is Script {
    address internal constant ZAMA_ACL_97 = 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36;
    address internal constant ZAMA_COPROCESSOR_97 = 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08;
    address internal constant ZAMA_KMS_97 = 0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB;

    address internal constant QUOTE_USD = 0x190C989D5665a0e404B444b53CAE9AbCfb600157;
    address internal constant WBNB = 0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd;
    address internal constant SHARE_TOKEN_DEPLOYER = 0xDa2B359063429ec04A96F0FfB9585ff89d5Bf384;
    address internal constant OPENFOUR_FORK_CORE = 0x4C4ED54F3c9277d7284b115F42E02C4427B02999;

    function run() external {
        require(block.chainid == 97, "BSC Testnet (97) only");
        require(
            QUOTE_USD.code.length > 0 && WBNB.code.length > 0 && SHARE_TOKEN_DEPLOYER.code.length > 0
                && OPENFOUR_FORK_CORE.code.length > 0,
            "dependency missing"
        );

        CoprocessorConfig memory fheCfg = CoprocessorConfig({
            ACLAddress: ZAMA_ACL_97,
            CoprocessorAddress: ZAMA_COPROCESSOR_97,
            KMSVerifierAddress: ZAMA_KMS_97
        });
        address hub = LaunchVaultAddresses.hub();
        address guardian = LaunchVaultAddresses.guardian();

        vm.startBroadcast(vm.envUint("PRIVATE_KEY"));

        CancellableConfidentialQuoteToken cUsd = new CancellableConfidentialQuoteToken(
            "Confidential USD v2", "cUSD", "", IERC20(QUOTE_USD), fheCfg
        );
        Erc20QuoteAdapter erc20Adapter = new Erc20QuoteAdapter(QUOTE_USD, address(cUsd));

        CancellableConfidentialQuoteToken cWbnb = new CancellableConfidentialQuoteToken(
            "Confidential WBNB v2", "cWBNB", "", IERC20(WBNB), fheCfg
        );
        NativeQuoteAdapter nativeAdapter = new NativeQuoteAdapter(WBNB, address(cWbnb));
        Erc20QuoteAdapter ofWbnbAdapter = new Erc20QuoteAdapter(WBNB, address(cWbnb));

        address[] memory flapAdapters = new address[](2);
        flapAdapters[0] = address(erc20Adapter);
        flapAdapters[1] = address(nativeAdapter);

        CrowdTaxVaultFactory vaultFactory = new CrowdTaxVaultFactory(hub, guardian, fheCfg, flapAdapters);
        ConfidentialCrowdLauncherFactory launcherFactory = new ConfidentialCrowdLauncherFactory(
            hub, guardian, address(vaultFactory), SHARE_TOKEN_DEPLOYER, fheCfg, flapAdapters
        );

        address[] memory ofAdapters = new address[](1);
        ofAdapters[0] = address(ofWbnbAdapter);
        OpenFourCrowdLauncherFactory ofFactory =
            new OpenFourCrowdLauncherFactory(OPENFOUR_FORK_CORE, SHARE_TOKEN_DEPLOYER, fheCfg, ofAdapters);

        CipherRaiseTradeModule tradeModuleImpl = new CipherRaiseTradeModule();
        CipherRaiseCustomData customDataImpl = new CipherRaiseCustomData();

        vm.stopBroadcast();

        console2.log("CancellableCUSD:", address(cUsd));
        console2.log("Erc20QuoteAdapterV2:", address(erc20Adapter));
        console2.log("CancellableCWBNB:", address(cWbnb));
        console2.log("NativeQuoteAdapterV2:", address(nativeAdapter));
        console2.log("OpenFourWbnbAdapterV2:", address(ofWbnbAdapter));
        console2.log("CrowdTaxVaultFactoryV2:", address(vaultFactory));
        console2.log("VaultBeaconV2:", vaultFactory.beacon());
        console2.log("ConfidentialCrowdLauncherFactoryV320:", address(launcherFactory));
        console2.log("LauncherBeaconV320:", launcherFactory.beacon());
        console2.log("OpenFourCrowdLauncherFactoryV140:", address(ofFactory));
        console2.log("OpenFourLauncherImplV140:", ofFactory.implementation());
        console2.log("CipherRaiseTradeModuleImpl:", address(tradeModuleImpl));
        console2.log("CipherRaiseCustomDataImpl:", address(customDataImpl));
    }
}
