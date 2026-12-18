// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

/// @title IQuoteAdapter
/// @notice Abstracts native BNB vs ERC-20 quote assets behind a uniform ERC-7984 wrapper interface.
interface IQuoteAdapter {
    /// @notice Quote token passed to Flap `CreateTaxTokenParams.quoteToken` (`address(0)` for native BNB).
    function portalQuoteToken() external view returns (address);

    /// @notice Underlying ERC-20 wrapped by `confidentialQuoteToken()` (WBNB for native mode, or the ERC-20 itself).
    function underlyingToken() external view returns (address);

    /// @notice The ERC-7984 confidential wrapper token accepted by `ConfidentialCrowdLauncher`.
    function confidentialQuoteToken() external view returns (address);

    /// @notice Conversion factor from 6-decimal confidential units to underlying token wei (`10^(dec - 6)` or `1`).
    function rate() external view returns (uint256);

    /// @notice True when the underlying Flap Pool Launch uses native BNB (`quoteToken == address(0)`).
    function isNative() external view returns (bool);
}
