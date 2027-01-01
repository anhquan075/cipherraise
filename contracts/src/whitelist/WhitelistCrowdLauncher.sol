// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {PrivateWhitelist} from "src/whitelist/PrivateWhitelist.sol";

/// @title WhitelistCrowdLauncher
/// @notice PROTOTYPE, not deployed. `ConfidentialCrowdLauncher` that takes money only from wallets a `PrivateWhitelist`
///         admitted. Everything else, from the encrypted amounts to the refunds, is the inherited raise.
contract WhitelistCrowdLauncher is ConfidentialCrowdLauncher {
    /// @custom:oz-upgrades-unsafe-allow state-variable-immutable
    PrivateWhitelist public immutable whitelist;

    error NotOnWhitelist();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(PrivateWhitelist whitelist_) {
        whitelist = whitelist_;
    }

    function _checkContributor(address from) internal view override {
        if (!whitelist.isAdmitted(address(this), from)) revert NotOnWhitelist();
    }
}
