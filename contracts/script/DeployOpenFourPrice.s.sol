// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {OpenFourPriceLauncher} from "src/adapters/OpenFourPriceLauncher.sol";
import {OpenFourPriceLauncherFactory} from "src/adapters/OpenFourPriceLauncherFactory.sol";
import {IQuoteAdapter} from "src/quote/IQuoteAdapter.sol";
import {CancellableConfidentialQuoteToken} from "src/quote/CancellableConfidentialQuoteToken.sol";

/// @title DeployOpenFourPriceBSCTestnet
/// @notice Deploys `OpenFourPriceLauncher` (linked against the live `PriceLevels` library) and
///         `OpenFourPriceLauncherFactory` on BSC Testnet (97), reusing the deployed OpenFour fork Core,
///         `ShareTokenDeployer`, and `wbnbQuoteAdapter`. Dry-run without `--broadcast`.
contract DeployOpenFourPriceBSCTestnet is Script {
    address internal constant ZAMA_ACL_97 = 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36;
    address internal constant ZAMA_COPROCESSOR_97 = 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08;
    address internal constant ZAMA_KMS_97 = 0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB;

    address internal constant OPENFOUR_FORK_CORE = 0x4C4ED54F3c9277d7284b115F42E02C4427B02999;
    address internal constant WBNB_ADAPTER = 0xA52a7538ebF486E85f707A063a2Be67aA5a623be;
    address internal constant SHARE_TOKEN_DEPLOYER = 0xDa2B359063429ec04A96F0FfB9585ff89d5Bf384;

    function run() external returns (OpenFourPriceLauncher implementation, OpenFourPriceLauncherFactory factory) {
        require(block.chainid == 97, "BSC Testnet (97) only");
        require(OPENFOUR_FORK_CORE.code.length > 0, "OpenFour fork Core missing");
        require(SHARE_TOKEN_DEPLOYER.code.length > 0, "ShareTokenDeployer missing");
        CancellableConfidentialQuoteToken(IQuoteAdapter(WBNB_ADAPTER).confidentialQuoteToken()).unwrapCancelled(0);

        address[] memory adapters = new address[](1);
        adapters[0] = WBNB_ADAPTER;

        vm.startBroadcast(vm.envUint("PRIVATE_KEY"));
        implementation = new OpenFourPriceLauncher();
        factory = new OpenFourPriceLauncherFactory(
            address(implementation),
            OPENFOUR_FORK_CORE,
            SHARE_TOKEN_DEPLOYER,
            CoprocessorConfig({
                ACLAddress: ZAMA_ACL_97, CoprocessorAddress: ZAMA_COPROCESSOR_97, KMSVerifierAddress: ZAMA_KMS_97
            }),
            adapters
        );
        vm.stopBroadcast();

        console2.log("OpenFourPriceLauncher implementation:", address(implementation));
        console2.log("OpenFourPriceLauncherFactory:", address(factory));
        console2.log("Block:", block.number);
    }
}
