// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IPortalTypes, IPortal} from "src/flap/IPortal.sol";
import {LauncherBase} from "src/flap/LauncherBase.sol";
import {LauncherFactoryBase} from "src/flap/LauncherFactoryBase.sol";
import {Distribution, DistributionTarget} from "src/flap/Distribution.sol";
import {IStrategy} from "src/flap/IStrategy.sol";
import {LaunchExtensionHelper} from "src/flap/LaunchExtensionHelper.sol";
import {LauncherDescription} from "src/flap/LauncherHelper.sol";
import {LauncherDataSchema, FieldDescriptor} from "src/flap/IVaultSchemas.sol";
import {Initializable} from "@openzeppelin-contracts-upgradeable/proxy/utils/Initializable.sol";
import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {LibClone} from "solady/utils/LibClone.sol";
import {UpgradeableBeacon} from "solady/utils/UpgradeableBeacon.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {ERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";

struct SpikeLaunchConfig {
    string name;
    string symbol;
    string meta;
    bytes32 salt;
    uint256 targetRaise;
    uint256 poolToken;
    uint32 exemptWindow;
    uint32 antiFarmerDuration;
}

contract SpikeLauncher is LauncherBase, Initializable, IStrategy {
    using SafeTransferLib for address;

    uint256 public constant TOTAL_SUPPLY = 1_000_000 ether;

    address public hub;
    address public creator;
    bytes32 public launchSalt;
    uint256 public targetRaise;
    uint256 public poolToken;
    uint32 public exemptWindow;
    uint32 public antiFarmerDuration;
    string public name;
    string public symbol;
    string public meta;

    uint256 public raised;
    address public token;
    address public pool;
    bool public launched;
    bool internal launching;

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address hub_, address creator_, SpikeLaunchConfig calldata c) external payable initializer {
        hub = hub_;
        creator = creator_;
        launchSalt = c.salt;
        targetRaise = c.targetRaise;
        poolToken = c.poolToken;
        exemptWindow = c.exemptWindow;
        antiFarmerDuration = c.antiFarmerDuration;
        name = c.name;
        symbol = c.symbol;
        meta = c.meta;

        uint256 fee = IPortal(hub_).SALT_LOCK_FEE();
        require(msg.value == fee, "bad fee");
        IPortal(hub_).lockSalt{value: fee}(c.salt, uint8(IPortalTypes.LaunchKind.DIRECT_V2_POOL_TAX));
    }

    function _getHub() internal view override returns (address) {
        return hub;
    }

    function _description() internal view override returns (LauncherDescription memory d) {
        d.name = name;
        d.symbol = symbol;
        d.quoteToken = address(0);
        d.targetRaise = targetRaise;
        d.poolTokenRatio = (poolToken * 1e18) / TOTAL_SUPPLY;
        d.titleEn = "Spike Launcher";
        d.summaryEn = "Phase 1 Spike F1/F3 verification launcher.";
    }

    function contributeAndLaunch() external payable {
        raised += msg.value;
        require(raised == targetRaise, "exact raise");

        IPortalTypes.CreateTaxTokenParams memory p = _buildParams();
        uint256 reserved = TOTAL_SUPPLY - poolToken;
        Distribution memory dist = Distribution({
            target: reserved > 0 ? DistributionTarget.EXPLICIT : DistributionTarget.NONE,
            strategy: reserved > 0 ? address(this) : address(0),
            amount: uint128(reserved),
            configData: ""
        });
        IPortalTypes.CreatorBuyParams memory creatorBuy;

        launching = true;
        (token, pool) = IPortal(hub).launchTaxTokenV2{value: targetRaise}(p, dist, creatorBuy);
        launching = false;
        launched = true;
    }

    function initializeDistribution(address token_, uint256 amount, bytes calldata, bytes32) external override onlyHub {
        require(launching, "not launching");
        token_.safeTransferFrom(msg.sender, address(this), amount);
        emit FlapDistributionInitialized(token_, amount);
    }

    function transferTokenOut(address to, uint256 amount) external {
        token.safeTransfer(to, amount);
    }

    function _buildParams() private view returns (IPortalTypes.CreateTaxTokenParams memory p) {
        p.name = name;
        p.symbol = symbol;
        p.meta = meta;
        p.totalSupply = TOTAL_SUPPLY;
        p.salt = launchSalt;
        p.quoteToken = address(0);
        p.dexId = 0;
        p.poolQuote = targetRaise;
        p.poolToken = poolToken;
        p.buyTaxRate = 300;
        p.sellTaxRate = 500;
        p.taxDuration = 30 days;
        p.antiFarmerDuration = antiFarmerDuration;
        p.feeConfigs = _feeConfigs();
        p.antiSniperMode = 0;
        p.exemptWindow = exemptWindow;
        p.exemptAddrs = new address[](0);
        p.creatorBuyQuote = 0;
        (p.extensionID, p.extensionData) = LaunchExtensionHelper.encodeCreator(creator);
        p.commissionReceiver = address(0);
    }

    function _feeConfigs() private pure returns (IPortalTypes.FeeConfig[] memory fees) {
        fees = new IPortalTypes.FeeConfig[](2);
        fees[0] = IPortalTypes.FeeConfig({feeType: IPortalTypes.FeeSlotType.DEFLATION, bps: 2000, configData: ""});
        fees[1] = IPortalTypes.FeeConfig({feeType: IPortalTypes.FeeSlotType.LP_BPS, bps: 8000, configData: ""});
    }
}

contract SpikeLauncherFactory is LauncherFactoryBase {
    address public immutable hub;
    address public immutable guardian;
    address public immutable beacon;

    constructor(address hub_, address guardian_) {
        hub = hub_;
        guardian = guardian_;
        SpikeLauncher impl = new SpikeLauncher();
        beacon = address(new UpgradeableBeacon(address(this), address(impl)));
    }

    function _getHub() internal view override returns (address) {
        return hub;
    }

    function _getGuardian() internal view override returns (address) {
        return guardian;
    }

    function _newLauncher(address creator, bytes calldata data) internal override returns (address launcher) {
        SpikeLaunchConfig memory c = abi.decode(data, (SpikeLaunchConfig));
        launcher = LibClone.deployDeterministicERC1967BeaconProxy(beacon, c.salt);
        SpikeLauncher(payable(launcher)).initialize{value: msg.value}(hub, creator, c);
    }

    function upgradeVaultImplementation(address newImplementation) external override onlyGuardian {
        UpgradeableBeacon(beacon).upgradeTo(newImplementation);
    }

    function launcherDataSchema() external pure override returns (LauncherDataSchema memory schema) {
        schema.description = "Spike launcher";
        schema.fields = new FieldDescriptor[](0);
    }
}

contract SpikeTaxTokenWrapper is ERC7984ERC20Wrapper {
    constructor(IERC20 underlying_) ERC7984("Wrapped Tax Token", "cTAX", "") ERC7984ERC20Wrapper(underlying_) {
        // BSC Testnet (Chain 97) Zama Coprocessor config
        FHE.setCoprocessor(
            CoprocessorConfig({
                ACLAddress: 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36,
                CoprocessorAddress: 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08,
                KMSVerifierAddress: 0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB
            })
        );
    }
}
