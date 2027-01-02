// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {LaunchVaultAddresses} from "src/flap/LaunchVaultAddresses.sol";
import {IQuoteAdapter} from "src/quote/IQuoteAdapter.sol";
import {CancellableConfidentialQuoteToken} from "src/quote/CancellableConfidentialQuoteToken.sol";
import {CrowdTaxVaultFactory} from "src/vault/CrowdTaxVaultFactory.sol";
import {WhitelistCrowdLauncherFactory} from "src/whitelist/WhitelistCrowdLauncherFactory.sol";

/// @title DeployWhitelistBSCTestnet
/// @notice Deploys the factory of raises with a private whitelist (docs/private-whitelist.md) on BSC Testnet (97), with
///         Semaphore v4's verifier. The factory deploys the whitelist and the launcher. Everything else is the `v3.3.0`
///         deployment already live: the wrapped quote tokens, their adapters, the share token deployer and the tax vault
///         factory. The deploying wallet gets no rights: Flap's Guardian is the only one that can upgrade the launcher or
///         change the adapters, and nobody can change a list.
contract DeployWhitelistBSCTestnet is Script {
    address internal constant ZAMA_ACL_97 = 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36;
    address internal constant ZAMA_COPROCESSOR_97 = 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08;
    address internal constant ZAMA_KMS_97 = 0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB;

    address internal constant USD_ADAPTER = 0xd653343c8F3D4e4D8cC23efD0A2Da0bf8135c0f4;
    address internal constant BNB_ADAPTER = 0xd83F5A50904c2C1B216dff55725c5E17109b2815;
    address internal constant SHARE_TOKEN_DEPLOYER = 0xDa2B359063429ec04A96F0FfB9585ff89d5Bf384;
    address internal constant TAX_VAULT_FACTORY = 0x6f60a8E869e278210B93fA43623DAa1F3a599936;

    function run() external returns (WhitelistCrowdLauncherFactory factory) {
        require(block.chainid == 97, "BSC Testnet (97) only");
        require(SHARE_TOKEN_DEPLOYER.code.length > 0, "share token deployer missing");
        address[] memory adapters = new address[](2);
        adapters[0] = USD_ADAPTER;
        adapters[1] = BNB_ADAPTER;
        for (uint256 i; i < adapters.length; ++i) {
            // A wrapper without cancellation has no `unwrapCancelled`, so this reverts for it.
            CancellableConfidentialQuoteToken(IQuoteAdapter(adapters[i]).confidentialQuoteToken()).unwrapCancelled(0);
            require(
                CrowdTaxVaultFactory(TAX_VAULT_FACTORY)
                    .isQuoteTokenSupported(IQuoteAdapter(adapters[i]).portalQuoteToken()),
                "tax vault factory does not take this quote"
            );
        }

        vm.startBroadcast(vm.envUint("PRIVATE_KEY"));
        SemaphoreVerifier verifier = new SemaphoreVerifier();
        factory = new WhitelistCrowdLauncherFactory(
            LaunchVaultAddresses.hub(),
            LaunchVaultAddresses.guardian(),
            TAX_VAULT_FACTORY,
            SHARE_TOKEN_DEPLOYER,
            address(verifier),
            CoprocessorConfig({
                ACLAddress: ZAMA_ACL_97, CoprocessorAddress: ZAMA_COPROCESSOR_97, KMSVerifierAddress: ZAMA_KMS_97
            }),
            adapters
        );
        vm.stopBroadcast();
        console2.log("SemaphoreVerifier:", address(verifier));
        console2.log("WhitelistCrowdLauncherFactory:", address(factory));
        console2.log("PrivateWhitelist:", address(factory.whitelist()));
        console2.log("Launcher implementation:", factory.beaconImplementation());
        console2.log("Block:", block.number);
    }
}
