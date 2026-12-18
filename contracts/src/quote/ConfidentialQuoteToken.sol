// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {ERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";

/// @title ConfidentialQuoteToken
/// @notice Concrete ERC-7984 wrapper over a quote ERC-20 (e.g. Flap USD or WBNB), initialized with
///         explicit Zama CoprocessorConfig so it supports non-default chains such as BSC Testnet (97).
contract ConfidentialQuoteToken is ERC7984ERC20Wrapper {
    /// @notice Deploy the confidential quote wrapper and wire Zama's coprocessor configuration.
    constructor(
        string memory name_,
        string memory symbol_,
        string memory contractUri_,
        IERC20 underlying_,
        CoprocessorConfig memory fheConfig_
    ) ERC7984(name_, symbol_, contractUri_) ERC7984ERC20Wrapper(underlying_) {
        FHE.setCoprocessor(fheConfig_);
    }
}
