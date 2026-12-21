// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";

/// @title OpenFourModuleTypes
/// @notice Exact ABI mirror of `four-meme-community/openfour-docs` structs for standalone compilation.
library OpenFourModuleTypes {
    struct ParamDescriptor {
        string name;
        string abiType;
        uint8 decimals;
        bool optional;
        string title;
        string defaultValue;
        string hint;
        string minValue;
        string maxValue;
    }

    struct ModuleEncodeSchema {
        string kind;
        uint8 version;
        ParamDescriptor[] params;
    }

    struct FeeTier {
        address recipient;
        uint16 bps;
    }

    struct TradeContext {
        address token;
        address trader;
        uint256 amount;
        bool isBuy;
        uint256 timestamp;
        uint256 blockNumber;
        uint256 remainingForSale;
        uint256 totalRaised;
        uint256 curveQuote;
        bytes proof;
    }

    struct TradeResult {
        bool allowed;
        uint256 minAmount;
        uint256 maxAmount;
        FeeTier[] fees;
        bytes revertData;
    }

    struct TradeHookContext {
        address token;
        address trader;
        uint256 requestedAmount;
        uint256 executedAmount;
        bool isBuy;
        uint256 timestamp;
        uint256 blockNumber;
        uint256 curveQuote;
        uint256 traderQuote;
        bytes proof;
    }

    struct MigrateHookContext {
        address vault;
        address token;
        address quoteAsset;
        address creator;
        uint256 totalRaised;
        uint256 remainingForSale;
        uint256 timestamp;
    }
}

/// @title CipherRaiseTradeModule
/// @notice Non-vacuous OpenFour Slot-3 (`Trade`) module matching `IOpenFourTradeModule`, `ITagDescriptor`,
///         and `IOpenFourModuleSchema` from `four-meme-community/openfour-docs`.
/// @dev Enforces `ctx.trader == linkedLauncher` on buys without checking `launchedToken` or
///      `RaiseState.Launched` so `OpenFourCrowdLauncher.launch()` (`createToken` -> `_buy` atomically
///      while `state == Unwrapping`) succeeds, while any external buyer receives a view-only,
///      non-reverting `TradeResult { allowed: false, revertData: abi.encodeWithSelector(...) }`.
///      NOTE: Fork/partner-submission prototype; OpenFour production module registration is governed.
contract CipherRaiseTradeModule is Initializable {
    string public constant TAG = "module.trade.cipherraise_sealed_v1";
    bytes8 public constant TAG_ID = bytes8(keccak256(bytes("module.trade.cipherraise_sealed_v1")));

    address public boundToken;
    address public fourCore;
    address public linkedLauncher;
    bytes private _initParams;
    string private _moduleVersion;

    error OnlyLinkedLauncher(address trader, address expected);
    error InvalidLauncherAddress();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function init(address token_, address fourCore_, bytes calldata params_, string calldata moduleVersion_)
        external
        initializer
    {
        if (token_ == address(0) || fourCore_ == address(0)) revert InvalidLauncherAddress();
        address launcher = abi.decode(params_, (address));
        if (launcher == address(0)) revert InvalidLauncherAddress();
        boundToken = token_;
        fourCore = fourCore_;
        linkedLauncher = launcher;
        _initParams = params_;
        _moduleVersion = moduleVersion_;
    }

    function descriptor() external view returns (bytes8 tagId, string memory tag, string memory version) {
        return (TAG_ID, TAG, bytes(_moduleVersion).length == 0 ? "1.0.0" : _moduleVersion);
    }

    function getInitParams() external view returns (bytes memory) {
        return _initParams;
    }

    function moduleEncodeSchema() external pure returns (OpenFourModuleTypes.ModuleEncodeSchema memory) {
        OpenFourModuleTypes.ParamDescriptor[] memory params = new OpenFourModuleTypes.ParamDescriptor[](1);
        params[0] = OpenFourModuleTypes.ParamDescriptor({
            name: "linkedLauncher",
            abiType: "address",
            decimals: 0,
            optional: false,
            title: "Linked OpenFourCrowdLauncher",
            defaultValue: "0x0000000000000000000000000000000000000000",
            hint: "Only this sealed-raise launcher may buy during bonding-curve execution.",
            minValue: "",
            maxValue: ""
        });
        return OpenFourModuleTypes.ModuleEncodeSchema({kind: "trade", version: 1, params: params});
    }

    /// @notice Strictly view-only non-reverting OpenFour `Trade` hook.
    function evaluate(OpenFourModuleTypes.TradeContext calldata ctx)
        external
        view
        returns (OpenFourModuleTypes.TradeResult memory result)
    {
        OpenFourModuleTypes.FeeTier[] memory fees = new OpenFourModuleTypes.FeeTier[](0);
        if (ctx.isBuy && ctx.trader != linkedLauncher) {
            return OpenFourModuleTypes.TradeResult({
                allowed: false,
                minAmount: 0,
                maxAmount: 0,
                fees: fees,
                revertData: abi.encodeWithSelector(OnlyLinkedLauncher.selector, ctx.trader, linkedLauncher)
            });
        }
        return OpenFourModuleTypes.TradeResult({
            allowed: true,
            minAmount: 0,
            maxAmount: type(uint256).max,
            fees: fees,
            revertData: ""
        });
    }
}
