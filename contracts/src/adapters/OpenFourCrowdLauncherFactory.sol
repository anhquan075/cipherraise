// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {LibClone} from "solady/utils/LibClone.sol";
import {OpenFourCrowdLauncher, OpenFourRaiseConfig} from "./OpenFourCrowdLauncher.sol";

/// @title OpenFourCrowdLauncherFactory
/// @notice Plain factory (no Flap Portal) deploying minimal-proxy clones of `OpenFourCrowdLauncher`. The quote
///         adapter allowlist is fixed at construction and nobody can upgrade a launcher after it is created.
contract OpenFourCrowdLauncherFactory {
    address public immutable implementation;
    address public immutable openFourCore;
    address public immutable shareTokenDeployer;

    CoprocessorConfig private _fheConfig;
    mapping(address adapter => bool allowed) public allowedQuoteAdapters;

    event OpenFourLauncherCreated(address indexed launcher, address indexed creator, address indexed quoteAdapter);

    error ZeroAddress();
    error UnsupportedQuoteAdapter(address adapter);

    constructor(
        address core_,
        address shareTokenDeployer_,
        CoprocessorConfig memory fheConfig_,
        address[] memory quoteAdapters_
    ) {
        if (core_ == address(0) || shareTokenDeployer_ == address(0)) revert ZeroAddress();
        openFourCore = core_;
        shareTokenDeployer = shareTokenDeployer_;
        _fheConfig = fheConfig_;
        implementation = address(new OpenFourCrowdLauncher());
        for (uint256 i; i < quoteAdapters_.length; ++i) {
            if (quoteAdapters_[i] == address(0)) revert ZeroAddress();
            allowedQuoteAdapters[quoteAdapters_[i]] = true;
        }
    }

    /// @notice Open a raise. `msg.sender` becomes the creator.
    function create(OpenFourRaiseConfig calldata c) external returns (address launcher) {
        if (!allowedQuoteAdapters[c.quoteAdapter]) revert UnsupportedQuoteAdapter(c.quoteAdapter);
        launcher = LibClone.clone(implementation);
        OpenFourCrowdLauncher(launcher).initialize(openFourCore, msg.sender, shareTokenDeployer, _fheConfig, c);
        emit OpenFourLauncherCreated(launcher, msg.sender, c.quoteAdapter);
    }

    function fheConfig() external view returns (CoprocessorConfig memory) {
        return _fheConfig;
    }
}
