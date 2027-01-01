// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {LibClone} from "solady/utils/LibClone.sol";
import {UpgradeableBeacon} from "solady/utils/UpgradeableBeacon.sol";
import {IDirectLaunchVaultFactory} from "src/flap/ILaunchVaultSpec.sol";
import {IQuoteAdapter} from "src/quote/IQuoteAdapter.sol";
import {LauncherFactoryBase} from "src/flap/LauncherFactoryBase.sol";
import {LauncherDataSchema, FieldDescriptor} from "src/flap/IVaultSchemas.sol";
import {RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {PrivateWhitelist} from "src/whitelist/PrivateWhitelist.sol";
import {WhitelistCrowdLauncher} from "src/whitelist/WhitelistCrowdLauncher.sol";

/// @notice The fields of `RaiseConfig` in the same order, then the fingerprint of the list.
struct WhitelistRaiseConfig {
    string name;
    string symbol;
    string meta;
    bytes32 salt;
    uint64 minRaise;
    uint64 hardCap;
    uint64 walletCap;
    uint32 saleDuration;
    address quoteAdapter;
    address vaultFactory;
    address auditor;
    uint16 creatorBps;
    uint32 vestingDuration;
    uint16 minContributors;
    uint256 whitelistRoot; // Merkle root of the members' codes, see `PrivateWhitelist`
}

/// @title WhitelistCrowdLauncherFactory
/// @notice PROTOTYPE, not deployed. Flap `lf-v1` factory for raises that only members of a private list can join. It
///         deploys the `PrivateWhitelist` its raises share and otherwise follows `ConfidentialCrowdLauncherFactory`.
contract WhitelistCrowdLauncherFactory is LauncherFactoryBase {
    address public immutable hub;
    address public immutable guardian;
    address public immutable beacon;
    address public immutable allowedVaultFactory;
    address public immutable shareTokenDeployer;
    PrivateWhitelist public immutable whitelist;

    address public immutable aclAddress;
    address public immutable coprocessorAddress;
    address public immutable kmsVerifierAddress;

    mapping(address adapter => bool allowed) public allowedQuoteAdapters;

    event ConfidentialLauncherCreated(
        address indexed factory, address indexed launcher, address indexed creator, bytes32 launchSalt
    );
    event FlapLauncherImplementationUpgraded(address indexed implementation);
    event QuoteAdapterAllowanceUpdated(address indexed adapter, bool allowed);

    error ZeroAddress();
    error UnsupportedVaultFactory(address vaultFactory);
    error UnsupportedQuoteAdapter(address adapter);

    /// @notice Deploy the launcher implementation, Beacon, and factory allowlist.
    /// @param hub_ Flap Pool Launch Portal address for this chain.
    /// @param guardian_ Flap Guardian address authorized for Beacon upgrades and adapter allowlisting.
    /// @param allowedVaultFactory_ Optional whitelisted `CrowdTaxVaultFactory` (`address(0)` to disable vaults).
    /// @param shareTokenDeployer_ Shared `ShareTokenDeployer` helper used by created launchers on `launch()`.
    /// @param verifier_ Semaphore v4 `SemaphoreVerifier` that checks the membership proofs.
    /// @param fheConfig_ Explicit Zama CoprocessorConfig forwarded to every created launcher proxy.
    /// @param initialQuoteAdapters_ Initial set of verified `IQuoteAdapter` contracts permitted at creation.
    constructor(
        address hub_,
        address guardian_,
        address allowedVaultFactory_,
        address shareTokenDeployer_,
        address verifier_,
        CoprocessorConfig memory fheConfig_,
        address[] memory initialQuoteAdapters_
    ) {
        if (
            hub_ == address(0) || guardian_ == address(0) || shareTokenDeployer_ == address(0)
                || fheConfig_.ACLAddress == address(0) || fheConfig_.CoprocessorAddress == address(0)
                || fheConfig_.KMSVerifierAddress == address(0)
        ) {
            revert ZeroAddress();
        }
        hub = hub_;
        guardian = guardian_;
        allowedVaultFactory = allowedVaultFactory_;
        shareTokenDeployer = shareTokenDeployer_;
        aclAddress = fheConfig_.ACLAddress;
        coprocessorAddress = fheConfig_.CoprocessorAddress;
        kmsVerifierAddress = fheConfig_.KMSVerifierAddress;

        uint256 len = initialQuoteAdapters_.length;
        for (uint256 i; i < len;) {
            address adapter = initialQuoteAdapters_[i];
            if (adapter == address(0)) revert ZeroAddress();
            allowedQuoteAdapters[adapter] = true;
            emit QuoteAdapterAllowanceUpdated(adapter, true);
            unchecked {
                ++i;
            }
        }

        whitelist = new PrivateWhitelist(verifier_);
        WhitelistCrowdLauncher impl = new WhitelistCrowdLauncher(whitelist);
        beacon = address(new UpgradeableBeacon(address(this), address(impl)));
    }

    /// @notice Allow or disallow a verified `IQuoteAdapter` for newly created launchers. Guardian-only.
    /// @param adapter Quote adapter address to update.
    /// @param allowed Whether newly created launchers may reference `adapter`.
    function setQuoteAdapterAllowed(address adapter, bool allowed) external onlyGuardian {
        if (adapter == address(0)) revert ZeroAddress();
        allowedQuoteAdapters[adapter] = allowed;
        emit QuoteAdapterAllowanceUpdated(adapter, allowed);
    }

    /// @inheritdoc LauncherFactoryBase
    function _getHub() internal view override returns (address) {
        return hub;
    }

    /// @inheritdoc LauncherFactoryBase
    function _getGuardian() internal view override returns (address) {
        return guardian;
    }

    /// @inheritdoc LauncherFactoryBase
    function _newLauncher(address creator, bytes calldata data) internal override returns (address launcher) {
        WhitelistRaiseConfig memory c = abi.decode(data, (WhitelistRaiseConfig));
        if (c.vaultFactory != address(0) && c.vaultFactory != allowedVaultFactory) {
            revert UnsupportedVaultFactory(c.vaultFactory);
        }
        if (!allowedQuoteAdapters[c.quoteAdapter]) {
            revert UnsupportedQuoteAdapter(c.quoteAdapter);
        }
        // The vault factory keeps its own list. A quote it refuses would fail every launch after the money is in.
        if (
            c.vaultFactory != address(0)
                && !IDirectLaunchVaultFactory(c.vaultFactory)
                    .isQuoteTokenSupported(IQuoteAdapter(c.quoteAdapter).portalQuoteToken())
        ) revert UnsupportedQuoteAdapter(c.quoteAdapter);

        bytes32 proxySalt = keccak256(abi.encode(creator, c.salt));
        launcher = LibClone.deployDeterministicERC1967BeaconProxy(beacon, proxySalt);
        whitelist.openList(launcher, c.whitelistRoot);
        WhitelistCrowdLauncher(payable(launcher)).initialize{value: msg.value}(
            hub,
            guardian,
            creator,
            shareTokenDeployer,
            CoprocessorConfig({
                ACLAddress: aclAddress, CoprocessorAddress: coprocessorAddress, KMSVerifierAddress: kmsVerifierAddress
            }),
            _raiseConfig(c)
        );
        emit ConfidentialLauncherCreated(address(this), launcher, creator, c.salt);
    }

    function _raiseConfig(WhitelistRaiseConfig memory c) private pure returns (RaiseConfig memory) {
        return RaiseConfig({
            name: c.name,
            symbol: c.symbol,
            meta: c.meta,
            salt: c.salt,
            minRaise: c.minRaise,
            hardCap: c.hardCap,
            walletCap: c.walletCap,
            saleDuration: c.saleDuration,
            quoteAdapter: c.quoteAdapter,
            vaultFactory: c.vaultFactory,
            auditor: c.auditor,
            creatorBps: c.creatorBps,
            vestingDuration: c.vestingDuration,
            minContributors: c.minContributors
        });
    }

    /// @inheritdoc LauncherFactoryBase
    function upgradeVaultImplementation(address newImplementation) external override onlyGuardian {
        UpgradeableBeacon(beacon).upgradeTo(newImplementation);
        emit FlapLauncherImplementationUpgraded(newImplementation);
    }

    /// @notice Current Beacon implementation address shared by all launchers deployed from this factory.
    /// @return Active `WhitelistCrowdLauncher` implementation address.
    function beaconImplementation() external view returns (address) {
        return UpgradeableBeacon(beacon).implementation();
    }

    /// @inheritdoc LauncherFactoryBase
    function launcherDataSchema() external pure override returns (LauncherDataSchema memory schema) {
        schema.description =
            "Confidential crowd raise for a private list: members prove in zero knowledge that they are on it. Contribution amounts are encrypted via Zama FHE and wallet addresses are public; the total is revealed only if the raise meets its minimum, to launch on Flap. A creator tranche, if set, is public and vests linearly.";
        schema.isArray = false;

        FieldDescriptor[] memory fields = new FieldDescriptor[](15);
        fields[0] = FieldDescriptor({name: "name", fieldType: "string", description: "Token name", decimals: 0});
        fields[1] = FieldDescriptor({name: "symbol", fieldType: "string", description: "Token symbol", decimals: 0});
        fields[2] = FieldDescriptor({name: "meta", fieldType: "string", description: "Metadata URI", decimals: 0});
        fields[3] = FieldDescriptor({
            name: "salt", fieldType: "bytes32", description: "Mined CREATE2 salt ending in 0x7777", decimals: 0
        });
        fields[4] = FieldDescriptor({
            name: "minRaise", fieldType: "uint64", description: "Minimum raise in cQUOTE (6 decimals)", decimals: 6
        });
        fields[5] = FieldDescriptor({
            name: "hardCap",
            fieldType: "uint64",
            description: "Most cQUOTE that enters the pool (6 decimals); anything above is returned pro rata",
            decimals: 6
        });
        fields[6] = FieldDescriptor({
            name: "walletCap", fieldType: "uint64", description: "Per-wallet limit in cQUOTE (6 decimals)", decimals: 6
        });
        fields[7] = FieldDescriptor({
            name: "saleDuration", fieldType: "uint32", description: "Raise duration in seconds", decimals: 0
        });
        fields[8] = FieldDescriptor({
            name: "quoteAdapter", fieldType: "address", description: "Whitelisted IQuoteAdapter address", decimals: 0
        });
        fields[9] = FieldDescriptor({
            name: "vaultFactory", fieldType: "address", description: "Optional CrowdTaxVaultFactory", decimals: 0
        });
        fields[10] = FieldDescriptor({
            name: "auditor",
            fieldType: "address",
            description: "Optional read-only auditor address, final once created (zero to disable)",
            decimals: 0
        });
        fields[11] = FieldDescriptor({
            name: "creatorBps",
            fieldType: "uint16",
            description: "Public creator tranche of the distributed supply in basis points (0 to 2000)",
            decimals: 0
        });
        fields[12] = FieldDescriptor({
            name: "vestingDuration",
            fieldType: "uint32",
            description: "Seconds the creator tranche vests linearly (30 days to 4 years); 0 when creatorBps is 0",
            decimals: 0
        });
        fields[13] = FieldDescriptor({
            name: "minContributors",
            fieldType: "uint16",
            description: "Minimum contributing wallets for the raise to succeed (0 for no minimum)",
            decimals: 0
        });
        fields[14] = FieldDescriptor({
            name: "whitelistRoot",
            fieldType: "uint256",
            description: "Merkle root of the members' Semaphore codes; the list itself is not published",
            decimals: 0
        });
        schema.fields = fields;
    }
}
