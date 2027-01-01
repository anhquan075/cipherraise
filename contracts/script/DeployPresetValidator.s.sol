// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {CipherRaisePresetValidator} from "src/adapters/openfour-modules/CipherRaisePresetValidator.sol";

/// @notice Deploys the preset validator for our OpenFour fork on BSC Testnet. It wraps the validator of Bonding V1, the
///         preset ours is based on. `scripts/openfour-register-modules.ts` then puts it in our preset.
contract DeployPresetValidatorBSCTestnet is Script {
    address internal constant LAUNCHER_FACTORY_V150 = 0xbeB29cf3256A3E0E54ac455C6F9F9CF5F53f0203;
    address internal constant BONDING_V1_VALIDATOR = 0xD8590b6914d4D60FcCfe08A2087B9A3d3F2d6A70;

    function run() external {
        require(block.chainid == 97, "BSC Testnet (97) only");
        vm.startBroadcast(vm.envUint("PRIVATE_KEY"));
        CipherRaisePresetValidator validator =
            new CipherRaisePresetValidator(LAUNCHER_FACTORY_V150, BONDING_V1_VALIDATOR);
        vm.stopBroadcast();
        console2.log("CipherRaisePresetValidator:", address(validator));
    }
}
