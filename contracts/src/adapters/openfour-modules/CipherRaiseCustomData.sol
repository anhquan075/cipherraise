// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {OpenFourModuleTypes} from "./CipherRaiseTradeModule.sol";

/// @title CipherRaiseCustomData
/// @notice OpenFour Slot-5 (`CustomData`) module matching `IOpenFourCustomDataModule`, `ITagDescriptor`,
///         and `IOpenFourModuleSchema` from `four-meme-community/openfour-docs`.
/// @dev Records verifiable Zama-sealed raise provenance (`linkedLauncher`, `factory`), post-trade buy/sell
///      counts via `afterHook`, and post-migration attestation via `onMigrate`. Only `fourCore` may call hooks.
///      NOTE: Fork/partner-submission prototype; OpenFour production module registration is governed.
contract CipherRaiseCustomData is Initializable {
    string public constant TAG = "module.data.cipherraise_sealed_v1";
    bytes8 public constant TAG_ID = bytes8(keccak256(bytes("module.data.cipherraise_sealed_v1")));

    address public token;
    address public fourCore;
    address public linkedLauncher;
    address public factory;
    bool public migrated;
    uint256 public migratedAt;
    uint256 public migrationTotalRaised;
    uint256 public migrationRemainingForSale;
    uint256 public tradeCount;
    string private _moduleVersion;

    event SealedRaiseAttested(
        address indexed token, address indexed launcher, uint256 totalRaised, uint256 remainingForSale
    );
    event SealedRaiseTradeRecorded(address indexed token, address indexed trader, bool isBuy, uint256 executedAmount);

    error OnlyFourCore(address caller);
    error WrongToken(address got, address expected);
    error ZeroAddress();

    modifier onlyFourCore() {
        if (msg.sender != fourCore) revert OnlyFourCore(msg.sender);
        _;
    }

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function init(address token_, address fourCore_, bytes calldata params_, string calldata moduleVersion_)
        external
        initializer
    {
        if (token_ == address(0) || fourCore_ == address(0)) revert ZeroAddress();
        (address launcher_, address factory_) = abi.decode(params_, (address, address));
        if (launcher_ == address(0) || factory_ == address(0)) revert ZeroAddress();
        token = token_;
        fourCore = fourCore_;
        linkedLauncher = launcher_;
        factory = factory_;
        _moduleVersion = moduleVersion_;
    }

    function descriptor() external view returns (bytes8 tagId, string memory tag, string memory version) {
        return (TAG_ID, TAG, bytes(_moduleVersion).length == 0 ? "1.0.0" : _moduleVersion);
    }

    function moduleEncodeSchema() external pure returns (OpenFourModuleTypes.ModuleEncodeSchema memory) {
        OpenFourModuleTypes.ParamDescriptor[] memory params = new OpenFourModuleTypes.ParamDescriptor[](2);
        params[0] = OpenFourModuleTypes.ParamDescriptor({
            name: "linkedLauncher",
            abiType: "address",
            decimals: 0,
            optional: false,
            title: "Linked OpenFourCrowdLauncher",
            defaultValue: "0x0000000000000000000000000000000000000000",
            hint: "Sealed-raise launcher that funded this token launch.",
            minValue: "",
            maxValue: ""
        });
        params[1] = OpenFourModuleTypes.ParamDescriptor({
            name: "factory",
            abiType: "address",
            decimals: 0,
            optional: false,
            title: "OpenFourCrowdLauncherFactory",
            defaultValue: "0x0000000000000000000000000000000000000000",
            hint: "Factory that deployed the linked launcher proxy.",
            minValue: "",
            maxValue: ""
        });
        return OpenFourModuleTypes.ModuleEncodeSchema({kind: "customData", version: 1, params: params});
    }

    function afterHook(OpenFourModuleTypes.TradeHookContext calldata ctx) external onlyFourCore {
        if (ctx.token != token) revert WrongToken(ctx.token, token);
        tradeCount += 1;
        emit SealedRaiseTradeRecorded(ctx.token, ctx.trader, ctx.isBuy, ctx.executedAmount);
    }

    function onMigrate(OpenFourModuleTypes.MigrateHookContext calldata ctx) external onlyFourCore {
        if (ctx.token != token) revert WrongToken(ctx.token, token);
        migrated = true;
        migratedAt = ctx.timestamp;
        migrationTotalRaised = ctx.totalRaised;
        migrationRemainingForSale = ctx.remainingForSale;
        emit SealedRaiseAttested(ctx.token, linkedLauncher, ctx.totalRaised, ctx.remainingForSale);
    }
}
