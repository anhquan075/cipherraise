// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {OpenFourCrowdLauncher, OpenFourInitParams} from "src/adapters/OpenFourCrowdLauncher.sol";
import {OpenFourCrowdLauncherFactory} from "src/adapters/OpenFourCrowdLauncherFactory.sol";
import {CipherRaisePresetValidator} from "src/adapters/openfour-modules/CipherRaisePresetValidator.sol";
import {OpenFourBase} from "./OpenFourLauncher.t.sol";

/// @notice Uses raises from a real factory and the validator Four.meme's own Bonding V1 preset has on our fork.
contract OpenFourPresetValidatorTest is OpenFourBase {
    address internal constant BONDING_V1_VALIDATOR = 0xD8590b6914d4D60FcCfe08A2087B9A3d3F2d6A70;

    CipherRaisePresetValidator internal validator;
    address internal raise;

    function setUp() public override {
        super.setUp();
        validator = new CipherRaisePresetValidator(address(ofFactory), BONDING_V1_VALIDATOR);
        raise = address(_create(_config(1000, 10_000, 5000, 0, 0)));
    }

    function _params(address tradeLauncher, address dataLauncher, address factory_)
        internal
        pure
        returns (OpenFourInitParams memory p)
    {
        p = _template();
        p.tradeParams = abi.encode(tradeLauncher);
        p.customDataParams = abi.encode(dataLauncher, factory_);
    }

    function test_acceptsALaunchWhoseModulesNameTheSameRaise() public view {
        validator.validate(PRESET_ID, _params(raise, raise, address(ofFactory)));
    }

    function test_answersTheCallOpenFoursCoreMakes() public view {
        assertEq(
            validator.validate.selector,
            bytes4(
                keccak256(
                    "validate(uint256,(string,string,string,uint256,uint256,uint256,address,bytes32,bytes,bytes,bytes,bytes,bytes,bytes))"
                )
            )
        );
    }

    function test_refusesModulesThatNameDifferentRaises() public {
        address other = address(_create(_config(1000, 10_000, 5000, 0, 0)));
        vm.expectRevert(abi.encodeWithSelector(CipherRaisePresetValidator.DifferentRaises.selector, raise, other));
        validator.validate(PRESET_ID, _params(raise, other, address(ofFactory)));
    }

    function test_refusesAnAddressThatIsNotARaise() public {
        vm.expectRevert(abi.encodeWithSelector(CipherRaisePresetValidator.UnknownRaise.selector, alice));
        validator.validate(PRESET_ID, _params(alice, alice, address(ofFactory)));
    }

    function test_refusesARaiseFromAnotherFactory() public {
        address[] memory adapters = new address[](1);
        adapters[0] = address(adapter);
        OpenFourCrowdLauncherFactory copy =
            new OpenFourCrowdLauncherFactory(address(core), address(shareDeployer), fheConfig, adapters);
        address lookalike = copy.create(_config(1000, 10_000, 5000, 0, 0));

        // It can name the factory that really made it, or claim ours.
        vm.expectRevert(
            abi.encodeWithSelector(CipherRaisePresetValidator.WrongFactory.selector, address(copy), address(ofFactory))
        );
        validator.validate(PRESET_ID, _params(lookalike, lookalike, address(copy)));
        vm.expectRevert(abi.encodeWithSelector(CipherRaisePresetValidator.UnknownRaise.selector, lookalike));
        validator.validate(PRESET_ID, _params(lookalike, lookalike, address(ofFactory)));
    }

    function test_refusesModuleSettingsOfTheWrongSize() public {
        OpenFourInitParams memory p = _params(raise, raise, address(ofFactory));
        p.tradeParams = "";
        vm.expectRevert(CipherRaisePresetValidator.BadModuleParams.selector);
        validator.validate(PRESET_ID, p);

        p = _params(raise, raise, address(ofFactory));
        p.customDataParams = abi.encode(raise);
        vm.expectRevert(CipherRaisePresetValidator.BadModuleParams.selector);
        validator.validate(PRESET_ID, p);

        p = _params(raise, raise, address(ofFactory));
        p.tradeParams = abi.encode(raise, raise);
        vm.expectRevert(CipherRaisePresetValidator.BadModuleParams.selector);
        validator.validate(PRESET_ID, p);
    }

    /// @dev Our checks come on top of the preset's own. The reason is the one Four.meme's validator gives.
    function test_stillAppliesTheRulesOfTheBondingPreset() public {
        OpenFourInitParams memory p = _params(raise, raise, address(ofFactory));
        p.saleAmount = p.maxSupply + 1;
        (bool ok, bytes memory reason) =
            BONDING_V1_VALIDATOR.staticcall(abi.encodeCall(CipherRaisePresetValidator.validate, (PRESET_ID, p)));
        assertFalse(ok);
        vm.expectRevert(reason);
        validator.validate(PRESET_ID, p);
    }

    function test_cannotBeDeployedWithoutAFactoryOrABaseValidator() public {
        vm.expectRevert(abi.encodeWithSelector(CipherRaisePresetValidator.NotAContract.selector, address(0)));
        new CipherRaisePresetValidator(address(0), BONDING_V1_VALIDATOR);
        vm.expectRevert(abi.encodeWithSelector(CipherRaisePresetValidator.NotAContract.selector, alice));
        new CipherRaisePresetValidator(address(ofFactory), alice);
    }
}
