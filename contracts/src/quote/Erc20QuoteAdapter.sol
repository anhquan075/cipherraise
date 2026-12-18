// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {IQuoteAdapter} from "src/quote/IQuoteAdapter.sol";

/// @title Erc20QuoteAdapter
/// @notice Immutable adapter pairing an enabled Flap ERC-20 quote token with its ERC-7984 wrapper.
contract Erc20QuoteAdapter is IQuoteAdapter {
    address private immutable _UNDERLYING;
    address private immutable _C_QUOTE;

    error ZeroAddress();
    error UnderlyingMismatch();
    error InvalidRate();

    /// @notice Construct an immutable adapter binding `underlying_` to `cQuote_`.
    /// @param underlying_ The Flap-enabled ERC-20 quote token address.
    /// @param cQuote_ The deployed `ERC7984ERC20Wrapper` wrapping `underlying_`.
    constructor(address underlying_, address cQuote_) {
        if (underlying_ == address(0) || cQuote_ == address(0)) revert ZeroAddress();
        if (IERC7984ERC20Wrapper(cQuote_).underlying() != underlying_) revert UnderlyingMismatch();
        if (IERC7984ERC20Wrapper(cQuote_).rate() == 0) revert InvalidRate();
        _UNDERLYING = underlying_;
        _C_QUOTE = cQuote_;
    }

    /// @inheritdoc IQuoteAdapter
    function portalQuoteToken() external view override returns (address) {
        return _UNDERLYING;
    }

    /// @inheritdoc IQuoteAdapter
    function underlyingToken() external view override returns (address) {
        return _UNDERLYING;
    }

    /// @inheritdoc IQuoteAdapter
    function confidentialQuoteToken() external view override returns (address) {
        return _C_QUOTE;
    }

    /// @inheritdoc IQuoteAdapter
    function rate() external view override returns (uint256) {
        return IERC7984ERC20Wrapper(_C_QUOTE).rate();
    }

    /// @inheritdoc IQuoteAdapter
    function isNative() external pure override returns (bool) {
        return false;
    }
}
