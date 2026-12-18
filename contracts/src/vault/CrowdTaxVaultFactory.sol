// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {LibClone} from "solady/utils/LibClone.sol";
import {UpgradeableBeacon} from "solady/utils/UpgradeableBeacon.sol";
import {Distribution} from "src/flap/Distribution.sol";
import {DirectLaunchVaultFactoryBase} from "src/flap/DirectLaunchVaultFactoryBase.sol";
import {IPortalTypes, IPortal} from "src/flap/IPortal.sol";
import {FactoryPolicy, FieldDescriptor, VaultDataSchema} from "src/flap/IVaultSchemas.sol";
import {IQuoteAdapter} from "src/quote/IQuoteAdapter.sol";
import {CrowdTaxVault} from "src/vault/CrowdTaxVault.sol";

interface ILauncherFactoryRef {
    function vaultFactory() external view returns (address);
}

/// @title CrowdTaxVaultFactory
/// @notice Flap `pl-v1` vault factory deploying deterministic ERC-1967 Beacon proxies of `CrowdTaxVault`
///         strictly for verified Portal-created launchers.
contract CrowdTaxVaultFactory is DirectLaunchVaultFactoryBase {
    address public immutable hub;
    address public immutable guardian;
    address public immutable beacon;

    address public immutable aclAddress;
    address public immutable coprocessorAddress;
    address public immutable kmsVerifierAddress;

    mapping(address quoteToken => address adapter) public quoteAdapters;
    mapping(address token => address vault) public vaultForToken;

    event CrowdTaxVaultCreated(
        address indexed token, address indexed vault, address indexed launcher, address quoteToken
    );
    event FlapVaultImplementationUpgraded(address indexed implementation);
    event QuoteAdapterConfigured(address indexed quoteToken, address indexed adapter);

    error UnauthorizedLauncher(address creator, address declaredLauncher);
    error UnregisteredLauncher(address launcher);
    error LauncherVaultFactoryMismatch();

    /// @notice Deploy the `CrowdTaxVault` implementation, UpgradeableBeacon, and supported quote adapters.
    /// @param hub_ Flap Direct Launch Portal address.
    /// @param guardian_ Flap Guardian address authorized for Beacon upgrades and adapter configuration.
    /// @param fheConfig_ Explicit Zama CoprocessorConfig forwarded to every created vault proxy.
    /// @param initialQuoteAdapters_ Initial verified `IQuoteAdapter` contracts indexed by `portalQuoteToken()`.
    constructor(
        address hub_,
        address guardian_,
        CoprocessorConfig memory fheConfig_,
        address[] memory initialQuoteAdapters_
    ) {
        if (
            hub_ == address(0) || guardian_ == address(0) || fheConfig_.ACLAddress == address(0)
                || fheConfig_.CoprocessorAddress == address(0) || fheConfig_.KMSVerifierAddress == address(0)
        ) {
            revert ZeroAddress();
        }
        hub = hub_;
        guardian = guardian_;
        aclAddress = fheConfig_.ACLAddress;
        coprocessorAddress = fheConfig_.CoprocessorAddress;
        kmsVerifierAddress = fheConfig_.KMSVerifierAddress;

        uint256 len = initialQuoteAdapters_.length;
        for (uint256 i; i < len;) {
            address adapter = initialQuoteAdapters_[i];
            if (adapter == address(0)) revert ZeroAddress();
            address qToken = IQuoteAdapter(adapter).portalQuoteToken();
            quoteAdapters[qToken] = adapter;
            emit QuoteAdapterConfigured(qToken, adapter);
            unchecked {
                ++i;
            }
        }

        CrowdTaxVault impl = new CrowdTaxVault();
        beacon = address(new UpgradeableBeacon(address(this), address(impl)));
    }

    /// @notice Add, update, or disable a quote adapter mapping for future tax vaults. Guardian-only.
    /// @param adapter Verified `IQuoteAdapter` address.
    /// @param enabled True to map `adapter.portalQuoteToken()` to `adapter`; false to disable.
    function setQuoteAdapter(address adapter, bool enabled) external onlyGuardian {
        if (adapter == address(0)) revert ZeroAddress();
        address qToken = IQuoteAdapter(adapter).portalQuoteToken();
        address nextAdapter = enabled ? adapter : address(0);
        quoteAdapters[qToken] = nextAdapter;
        emit QuoteAdapterConfigured(qToken, nextAdapter);
    }

    /// @inheritdoc DirectLaunchVaultFactoryBase
    function _getHub() internal view override returns (address) {
        return hub;
    }

    /// @inheritdoc DirectLaunchVaultFactoryBase
    function _getGuardian() internal view override returns (address) {
        return guardian;
    }

    /// @inheritdoc DirectLaunchVaultFactoryBase
    function isQuoteTokenSupported(address quoteToken) public view override returns (bool) {
        return quoteAdapters[quoteToken] != address(0);
    }

    /// @inheritdoc DirectLaunchVaultFactoryBase
    function newVault(address token, address creator, uint8 launchKind, bytes calldata launchParams)
        external
        override
        onlyHub
        returns (address vault)
    {
        (IPortalTypes.CreateTaxTokenParams memory p, Distribution memory d, bytes memory vaultData) =
            _validateLaunch(token, creator, launchKind, launchParams);
        _requireNoReserveDistribution(d);

        if (vaultData.length != 32) revert InvalidVaultData();
        address launcher = abi.decode(vaultData, (address));
        if (launcher == address(0)) revert ZeroAddress();
        if (creator != launcher) revert UnauthorizedLauncher(creator, launcher);
        if (IPortal(hub).getLauncher(launcher).launcherFactory == address(0)) {
            revert UnregisteredLauncher(launcher);
        }
        if (ILauncherFactoryRef(launcher).vaultFactory() != address(this)) {
            revert LauncherVaultFactoryMismatch();
        }

        vault = LibClone.deployDeterministicERC1967BeaconProxy(beacon, bytes32(uint256(uint160(token))));
        vaultForToken[token] = vault;

        CrowdTaxVault(payable(vault)).initialize(
            hub,
            guardian,
            token,
            launcher,
            p.quoteToken,
            quoteAdapters[p.quoteToken],
            CoprocessorConfig({
                ACLAddress: aclAddress,
                CoprocessorAddress: coprocessorAddress,
                KMSVerifierAddress: kmsVerifierAddress
            })
        );

        emit CrowdTaxVaultCreated(token, vault, launcher, p.quoteToken);
    }

    /// @inheritdoc DirectLaunchVaultFactoryBase
    function vaultDataSchema() public pure override returns (VaultDataSchema memory schema) {
        schema.description = "Links this Flap token's tax revenue to its originating CipherRaise launcher.";
        schema.isArray = false;

        FieldDescriptor[] memory fields = new FieldDescriptor[](1);
        fields[0] = FieldDescriptor({
            name: "launcher",
            fieldType: "address",
            description: "Originating ConfidentialCrowdLauncher proxy address",
            decimals: 0
        });
        schema.fields = fields;
    }

    /// @inheritdoc DirectLaunchVaultFactoryBase
    function tokenCreationPolicies() public pure override returns (FactoryPolicy[] memory policies) {
        return new FactoryPolicy[](0);
    }

    /// @inheritdoc DirectLaunchVaultFactoryBase
    function upgradeVaultImplementation(address newImplementation) external override onlyGuardian {
        UpgradeableBeacon(beacon).upgradeTo(newImplementation);
        emit FlapVaultImplementationUpgraded(newImplementation);
    }

    /// @notice Current Beacon implementation address shared by all vaults deployed from this factory.
    /// @return Active `CrowdTaxVault` implementation address.
    function beaconImplementation() external view returns (address) {
        return UpgradeableBeacon(beacon).implementation();
    }
}
