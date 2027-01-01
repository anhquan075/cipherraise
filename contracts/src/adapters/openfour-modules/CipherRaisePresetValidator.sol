// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {OpenFourInitParams} from "../OpenFourCrowdLauncher.sol";
import {OpenFourCrowdLauncherFactory} from "../OpenFourCrowdLauncherFactory.sol";

/// @notice OpenFour's `IOpenFourPresetValidator`.
interface IPresetValidator {
    function validate(uint256 presetId, OpenFourInitParams calldata params) external view;
}

/// @title CipherRaisePresetValidator
/// @notice Checks a token's settings before OpenFour's Core creates it on the preset that holds our trade and
///         custom-data modules. Each module sees only its own settings, so neither can tell that the other one names a
///         different raise. This contract can: both must name the same raise, and our factory must have opened it.
/// @dev Our checks are added to the ones the Bonding V1 preset already has (`baseValidator`), which run first.
///      Core does not tell a validator who is creating the token. So anyone with Core's signature can still create a
///      token that names a real raise; the trade module then lets only that raise buy it.
contract CipherRaisePresetValidator is IPresetValidator {
    OpenFourCrowdLauncherFactory public immutable factory;
    IPresetValidator public immutable baseValidator;

    error NotAContract(address account);
    error BadModuleParams();
    error DifferentRaises(address tradeLauncher, address dataLauncher);
    error WrongFactory(address got, address expected);
    error UnknownRaise(address launcher);

    constructor(address factory_, address baseValidator_) {
        if (factory_.code.length == 0) revert NotAContract(factory_);
        if (baseValidator_.code.length == 0) revert NotAContract(baseValidator_);
        factory = OpenFourCrowdLauncherFactory(factory_);
        baseValidator = IPresetValidator(baseValidator_);
    }

    /// @inheritdoc IPresetValidator
    function validate(uint256 presetId, OpenFourInitParams calldata params) external view {
        baseValidator.validate(presetId, params);

        if (params.tradeParams.length != 32 || params.customDataParams.length != 64) revert BadModuleParams();
        address launcher = abi.decode(params.tradeParams, (address));
        (address dataLauncher, address dataFactory) = abi.decode(params.customDataParams, (address, address));
        if (launcher != dataLauncher) revert DifferentRaises(launcher, dataLauncher);
        if (dataFactory != address(factory)) revert WrongFactory(dataFactory, address(factory));
        if (!factory.isLauncher(launcher)) revert UnknownRaise(launcher);
    }
}
