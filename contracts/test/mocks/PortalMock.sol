// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {Distribution, DistributionTarget} from "src/flap/Distribution.sol";
import {ILauncherFactory, LauncherRecord} from "src/flap/ILauncher.sol";
import {IDirectLaunchVaultFactory} from "src/flap/ILaunchVaultSpec.sol";
import {IPortalTypes} from "src/flap/IPortal.sol";
import {IStrategy} from "src/flap/IStrategy.sol";
import {MockERC20} from "./MockERC20.sol";

/// @title PortalMock
/// @notice Offline Flap Direct Launch Portal mock supporting `lockSalt`, `newLauncher`, `getLauncher`,
///         `launchTaxTokenV2`, `FeeSlotType.VAULT` creation, and `EXPLICIT` strategy distribution.
contract PortalMock {
    uint256 public constant SALT_LOCK_FEE = 0.005 ether;

    mapping(bytes32 salt => address locker) public saltLocker;
    mapping(address launcher => LauncherRecord) internal _records;
    mapping(address launcher => bool) public launched;
    mapping(address token => address pool) public poolOf;
    mapping(address token => address vault) public launchVaultOf;
    bool public forceLaunchRevert;

    error BadSaltLockFee();
    error SaltAlreadyLocked();
    error ZeroSalt();
    error NotSaltLocker();
    error AlreadyLaunched();
    error BadQuotePayment();
    error ForcedLaunchFailure();

    function setForceLaunchRevert(bool value) external {
        forceLaunchRevert = value;
    }

    function lockSalt(bytes32 salt, uint8) external payable {
        if (salt == bytes32(0)) revert ZeroSalt();
        if (msg.value != SALT_LOCK_FEE) revert BadSaltLockFee();
        if (saltLocker[salt] != address(0)) revert SaltAlreadyLocked();
        saltLocker[salt] = msg.sender;
    }

    function newLauncher(address launcherFactory, bytes calldata data) external payable returns (address launcher) {
        launcher = ILauncherFactory(launcherFactory).newLauncher{value: msg.value}(msg.sender, data);
        _records[launcher] = LauncherRecord({launcherFactory: launcherFactory});
    }

    function getLauncher(address launcher) external view returns (LauncherRecord memory) {
        return _records[launcher];
    }

    function predictTokenAddress(string memory name, string memory symbol, bytes32 salt)
        public
        view
        returns (address)
    {
        bytes32 initHash = keccak256(abi.encodePacked(type(MockERC20).creationCode, abi.encode(name, symbol)));
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), address(this), salt, initHash)))));
    }

    function launchTaxTokenV2(
        IPortalTypes.CreateTaxTokenParams calldata p,
        Distribution calldata distribution,
        IPortalTypes.CreatorBuyParams calldata
    ) external payable returns (address token, address pool) {
        if (forceLaunchRevert) revert ForcedLaunchFailure();
        if (saltLocker[p.salt] != msg.sender) revert NotSaltLocker();
        if (launched[msg.sender]) revert AlreadyLaunched();
        launched[msg.sender] = true;

        pool = address(uint160(uint256(keccak256(abi.encodePacked("MOCK_POOL", p.salt)))));

        if (p.quoteToken == address(0)) {
            if (msg.value != p.poolQuote + p.creatorBuyQuote) revert BadQuotePayment();
            SafeTransferLib.safeTransferETH(pool, p.poolQuote);
        } else {
            if (msg.value != 0) revert BadQuotePayment();
            SafeTransferLib.safeTransferFrom(p.quoteToken, msg.sender, pool, p.poolQuote);
        }

        token = predictTokenAddress(p.name, p.symbol, p.salt);
        bytes memory launchParams = abi.encode(p, distribution);

        for (uint256 i; i < p.feeConfigs.length; ++i) {
            if (p.feeConfigs[i].feeType == IPortalTypes.FeeSlotType.VAULT) {
                IPortalTypes.FeeConfigVault memory v =
                    abi.decode(p.feeConfigs[i].configData, (IPortalTypes.FeeConfigVault));
                address vault = IDirectLaunchVaultFactory(v.vaultFactory).newVault(token, msg.sender, 0, launchParams);
                launchVaultOf[token] = vault;
            }
        }

        MockERC20 deployed = new MockERC20{salt: p.salt}(p.name, p.symbol);
        require(address(deployed) == token, "CREATE2 mismatch");
        poolOf[token] = pool;

        deployed.mint(pool, p.poolToken);
        uint256 remainder = p.totalSupply - p.poolToken;
        if (distribution.target == DistributionTarget.EXPLICIT && remainder > 0) {
            require(distribution.amount == remainder, "bad dist amount");
            deployed.mint(address(this), distribution.amount);
            SafeTransferLib.safeApproveWithRetry(token, distribution.strategy, distribution.amount);
            IStrategy(distribution.strategy).initializeDistribution(
                token, distribution.amount, distribution.configData, p.salt
            );
        }
    }
}
