// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {LaunchVaultAddresses} from "src/flap/LaunchVaultAddresses.sol";
import {IQuoteAdapter} from "src/quote/IQuoteAdapter.sol";
import {CancellableConfidentialQuoteToken} from "src/quote/CancellableConfidentialQuoteToken.sol";
import {CrowdTaxVaultFactory} from "src/vault/CrowdTaxVaultFactory.sol";
import {ConfidentialCrowdLauncherFactory} from "src/ConfidentialCrowdLauncherFactory.sol";
import {OpenFourCrowdLauncherFactory} from "src/adapters/OpenFourCrowdLauncherFactory.sol";

/// @title DeployV330BSCTestnet
/// @notice Deploys the launcher factories of `v3.3.0` (Flap) and `openfour-v1.5.0` on BSC Testnet (97). Nothing else
///         changed since `v3.2.0`, so the wrapped quote tokens, their adapters, the share token deployer and the tax vault
///         factory are the ones already live. It refuses an adapter whose wrapped token cannot cancel an unwrap, because a
///         raise on such a token could not give the money back if its launch never happened.
///         `--sig 'deployOpenFour()'` or `--sig 'deployFlap()'` deploys one of the two.
///         For a chain with none of these contracts yet, `DeployV320.s.sol` shows how each one is created.
contract DeployV330BSCTestnet is Script {
    address internal constant ZAMA_ACL_97 = 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36;
    address internal constant ZAMA_COPROCESSOR_97 = 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08;
    address internal constant ZAMA_KMS_97 = 0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB;

    address internal constant USD_ADAPTER = 0xd653343c8F3D4e4D8cC23efD0A2Da0bf8135c0f4;
    address internal constant BNB_ADAPTER = 0xd83F5A50904c2C1B216dff55725c5E17109b2815;
    address internal constant OPENFOUR_WBNB_ADAPTER = 0xA52a7538ebF486E85f707A063a2Be67aA5a623be;
    address internal constant SHARE_TOKEN_DEPLOYER = 0xDa2B359063429ec04A96F0FfB9585ff89d5Bf384;
    address internal constant TAX_VAULT_FACTORY = 0x6f60a8E869e278210B93fA43623DAa1F3a599936;
    /// @dev Our own fork of OpenFour's Core (see scripts/openfour-fork-deploy.md), not OpenFour's production Core.
    address internal constant OPENFOUR_FORK_CORE = 0x4C4ED54F3c9277d7284b115F42E02C4427B02999;

    function run() external {
        deployFlap();
        deployOpenFour();
    }

    function deployFlap() public {
        _requireTestnet();
        address[] memory adapters = new address[](2);
        adapters[0] = USD_ADAPTER;
        adapters[1] = BNB_ADAPTER;
        for (uint256 i; i < adapters.length; ++i) {
            _requireCancellable(adapters[i]);
            require(
                CrowdTaxVaultFactory(TAX_VAULT_FACTORY)
                    .isQuoteTokenSupported(IQuoteAdapter(adapters[i]).portalQuoteToken()),
                "tax vault factory does not take this quote"
            );
        }

        vm.startBroadcast(vm.envUint("PRIVATE_KEY"));
        ConfidentialCrowdLauncherFactory flap = new ConfidentialCrowdLauncherFactory(
            LaunchVaultAddresses.hub(),
            LaunchVaultAddresses.guardian(),
            TAX_VAULT_FACTORY,
            SHARE_TOKEN_DEPLOYER,
            _fheConfig(),
            adapters
        );
        vm.stopBroadcast();
        console2.log("ConfidentialCrowdLauncherFactory:", address(flap));
        console2.log("LauncherBeacon:", flap.beacon());
    }

    function deployOpenFour() public {
        _requireTestnet();
        require(OPENFOUR_FORK_CORE.code.length > 0, "Core missing");
        address[] memory adapters = new address[](1);
        adapters[0] = OPENFOUR_WBNB_ADAPTER;
        _requireCancellable(OPENFOUR_WBNB_ADAPTER);

        vm.startBroadcast(vm.envUint("PRIVATE_KEY"));
        OpenFourCrowdLauncherFactory openFour =
            new OpenFourCrowdLauncherFactory(OPENFOUR_FORK_CORE, SHARE_TOKEN_DEPLOYER, _fheConfig(), adapters);
        vm.stopBroadcast();
        console2.log("OpenFourCrowdLauncherFactory:", address(openFour));
        console2.log("OpenFourCrowdLauncher implementation:", openFour.implementation());
    }

    function _requireTestnet() internal view {
        require(block.chainid == 97, "BSC Testnet (97) only");
        require(SHARE_TOKEN_DEPLOYER.code.length > 0, "share token deployer missing");
    }

    function _fheConfig() internal pure returns (CoprocessorConfig memory) {
        return CoprocessorConfig({
            ACLAddress: ZAMA_ACL_97, CoprocessorAddress: ZAMA_COPROCESSOR_97, KMSVerifierAddress: ZAMA_KMS_97
        });
    }

    /// @dev A wrapper without cancellation has no `unwrapCancelled`, so this reverts for it.
    function _requireCancellable(address adapter) internal view {
        CancellableConfidentialQuoteToken(IQuoteAdapter(adapter).confidentialQuoteToken()).unwrapCancelled(0);
    }
}
