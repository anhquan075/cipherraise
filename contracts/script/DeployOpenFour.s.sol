// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {Erc20QuoteAdapter} from "src/quote/Erc20QuoteAdapter.sol";
import {OpenFourCrowdLauncherFactory} from "src/adapters/OpenFourCrowdLauncherFactory.sol";

/// @title DeployOpenFourBSCTestnet
/// @notice Deploys the OpenFour launcher factory on BSC Testnet (97), pointing at our own OpenFour fork's Core. It uses
///         a WBNB quote adapter (OpenFour's Core pulls an ERC-20, so the native adapter cannot be used): the one already
///         live when it exists, otherwise a new one. Reuses the live cWBNB token and the live share token deployer.
///         Nothing already deployed is changed.
contract DeployOpenFourBSCTestnet is Script {
    address internal constant ZAMA_ACL_97 = 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36;
    address internal constant ZAMA_COPROCESSOR_97 = 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08;
    address internal constant ZAMA_KMS_97 = 0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB;

    address internal constant WBNB = 0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd;
    address internal constant CWBNB = 0x627285B92420760AeC996141FBf3a0Bf19E6673d;
    address internal constant SHARE_TOKEN_DEPLOYER = 0xDa2B359063429ec04A96F0FfB9585ff89d5Bf384;
    /// @dev The WBNB adapter deployed with the first OpenFour factory; reused so the web app and the records keep one address.
    address internal constant EXISTING_WBNB_ADAPTER = 0xD329064C18AaB4338d8e4D17Adb193e268fD60A6;
    /// @dev Our own fork of OpenFour's Core (see scripts/openfour-fork-deploy.md), not OpenFour's production Core.
    address internal constant OPENFOUR_FORK_CORE = 0x4C4ED54F3c9277d7284b115F42E02C4427B02999;

    function run() external {
        require(block.chainid == 97, "BSC Testnet (97) only");
        require(
            CWBNB.code.length > 0 && SHARE_TOKEN_DEPLOYER.code.length > 0 && OPENFOUR_FORK_CORE.code.length > 0,
            "dependency missing"
        );
        CoprocessorConfig memory fheCfg = CoprocessorConfig({
            ACLAddress: ZAMA_ACL_97,
            CoprocessorAddress: ZAMA_COPROCESSOR_97,
            KMSVerifierAddress: ZAMA_KMS_97
        });

        vm.startBroadcast(vm.envUint("PRIVATE_KEY"));
        address wbnbAdapter = EXISTING_WBNB_ADAPTER.code.length > 0
            ? EXISTING_WBNB_ADAPTER
            : address(new Erc20QuoteAdapter(WBNB, CWBNB));
        address[] memory adapters = new address[](1);
        adapters[0] = wbnbAdapter;
        OpenFourCrowdLauncherFactory factory =
            new OpenFourCrowdLauncherFactory(OPENFOUR_FORK_CORE, SHARE_TOKEN_DEPLOYER, fheCfg, adapters);
        vm.stopBroadcast();

        console2.log("Erc20QuoteAdapter (WBNB):", wbnbAdapter);
        console2.log("OpenFourCrowdLauncherFactory:", address(factory));
        console2.log("OpenFourCrowdLauncher implementation:", factory.implementation());
    }
}
