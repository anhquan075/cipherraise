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
    /// @notice True for every raise this factory opened. A look-alike contract can copy a launcher, not this record.
    mapping(address launcher => bool created) public isLauncher;

    event OpenFourLauncherCreated(address indexed launcher, address indexed creator, address indexed quoteAdapter);

    error ZeroAddress();
    error UnsupportedQuoteAdapter(address adapter);

    constructor(
        address core_,
        address shareTokenDeployer_,
        CoprocessorConfig memory fheConfig_,
        address[] memory quoteAdapters_
    ) {
        if (core_ == address(0) || shareTokenDeployer_ == address(0)) {
            revert ZeroAddress();
        }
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
        launcher = _open(c, LibClone.clone(implementation));
    }

    /// @notice Open a raise at `predictLauncher(msg.sender, salt)`. Use this when `paramsHash` commits to the launcher's
    ///         own address, as OpenFour modules that answer only to this launcher do. The address of a plain `create`
    ///         follows the factory's nonce, so anyone creating first would shift it and the raise could never launch.
    /// @param salt Chosen by the creator, usable once per creator.
    function createDeterministic(OpenFourRaiseConfig calldata c, bytes32 salt) external returns (address launcher) {
        launcher = _open(c, LibClone.cloneDeterministic(implementation, _saltOf(msg.sender, salt)));
    }

    /// @notice Where `createDeterministic(c, salt)` sent by `creator` puts the launcher.
    function predictLauncher(address creator, bytes32 salt) external view returns (address) {
        return LibClone.predictDeterministicAddress(implementation, _saltOf(creator, salt), address(this));
    }

    function _saltOf(address creator, bytes32 salt) private pure returns (bytes32) {
        return keccak256(abi.encode(creator, salt));
    }

    function _open(OpenFourRaiseConfig calldata c, address launcher) private returns (address) {
        if (!allowedQuoteAdapters[c.quoteAdapter]) revert UnsupportedQuoteAdapter(c.quoteAdapter);
        OpenFourCrowdLauncher(launcher).initialize(openFourCore, msg.sender, shareTokenDeployer, _fheConfig, c);
        isLauncher[launcher] = true;
        emit OpenFourLauncherCreated(launcher, msg.sender, c.quoteAdapter);
        return launcher;
    }

    function fheConfig() external view returns (CoprocessorConfig memory) {
        return _fheConfig;
    }
}
