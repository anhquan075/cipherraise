// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {IQuoteAdapter} from "src/quote/IQuoteAdapter.sol";

/// @title NativeQuoteAdapter
/// @notice Immutable adapter pairing native BNB (`quoteToken == address(0)`) with a WBNB ERC-7984 wrapper.
contract NativeQuoteAdapter is IQuoteAdapter {
    address private immutable _WBNB;
    address private immutable _C_WBNB;

    error ZeroAddress();
    error UnderlyingMismatch();
    error InvalidRate();

    /// @notice Construct an immutable adapter binding `wbnb_` to `cWbnb_`.
    /// @param wbnb_ Canonical wrapped BNB (`WBNB`) token address.
    /// @param cWbnb_ The deployed `ERC7984ERC20Wrapper` wrapping `wbnb_`.
    constructor(address wbnb_, address cWbnb_) {
        if (wbnb_ == address(0) || cWbnb_ == address(0)) revert ZeroAddress();
        if (IERC7984ERC20Wrapper(cWbnb_).underlying() != wbnb_) revert UnderlyingMismatch();
        if (IERC7984ERC20Wrapper(cWbnb_).rate() == 0) revert InvalidRate();
        _WBNB = wbnb_;
        _C_WBNB = cWbnb_;
    }

    /// @inheritdoc IQuoteAdapter
    function portalQuoteToken() external pure override returns (address) {
        return address(0);
    }

    /// @inheritdoc IQuoteAdapter
    function underlyingToken() external view override returns (address) {
        return _WBNB;
    }

    /// @inheritdoc IQuoteAdapter
    function confidentialQuoteToken() external view override returns (address) {
        return _C_WBNB;
    }

    /// @inheritdoc IQuoteAdapter
    function rate() external view override returns (uint256) {
        return IERC7984ERC20Wrapper(_C_WBNB).rate();
    }

    /// @inheritdoc IQuoteAdapter
    function isNative() external pure override returns (bool) {
        return true;
    }
}
