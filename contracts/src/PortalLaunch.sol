// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Distribution, DistributionTarget} from "src/flap/Distribution.sol";
import {IPortalTypes, IPortal} from "src/flap/IPortal.sol";
import {LaunchExtensionHelper} from "src/flap/LaunchExtensionHelper.sol";

/// @title PortalLaunch
/// @notice The Flap launch call of `ConfidentialPriceLauncher`, with the same tax terms as `ConfidentialCrowdLauncher`.
///         PROTOTYPE, exercised by tests only.
/// @dev Deployed on its own and called with `delegatecall`, so Flap sees the launcher as the caller.
library PortalLaunch {
    struct Order {
        address hub;
        bytes32 salt;
        address quoteToken;
        uint256 quoteWei;
        uint256 value;
        uint256 totalSupply;
        uint256 poolToken;
        address creator;
        address vaultFactory;
    }

    /// @notice Launch the token. Everything outside the pool comes back to the caller through `initializeDistribution`.
    function launch(Order memory o, string memory name, string memory symbol, string memory meta)
        external
        returns (address token, address pool)
    {
        IPortalTypes.CreateTaxTokenParams memory p = _params(o);
        p.name = name;
        p.symbol = symbol;
        p.meta = meta;
        Distribution memory dist = Distribution({
            target: DistributionTarget.EXPLICIT,
            strategy: address(this),
            amount: uint128(o.totalSupply - o.poolToken),
            configData: ""
        });
        IPortalTypes.CreatorBuyParams memory creatorBuy;
        (token, pool) = IPortal(o.hub).launchTaxTokenV2{value: o.value}(p, dist, creatorBuy);
    }

    function _params(Order memory o) private view returns (IPortalTypes.CreateTaxTokenParams memory p) {
        p.totalSupply = o.totalSupply;
        p.salt = o.salt;
        p.quoteToken = o.quoteToken;
        p.dexId = 0;
        p.poolQuote = o.quoteWei;
        p.poolToken = o.poolToken;
        p.buyTaxRate = 300;
        p.sellTaxRate = 500;
        p.taxDuration = 30 days;
        p.antiFarmerDuration = 1 days;
        p.feeConfigs = _feeConfigs(o.vaultFactory);
        p.antiSniperMode = 0;
        p.exemptWindow = 0;
        p.exemptAddrs = new address[](0);
        p.creatorBuyQuote = 0;
        (p.extensionID, p.extensionData) = LaunchExtensionHelper.encodeCreator(o.creator);
        p.commissionReceiver = address(0);
    }

    function _feeConfigs(address vaultFactory) private view returns (IPortalTypes.FeeConfig[] memory fees) {
        fees = new IPortalTypes.FeeConfig[](2);
        if (vaultFactory != address(0)) {
            fees[0] = IPortalTypes.FeeConfig({
                feeType: IPortalTypes.FeeSlotType.VAULT,
                bps: 8000,
                configData: abi.encode(
                    IPortalTypes.FeeConfigVault({vaultFactory: vaultFactory, vaultData: abi.encode(address(this))})
                )
            });
            fees[1] = IPortalTypes.FeeConfig({feeType: IPortalTypes.FeeSlotType.DEFLATION, bps: 2000, configData: ""});
        } else {
            fees[0] = IPortalTypes.FeeConfig({feeType: IPortalTypes.FeeSlotType.DEFLATION, bps: 2000, configData: ""});
            fees[1] = IPortalTypes.FeeConfig({feeType: IPortalTypes.FeeSlotType.LP_BPS, bps: 8000, configData: ""});
        }
    }
}
