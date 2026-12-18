// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";

/// @title IShareTokenDeployer
/// @notice Deploys an ERC-7984 confidential wrapper (`cTOKEN`) for a newly launched Flap token.
interface IShareTokenDeployer {
    /// @notice Deploy a fresh `ConfidentialQuoteToken` wrapping `underlying_`.
    /// @param name_ Display name for the confidential wrapper.
    /// @param symbol_ Display symbol for the confidential wrapper.
    /// @param underlying_ Launched Flap tax token ERC-20 address.
    /// @param fheConfig_ Explicit Zama CoprocessorConfig for the target chain.
    /// @return token Deployed `ConfidentialQuoteToken` wrapper address.
    function deployShareToken(
        string calldata name_,
        string calldata symbol_,
        IERC20 underlying_,
        CoprocessorConfig calldata fheConfig_
    ) external returns (address token);
}

/// @title ShareTokenDeployer
/// @notice Dedicated factory helper keeping `ConfidentialQuoteToken` creation bytecode out of
///         `ConfidentialCrowdLauncher` to remain safely under the EIP-170 24,576-byte limit.
contract ShareTokenDeployer is IShareTokenDeployer {
    error ZeroAddress();

    /// @inheritdoc IShareTokenDeployer
    function deployShareToken(
        string calldata name_,
        string calldata symbol_,
        IERC20 underlying_,
        CoprocessorConfig calldata fheConfig_
    ) external override returns (address token) {
        if (address(underlying_) == address(0)) revert ZeroAddress();
        ConfidentialQuoteToken deployed = new ConfidentialQuoteToken(name_, symbol_, "", underlying_, fheConfig_);
        token = address(deployed);
    }
}
