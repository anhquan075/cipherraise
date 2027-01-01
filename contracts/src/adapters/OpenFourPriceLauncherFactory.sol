// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {LibClone} from "solady/utils/LibClone.sol";
import {OpenFourRaiseConfig} from "src/adapters/OpenFourCrowdLauncher.sol";
import {OpenFourPriceLauncher} from "src/adapters/OpenFourPriceLauncher.sol";

/// @title OpenFourPriceLauncherFactory
/// @notice Minimal-proxy factory deploying `OpenFourPriceLauncher` clones linked to an immutable
///         `OpenFourPriceLauncher` implementation (injected to keep factory initcode small).
contract OpenFourPriceLauncherFactory {
    address public immutable implementation;
    address public immutable openFourCore;
    address public immutable shareTokenDeployer;

    CoprocessorConfig private _fheConfig;
    mapping(address adapter => bool allowed) public allowedQuoteAdapters;
    mapping(address launcher => bool created) public isLauncher;

    event OpenFourPriceLauncherCreated(address indexed launcher, address indexed creator, address indexed quoteAdapter);

    error ZeroAddress();
    error UnsupportedQuoteAdapter(address adapter);

    constructor(
        address implementation_,
        address core_,
        address shareTokenDeployer_,
        CoprocessorConfig memory fheConfig_,
        address[] memory quoteAdapters_
    ) {
        if (implementation_ == address(0) || core_ == address(0) || shareTokenDeployer_ == address(0)) {
            revert ZeroAddress();
        }
        if (
            fheConfig_.ACLAddress == address(0) || fheConfig_.CoprocessorAddress == address(0)
                || fheConfig_.KMSVerifierAddress == address(0)
        ) {
            revert ZeroAddress();
        }
        implementation = implementation_;
        openFourCore = core_;
        shareTokenDeployer = shareTokenDeployer_;
        _fheConfig = fheConfig_;
        for (uint256 i; i < quoteAdapters_.length; ++i) {
            if (quoteAdapters_[i] == address(0)) revert ZeroAddress();
            allowedQuoteAdapters[quoteAdapters_[i]] = true;
        }
    }

    function create(OpenFourRaiseConfig calldata c) external returns (address launcher) {
        launcher = _open(c, LibClone.clone(implementation));
    }

    function createDeterministic(OpenFourRaiseConfig calldata c, bytes32 salt) external returns (address launcher) {
        launcher = _open(c, LibClone.cloneDeterministic(implementation, _saltOf(msg.sender, salt)));
    }

    function predictLauncher(address creator, bytes32 salt) external view returns (address) {
        return LibClone.predictDeterministicAddress(implementation, _saltOf(creator, salt), address(this));
    }

    function _saltOf(address creator, bytes32 salt) private pure returns (bytes32) {
        return keccak256(abi.encode(creator, salt));
    }

    function _open(OpenFourRaiseConfig calldata c, address launcher) private returns (address) {
        if (!allowedQuoteAdapters[c.quoteAdapter]) revert UnsupportedQuoteAdapter(c.quoteAdapter);
        OpenFourPriceLauncher(launcher).initialize(openFourCore, msg.sender, shareTokenDeployer, _fheConfig, c);
        isLauncher[launcher] = true;
        emit OpenFourPriceLauncherCreated(launcher, msg.sender, c.quoteAdapter);
        return launcher;
    }

    function fheConfig() external view returns (CoprocessorConfig memory) {
        return _fheConfig;
    }
}
