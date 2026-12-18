// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {LaunchVaultAddresses} from "src/flap/LaunchVaultAddresses.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {Erc20QuoteAdapter} from "src/quote/Erc20QuoteAdapter.sol";
import {NativeQuoteAdapter} from "src/quote/NativeQuoteAdapter.sol";
import {ShareTokenDeployer} from "src/ShareTokenDeployer.sol";
import {CrowdTaxVaultFactory} from "src/vault/CrowdTaxVaultFactory.sol";
import {ConfidentialCrowdLauncherFactory} from "src/ConfidentialCrowdLauncherFactory.sol";

/// @title DeployBSCTestnet
/// @notice Deploys CipherRaise's confidential USD and WBNB wrappers, quote adapters, ShareTokenDeployer,
///         P1 `CrowdTaxVaultFactory`, and `ConfidentialCrowdLauncherFactory` on BSC Testnet (97).
contract DeployBSCTestnet is Script {
    address internal constant BSC_TESTNET_USD = 0x190C989D5665a0e404B444b53CAE9AbCfb600157;
    address internal constant BSC_TESTNET_WBNB = 0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd;
    address internal constant ZAMA_ACL_97 = 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36;
    address internal constant ZAMA_COPROCESSOR_97 = 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08;
    address internal constant ZAMA_KMS_97 = 0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB;

    function run() external {
        require(block.chainid == 97, "BSC Testnet (97) only");

        CoprocessorConfig memory fheCfg = CoprocessorConfig({
            ACLAddress: ZAMA_ACL_97,
            CoprocessorAddress: ZAMA_COPROCESSOR_97,
            KMSVerifierAddress: ZAMA_KMS_97
        });

        address hub = LaunchVaultAddresses.hub();
        address guardian = LaunchVaultAddresses.guardian();

        uint256 deployerKey = vm.envUint("PRIVATE_KEY");
        vm.startBroadcast(deployerKey);
        ConfidentialQuoteToken cUsd = new ConfidentialQuoteToken(
            "Confidential Flap USD", "cUSD", "", IERC20(BSC_TESTNET_USD), fheCfg
        );
        Erc20QuoteAdapter erc20Adapter = new Erc20QuoteAdapter(BSC_TESTNET_USD, address(cUsd));

        ConfidentialQuoteToken cWbnb = new ConfidentialQuoteToken(
            "Confidential Wrapped BNB", "cWBNB", "", IERC20(BSC_TESTNET_WBNB), fheCfg
        );
        NativeQuoteAdapter nativeAdapter = new NativeQuoteAdapter(BSC_TESTNET_WBNB, address(cWbnb));

        ShareTokenDeployer shareDeployer = new ShareTokenDeployer();

        address[] memory initialAdapters = new address[](2);
        initialAdapters[0] = address(erc20Adapter);
        initialAdapters[1] = address(nativeAdapter);

        CrowdTaxVaultFactory vaultFactory = new CrowdTaxVaultFactory(hub, guardian, fheCfg, initialAdapters);
        ConfidentialCrowdLauncherFactory factory = new ConfidentialCrowdLauncherFactory(
            hub, guardian, address(vaultFactory), address(shareDeployer), fheCfg, initialAdapters
        );
        vm.stopBroadcast();

        console2.log("ConfidentialQuoteToken_cUSD:", address(cUsd));
        console2.log("Erc20QuoteAdapter:", address(erc20Adapter));
        console2.log("ConfidentialQuoteToken_cWBNB:", address(cWbnb));
        console2.log("NativeQuoteAdapter:", address(nativeAdapter));
        console2.log("ShareTokenDeployer:", address(shareDeployer));
        console2.log("CrowdTaxVaultFactory:", address(vaultFactory));
        console2.log("VaultBeacon:", vaultFactory.beacon());
        console2.log("ConfidentialCrowdLauncherFactory:", address(factory));
        console2.log("LauncherBeacon:", factory.beacon());
    }
}
