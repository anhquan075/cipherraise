// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {LaunchVaultAddresses} from "src/flap/LaunchVaultAddresses.sol";
import {ShareTokenDeployer} from "src/ShareTokenDeployer.sol";
import {CrowdTaxVaultFactory} from "src/vault/CrowdTaxVaultFactory.sol";
import {ConfidentialCrowdLauncherFactory} from "src/ConfidentialCrowdLauncherFactory.sol";

/// @title DeployFactoriesBSCTestnet
/// @notice Deploys only the share deployer, the vault factory and the launcher factory on BSC Testnet (97), and
///         reuses the confidential cUSD and cWBNB tokens and their quote adapters that are already live. The two
///         factories take the adapters in their constructors, so this is the whole change a new launcher version needs.
contract DeployFactoriesBSCTestnet is Script {
    address internal constant ZAMA_ACL_97 = 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36;
    address internal constant ZAMA_COPROCESSOR_97 = 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08;
    address internal constant ZAMA_KMS_97 = 0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB;

    // Live since the first testnet deployment; see contracts/deployments/bsc-testnet.json, previousDeployments.v2_0_0.
    address internal constant ERC20_QUOTE_ADAPTER = 0xA19dC75388615D48BD209E032D6Fa85F0F2e52E0;
    address internal constant NATIVE_QUOTE_ADAPTER = 0x07E344feC1A87015C9531B8852743fBFB1575337;

    function run() external {
        require(block.chainid == 97, "BSC Testnet (97) only");
        require(ERC20_QUOTE_ADAPTER.code.length > 0 && NATIVE_QUOTE_ADAPTER.code.length > 0, "adapters not deployed");

        CoprocessorConfig memory fheCfg = CoprocessorConfig({
            ACLAddress: ZAMA_ACL_97,
            CoprocessorAddress: ZAMA_COPROCESSOR_97,
            KMSVerifierAddress: ZAMA_KMS_97
        });
        address hub = LaunchVaultAddresses.hub();
        address guardian = LaunchVaultAddresses.guardian();

        address[] memory adapters = new address[](2);
        adapters[0] = ERC20_QUOTE_ADAPTER;
        adapters[1] = NATIVE_QUOTE_ADAPTER;

        vm.startBroadcast(vm.envUint("PRIVATE_KEY"));
        ShareTokenDeployer shareDeployer = new ShareTokenDeployer();
        CrowdTaxVaultFactory vaultFactory = new CrowdTaxVaultFactory(hub, guardian, fheCfg, adapters);
        ConfidentialCrowdLauncherFactory factory = new ConfidentialCrowdLauncherFactory(
            hub, guardian, address(vaultFactory), address(shareDeployer), fheCfg, adapters
        );
        vm.stopBroadcast();

        console2.log("ShareTokenDeployer:", address(shareDeployer));
        console2.log("CrowdTaxVaultFactory:", address(vaultFactory));
        console2.log("VaultBeacon:", vaultFactory.beacon());
        console2.log("ConfidentialCrowdLauncherFactory:", address(factory));
        console2.log("LauncherBeacon:", factory.beacon());
    }
}
