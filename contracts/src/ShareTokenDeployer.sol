// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {VestingWallet} from "@openzeppelin/contracts/finance/VestingWallet.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";

/// @title IShareTokenDeployer
/// @notice Deploys an ERC-7984 confidential wrapper (`cTOKEN`) for a newly launched Flap token, and the
///         linear vesting wallet that holds the creator's tranche.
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

    /// @notice Deploy a linear vesting wallet owned by `beneficiary`.
    /// @param beneficiary Address that receives the vested tokens (the raise creator).
    /// @param start Unix timestamp the schedule starts at.
    /// @param duration Seconds over which the balance vests linearly.
    /// @return wallet Deployed `VestingWallet` address.
    function deployVestingWallet(address beneficiary, uint64 start, uint64 duration) external returns (address wallet);
}

/// @title ShareTokenDeployer
/// @notice Dedicated factory helper keeping `ConfidentialQuoteToken` and `VestingWallet` creation bytecode
///         out of `ConfidentialCrowdLauncher` to remain safely under the EIP-170 24,576-byte limit.
///         Both functions only create new contracts and hold no state, so they are open to any caller.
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

    /// @inheritdoc IShareTokenDeployer
    function deployVestingWallet(address beneficiary, uint64 start, uint64 duration)
        external
        override
        returns (address wallet)
    {
        wallet = address(new VestingWallet(beneficiary, start, duration));
    }
}
