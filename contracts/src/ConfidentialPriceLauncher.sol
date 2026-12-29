// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint32, euint64, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {IERC7984Receiver} from "@openzeppelin/confidential-contracts/interfaces/IERC7984Receiver.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ReentrancyGuard} from "solady/utils/ReentrancyGuard.sol";
import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {SignatureCheckerLib} from "solady/utils/SignatureCheckerLib.sol";
import {IWBNB, IConfidentialWrapper, ICrowdTaxVaultFactoryLookup, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {IPortalTypes, IPortal} from "src/flap/IPortal.sol";
import {IStrategy} from "src/flap/IStrategy.sol";
import {LauncherBase} from "src/flap/LauncherBase.sol";
import {LauncherDescription} from "src/flap/LauncherHelper.sol";
import {PortalLaunch} from "src/PortalLaunch.sol";
import {PriceLevels} from "src/PriceLevels.sol";
import {IQuoteAdapter} from "src/quote/IQuoteAdapter.sol";
import {ShareMath} from "src/ShareMath.sol";
import {IShareTokenDeployer} from "src/ShareTokenDeployer.sol";

// Display copy for Flap LauncherBase.description() (no double quotes inside strings).
string constant PRICE_TITLE_ZH = unicode"机密限价众筹发射";
string constant PRICE_TITLE_EN = "Confidential Raise With Hidden Price Limits";
string constant PRICE_SUMMARY_ZH =
    unicode"贡献金额和每个钱包的最高价格通过 Zama FHE 在链上加密，钱包地址是公开的。所有成交者支付同一价格。只公布成交价格档位及该档位的总需求；未成交者全额退款。";
string constant PRICE_SUMMARY_EN =
    "Contribution amounts and each wallet's maximum price are encrypted on-chain via Zama FHE; wallet addresses are public. Everyone who gets tokens pays one price. Only the clearing price level and the demand at it are opened; wallets below it get all their money back.";

/// @title ConfidentialPriceLauncher
/// @notice PROTOTYPE, exercised by tests only and never deployed. A confidential raise in which every wallet also sets
///         an encrypted maximum price. The price moves with the money that enters the pool, so the eight price levels are
///         eight public pool sizes from `minRaise` (level 0) to `hardCap` (level 7); see `poolUnitsAt`.
///
///         A wallet first stores its maximum level with `setMaxPrice`, then contributes once. After the deadline the
///         highest level whose own demand fills its pool, from at least `minContributors` counted wallets, sets one
///         price for everybody. Two numbers are opened: that level and the demand at it. If no level fills, both are zero.
///
///         A wallet whose maximum is below the clearing level gets no tokens and all of its money back. Everybody else
///         gets tokens pro rata and the same fraction of their money back when the demand was larger than the pool.
/// @dev Uses the `RaiseConfig` of `ConfidentialCrowdLauncher` and shares no code path with raises already deployed.
contract ConfidentialPriceLauncher is LauncherBase, Initializable, ReentrancyGuard, IERC7984Receiver, IStrategy {
    enum RaiseState {
        Open,
        Closing,
        Refunding,
        Unwrapping,
        Launched
    }

    uint256 public constant TOTAL_SUPPLY = 1_000_000_000 ether;
    uint256 public constant POOL_TOKEN = TOTAL_SUPPLY / 2;
    uint256 internal constant DISTRIBUTED_TOKEN = TOTAL_SUPPLY - POOL_TOKEN;

    /// @notice Number of price levels. Level `LEVELS - 1` accepts any price the raise can end at.
    uint8 public constant LEVELS = PriceLevels.COUNT;

    uint32 public constant MIN_SALE_DURATION = 60;
    uint32 public constant MAX_SALE_DURATION = 30 days;
    uint256 public constant MAX_NAME_LENGTH = 64;
    uint256 public constant MAX_SYMBOL_LENGTH = 32;
    uint64 public constant CLOSE_TIMEOUT = 7 days;
    uint64 public constant ABORT_LAUNCH_DELAY = 24 hours;
    uint16 public constant MAX_CREATOR_BPS = 2_000;
    uint32 public constant MIN_VESTING_DURATION = 30 days;
    uint32 public constant MAX_VESTING_DURATION = 4 * 365 days;
    uint256 private constant BPS_DENOMINATOR = 10_000;
    uint8 private constant FLAG_CONTRIBUTED = 1 << 0;
    uint8 private constant FLAG_REFUNDED = 1 << 1;
    uint8 private constant FLAG_CLAIMED = 1 << 2;

    bytes32 private constant EIP712_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 public constant CLAIM_TO_TYPEHASH =
        keccak256("ClaimTo(address contributor,address recipient,address relayer,uint256 nonce,uint256 deadline)");

    address public hub;
    address public guardian;
    address public creator;
    address public quoteAdapter;

    // Hot callback slot: cQuote (20B) + state (1B) + saleDeadline (8B) = 29B
    address public cQuote;
    RaiseState public state;
    uint64 public saleDeadline;

    // auditor (20B) + contributorCount (8B). `contributorCount` counts wallets that sent something, refused or not.
    address public auditor;
    uint64 public contributorCount;

    uint64 public minRaise;
    uint64 public hardCap;
    uint64 public walletCap;
    uint64 public closedAt;

    uint64 public finalizedAt;
    /// @notice Demand at the clearing level: the money of every wallet whose maximum reaches it. Zero until revealed.
    uint64 public revealedTotal;
    uint64 public minCountedUnit;
    uint16 public minContributors;
    /// @notice The level that set the price. Meaningful only when `revealedTotal` is not zero.
    uint8 public clearingLevel;

    address public vaultFactory;
    bytes32 public launchSalt;

    string public name;
    string public symbol;
    string public meta;

    euint64 private eZero;
    /// @dev Encrypted demand and crowd per level. Never opened, except the clearing demand through `openedDemand`.
    PriceLevels.Book private _book;
    /// @notice The two values `close()` lets Zama open: the clearing level and the demand at it, or two zeros.
    euint8 public openedLevel;
    euint64 public openedDemand;

    mapping(address contributor => euint64 amount) public contributions;
    /// @notice Encrypted maximum level of a wallet. Readable by that wallet only, not by the auditor or the creator.
    mapping(address contributor => euint8 level) public maxLevel;
    mapping(address contributor => uint8 flags) private _flags;
    mapping(address contributor => uint256 nonce) public claimNonces;

    address public shareTokenDeployer;
    address public launchedToken;
    address public launchedPool;
    address public shareToken;
    address public taxVault;
    bytes32 public unwrapRequestId;
    uint64 public reservedUnits;
    uint256 public reservedTokens;
    bool private _launching;
    CoprocessorConfig private _fheConfig;

    // Creator tranche: wallet (20B) + creatorBps (2B) + vestingDuration (4B) = 26B
    address public vestingWallet;
    uint16 public creatorBps;
    uint32 public vestingDuration;

    event MaxPriceSet(address indexed contributor);
    event Contributed(address indexed contributor);
    event RaiseClosed(bytes32 indexed levelHandle, bytes32 indexed demandHandle);
    event UnwrapInitiated(bytes32 indexed unwrapRequestId, uint64 poolUnits);
    event RaiseFinalized(uint8 level, uint64 demandUnits, RaiseState indexed nextState);
    event CloseAborted(address indexed caller);
    event TokenLaunched(
        address indexed token, address indexed pool, address indexed shareToken, address taxVault, uint256 poolQuoteWei
    );
    event LaunchAborted(address indexed caller, uint256 quoteWeiRewrapped);
    event Claimed(address indexed contributor, address indexed recipient);
    event Refunded(address indexed contributor);
    event AuditorSet(address indexed auditor);
    event CreatorTrancheVested(address indexed wallet, uint256 amount, uint64 start, uint32 duration);

    error ZeroAddress();
    error ZeroSalt();
    error InvalidCaps();
    error InvalidDuration(uint32 duration);
    error InvalidMetadata();
    error InvalidFee(uint256 sent, uint256 expected);
    error OnlyQuoteToken();
    error OnlyTaxVault();
    error SaleClosed();
    error SaleStillOpen();
    error InvalidState();
    error CloseNotTimedOut();
    error AbortDelayNotElapsed();
    error QuoteNotUnwrapped();
    error NotLaunching();
    error DistributionNotReceived();
    error VaultNotCreated();
    error AlreadyClaimed();
    error SignatureExpired();
    error InvalidSignature();
    error RefundUnavailable();
    error AlreadyRefunded();
    error NothingToRefund();
    error UnauthorizedNativeSender();
    error UnauthorizedRelayer();
    error InvalidVesting();
    error MaxPriceNotSet();
    error AlreadyContributed();
    error NothingToClaim();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /// @notice Restrict accidental native transfers; only allow unwrapped WBNB from the configured underlying token.
    receive() external payable {
        if (msg.sender != IQuoteAdapter(quoteAdapter).underlyingToken()) revert UnauthorizedNativeSender();
    }

    function _nonZero(address a) private pure {
        if (a == address(0)) revert ZeroAddress();
    }

    /// @notice Initialize the Beacon proxy launcher, configure Zama FHE for the proxy, and lock the Flap salt.
    /// @param hub_ Flap Pool Launch Portal address for this chain.
    /// @param guardian_ Flap Guardian address authorized for Beacon upgrades.
    /// @param creator_ Creator wallet that initiated `Portal.newLauncher`.
    /// @param shareTokenDeployer_ Helper contract deploying `cTOKEN` ERC-7984 wrappers on launch.
    /// @param fheConfig_ Explicit Zama CoprocessorConfig (`ACL`, `Coprocessor`, `KMSVerifier`).
    /// @param c Raise configuration payload decoded by `ConfidentialCrowdLauncherFactory`.
    function initialize(
        address hub_,
        address guardian_,
        address creator_,
        address shareTokenDeployer_,
        CoprocessorConfig calldata fheConfig_,
        RaiseConfig calldata c
    ) external payable initializer {
        _nonZero(hub_);
        _nonZero(guardian_);
        _nonZero(creator_);
        _nonZero(shareTokenDeployer_);
        _nonZero(c.quoteAdapter);
        _nonZero(fheConfig_.ACLAddress);
        _nonZero(fheConfig_.CoprocessorAddress);
        _nonZero(fheConfig_.KMSVerifierAddress);
        if (c.salt == bytes32(0)) revert ZeroSalt();
        // Eight different pool sizes need at least one unit between neighbours.
        if (
            c.minRaise == 0 || c.hardCap < c.minRaise || c.hardCap - c.minRaise < LEVELS - 1 || c.walletCap == 0
                || c.walletCap > c.hardCap
        ) {
            revert InvalidCaps();
        }
        if (c.saleDuration < MIN_SALE_DURATION || c.saleDuration > MAX_SALE_DURATION) {
            revert InvalidDuration(c.saleDuration);
        }
        if (c.creatorBps == 0) {
            if (c.vestingDuration != 0) revert InvalidVesting();
        } else if (
            c.creatorBps > MAX_CREATOR_BPS || c.vestingDuration < MIN_VESTING_DURATION
                || c.vestingDuration > MAX_VESTING_DURATION
        ) {
            revert InvalidVesting();
        }
        uint256 nameLen = bytes(c.name).length;
        uint256 symLen = bytes(c.symbol).length;
        if (nameLen == 0 || nameLen > MAX_NAME_LENGTH || symLen == 0 || symLen > MAX_SYMBOL_LENGTH) {
            revert InvalidMetadata();
        }

        uint256 fee = IPortal(hub_).SALT_LOCK_FEE();
        if (msg.value != fee) revert InvalidFee(msg.value, fee);

        FHE.setCoprocessor(fheConfig_);
        _fheConfig = fheConfig_;

        address resolvedQuote = IQuoteAdapter(c.quoteAdapter).confidentialQuoteToken();
        _nonZero(resolvedQuote);

        hub = hub_;
        guardian = guardian_;
        creator = creator_;
        shareTokenDeployer = shareTokenDeployer_;
        quoteAdapter = c.quoteAdapter;
        cQuote = resolvedQuote;
        state = RaiseState.Open;
        saleDeadline = uint64(block.timestamp + c.saleDuration);

        if (c.auditor != address(0)) {
            auditor = c.auditor;
            emit AuditorSet(c.auditor);
        }

        creatorBps = c.creatorBps;
        vestingDuration = c.vestingDuration;

        vaultFactory = c.vaultFactory;
        launchSalt = c.salt;
        minRaise = c.minRaise;
        hardCap = c.hardCap;
        walletCap = c.walletCap;
        minContributors = c.minContributors;
        if (c.minContributors != 0) {
            // Never above the wallet cap: otherwise no wallet could count and the raise could only fail.
            minCountedUnit = ShareMath.countedUnit(c.minRaise, c.walletCap, c.minContributors);
        }

        name = c.name;
        symbol = c.symbol;
        meta = c.meta;

        eZero = PriceLevels.open(_book);
        IPortal(hub_).lockSalt{value: fee}(c.salt, uint8(IPortalTypes.LaunchKind.DIRECT_V2_POOL_TAX));
    }

    /// @notice Money that enters the pool when level `k` sets the price: `LEVELS` even steps from `minRaise` to `hardCap`.
    ///         The price of one token at that level is this amount divided by `POOL_TOKEN`.
    function poolUnitsAt(uint8 k) public view returns (uint64) {
        return PriceLevels.poolUnitsAt(minRaise, hardCap, k);
    }

    /// @notice Handles of the sealed demand and crowd at level `k`. Handles are public on chain anyway; their values stay
    ///         sealed.
    function levelHandles(uint8 k) external view returns (bytes32 demand, bytes32 crowd) {
        return (euint64.unwrap(_book.demand[k]), euint32.unwrap(_book.crowd[k]));
    }

    /// @notice Store the caller's encrypted maximum price level. Call it before contributing; until then it can be
    ///         replaced. A value above the last level means any price.
    /// @dev The caller sends this directly, not through the token, because Zama binds an encrypted input to its sender.
    ///      A copied input or a handle of somebody else is refused. Accepting one would let a copier read the owner's
    ///      maximum from whether the copy won.
    function setMaxPrice(externalEuint8 level, bytes calldata inputProof) external {
        _requireOpen();
        if (hasContributed(msg.sender)) revert AlreadyContributed();
        euint8 stored = FHE.fromExternal(level, inputProof);
        maxLevel[msg.sender] = stored;
        FHE.allowThis(stored);
        FHE.allow(stored, msg.sender);
        emit MaxPriceSet(msg.sender);
    }

    /// @inheritdoc IERC7984Receiver
    /// @notice Takes a wallet's one contribution. An amount above `walletCap` returns an encrypted `false`, so `cQuote`
    ///         sends it back without a revert; it still uses up the wallet's one contribution.
    /// @dev Security invariant: NEVER transfer, unwrap, or burn `cQuote` inside this hook, because OZ
    ///      `ERC7984._transferAndCall` relies on the launcher holding `amount` to execute refunds on `ok == false`.
    function onConfidentialTransferReceived(address, address from, euint64 amount, bytes calldata)
        external
        override
        nonReentrant
        returns (ebool ok)
    {
        if (msg.sender != cQuote) revert OnlyQuoteToken();
        _requireOpen();
        _nonZero(from);
        if (hasContributed(from)) revert AlreadyContributed();
        euint8 level = maxLevel[from];
        if (!FHE.isInitialized(level)) revert MaxPriceNotSet();
        _flags[from] = FLAG_CONTRIBUTED;
        unchecked {
            ++contributorCount;
        }

        ok = FHE.le(amount, walletCap);
        euint64 credited = FHE.select(ok, amount, eZero);
        contributions[from] = credited;
        _grantContribAcl(credited, from);
        PriceLevels.add(_book, level, credited, eZero, minCountedUnit);

        FHE.allowTransient(ok, msg.sender);
        emit Contributed(from);
    }

    function _grantContribAcl(euint64 handle, address user) private {
        FHE.allowThis(handle);
        FHE.allow(handle, user);
        address _auditor = auditor;
        if (_auditor != address(0)) FHE.allow(handle, _auditor);
    }

    function _requireState(RaiseState expected) private view {
        if (state != expected) revert InvalidState();
    }

    function _requireOpen() private view {
        if (state != RaiseState.Open || block.timestamp >= saleDeadline) revert SaleClosed();
    }

    /// @notice Permissionless close after `saleDeadline`. Finds the highest level that fills its pool with enough wallets,
    ///         under encryption, and lets Zama open that level and its demand, or two zeros when there is none.
    function close() external {
        _requireState(RaiseState.Open);
        if (block.timestamp < saleDeadline) revert SaleStillOpen();
        closedAt = uint64(block.timestamp);
        state = RaiseState.Closing;

        (euint8 level, euint64 units) = PriceLevels.pick(_book, eZero, minRaise, hardCap, minContributors);
        openedLevel = level;
        openedDemand = units;
        emit RaiseClosed(euint8.unwrap(level), euint64.unwrap(units));
    }

    /// @notice Permissionless finalization against Zama's signature over the two opened values.
    /// @dev Zero demand means no level filled and opens refunds. Otherwise unwraps the clearing level's pool amount; what
    ///      the losing wallets sent and the excess of the winners stay here as cQuote.
    /// @param level Decrypted clearing level.
    /// @param demandUnits Decrypted demand at that level (6 decimals).
    /// @param decryptionProof KMS signatures over both values, in this order.
    function finalize(uint8 level, uint64 demandUnits, bytes calldata decryptionProof) external nonReentrant {
        _requireState(RaiseState.Closing);
        bytes32[] memory handles = new bytes32[](2);
        handles[0] = euint8.unwrap(openedLevel);
        handles[1] = euint64.unwrap(openedDemand);
        FHE.checkSignatures(handles, abi.encode(level, demandUnits), decryptionProof);

        finalizedAt = uint64(block.timestamp);
        if (demandUnits == 0) {
            state = RaiseState.Refunding;
        } else {
            state = RaiseState.Unwrapping;
            clearingLevel = level;
            revealedTotal = demandUnits;
            address _cQuote = cQuote;
            uint64 units = poolUnits();
            euint64 amount = FHE.asEuint64(units);
            FHE.allowTransient(amount, _cQuote);
            unwrapRequestId = IConfidentialWrapper(_cQuote).unwrap(address(this), address(this), amount);
            emit UnwrapInitiated(unwrapRequestId, units);
        }
        emit RaiseFinalized(level, demandUnits, state);
    }

    /// @notice Launch the token through Flap `Portal.launchTaxTokenV2` once the unwrapped quote has arrived,
    ///         then wrap all reserved distribution tokens into an ERC-7984 confidential `shareToken`.
    function launch() external nonReentrant {
        _requireState(RaiseState.Unwrapping);

        IQuoteAdapter adapter = IQuoteAdapter(quoteAdapter);
        uint256 quoteWei = _poolQuoteWei(adapter);
        address underlying = adapter.underlyingToken();
        if (IERC20(underlying).balanceOf(address(this)) < quoteWei) revert QuoteNotUnwrapped();

        uint256 launchValue;
        if (adapter.isNative()) {
            IWBNB(underlying).withdraw(quoteWei);
            launchValue = quoteWei;
        } else {
            SafeTransferLib.safeApproveWithRetry(underlying, hub, quoteWei);
        }

        (address token_, address pool_) = _launchOnPortal(adapter.portalQuoteToken(), quoteWei, launchValue);
        if (!adapter.isNative()) {
            SafeTransferLib.safeApprove(underlying, hub, 0);
        }
        if (reservedTokens != DISTRIBUTED_TOKEN) revert DistributionNotReceived();

        address wrappedShare = _deployAndWrapShareToken(token_);
        address resolvedVault =
            vaultFactory != address(0) ? ICrowdTaxVaultFactoryLookup(vaultFactory).vaultForToken(token_) : address(0);
        if (vaultFactory != address(0) && resolvedVault == address(0)) revert VaultNotCreated();

        launchedToken = token_;
        launchedPool = pool_;
        shareToken = wrappedShare;
        taxVault = resolvedVault;
        state = RaiseState.Launched;

        emit TokenLaunched(token_, pool_, wrappedShare, resolvedVault, quoteWei);
    }

    function _launchOnPortal(address portalQuote, uint256 quoteWei, uint256 launchValue)
        private
        returns (address token_, address pool_)
    {
        PortalLaunch.Order memory order = PortalLaunch.Order({
            hub: hub,
            salt: launchSalt,
            quoteToken: portalQuote,
            quoteWei: quoteWei,
            value: launchValue,
            totalSupply: TOTAL_SUPPLY,
            poolToken: POOL_TOKEN,
            creator: creator,
            vaultFactory: vaultFactory
        });
        _launching = true;
        (token_, pool_) = PortalLaunch.launch(order, name, symbol, meta);
        _launching = false;
    }

    function _deployAndWrapShareToken(address token_) private returns (address wrappedShare) {
        CoprocessorConfig memory cfg = _fheConfig;
        wrappedShare = IShareTokenDeployer(shareTokenDeployer)
            .deployShareToken(string.concat("Confidential ", name), string.concat("c", symbol), IERC20(token_), cfg);
        uint256 reserve = reservedTokens;
        uint256 tranche = creatorTranche();
        if (tranche != 0) {
            uint32 duration = vestingDuration;
            address wallet =
                IShareTokenDeployer(shareTokenDeployer).deployVestingWallet(creator, uint64(block.timestamp), duration);
            vestingWallet = wallet;
            SafeTransferLib.safeTransfer(token_, wallet, tranche);
            emit CreatorTrancheVested(wallet, tranche, uint64(block.timestamp), duration);
            reserve -= tranche;
        }
        SafeTransferLib.safeApproveWithRetry(token_, wrappedShare, reserve);
        IConfidentialWrapper(wrappedShare).wrap(address(this), reserve);
        reservedUnits = ShareMath.tokenToUnits(reserve, IConfidentialWrapper(wrappedShare).rate());
    }

    /// @notice Tokens set aside for the creator at launch: `creatorBps` of the distributed supply. It is
    ///         public from creation, so contributors can read it before they send anything.
    function creatorTranche() public view returns (uint256) {
        return (DISTRIBUTED_TOKEN * creatorBps) / BPS_DENOMINATOR;
    }

    /// @notice Whether `contributor` has used their one contribution, including one above the wallet limit.
    function hasContributed(address contributor) public view returns (bool) {
        return _flags[contributor] & FLAG_CONTRIBUTED != 0;
    }

    /// @notice Whether `contributor` has already taken their refund.
    function refunded(address contributor) public view returns (bool) {
        return _flags[contributor] & FLAG_REFUNDED != 0;
    }

    /// @notice Whether `contributor` has already claimed.
    function claimed(address contributor) public view returns (bool) {
        return _flags[contributor] & FLAG_CLAIMED != 0;
    }

    /// @inheritdoc IStrategy
    /// @notice Flap Portal callback transferring the `EXPLICIT` reserved token supply to this launcher.
    function initializeDistribution(address token_, uint256 amount, bytes calldata, bytes32) external override onlyHub {
        if (!_launching) revert NotLaunching();
        SafeTransferLib.safeTransferFrom(token_, msg.sender, address(this), amount);
        reservedTokens = amount;
        emit FlapDistributionInitialized(token_, amount);
    }

    /// @notice Safety escape hatch after `ABORT_LAUNCH_DELAY` (24 hours). Re-wraps unwrapped quote
    ///         if available; otherwise cancels the stalled unwrap on a cancellable wrapper.
    function abortLaunch() external nonReentrant {
        _requireState(RaiseState.Unwrapping);
        if (block.timestamp < finalizedAt + ABORT_LAUNCH_DELAY) revert AbortDelayNotElapsed();

        IQuoteAdapter adapter = IQuoteAdapter(quoteAdapter);
        uint256 quoteWei = _poolQuoteWei(adapter);
        address underlying = adapter.underlyingToken();
        address _cQuote = cQuote;
        state = RaiseState.Refunding;

        if (IERC20(underlying).balanceOf(address(this)) >= quoteWei) {
            SafeTransferLib.safeApproveWithRetry(underlying, _cQuote, quoteWei);
            IConfidentialWrapper(_cQuote).wrap(address(this), quoteWei);
            emit LaunchAborted(msg.sender, quoteWei);
        } else {
            IConfidentialWrapper(_cQuote).cancelUnwrap(unwrapRequestId);
            emit LaunchAborted(msg.sender, 0);
        }
    }

    /// @notice EIP-712 domain separator for `claimToWithSig`.
    /// @return Domain separator hash bound to chainId and this launcher proxy.
    function domainSeparator() public view returns (bytes32) {
        return keccak256(
            abi.encode(
                EIP712_DOMAIN_TYPEHASH, keccak256("CipherRaiseLauncher"), keccak256("3"), block.chainid, address(this)
            )
        );
    }

    /// @notice Claim the caller's sealed tokens and the money that did not enter the pool. Winners and losers call the
    ///         same function and an observer sees no difference.
    function claim() external nonReentrant {
        _claim(msg.sender, msg.sender);
    }

    /// @notice The same claim, paid to `recipient`.
    /// @param recipient Destination address receiving both.
    function claimTo(address recipient) external nonReentrant {
        _claim(msg.sender, recipient);
    }

    /// @notice Gasless EIP-712 relayed claim paying the contributor's whole claim to `recipient`. The contributor signs the address allowed to submit the claim, so only that
    ///         relayer can use the signature. The launcher pays the relayer nothing; the relayer pays its own gas.
    /// @param contributor Wallet whose raise contribution entitles the share.
    /// @param recipient Destination address chosen and signed by `contributor`.
    /// @param relayer The only address allowed to submit this signature (must equal `msg.sender`).
    /// @param deadline Unix timestamp after which the signature expires.
    /// @param signature EIP-712 signature produced by `contributor` (EOA or ERC-1271).
    function claimToWithSig(
        address contributor,
        address recipient,
        address relayer,
        uint256 deadline,
        bytes calldata signature
    ) external nonReentrant {
        // `msg.sender` is never the zero address, so this also rejects a signature that names it.
        if (msg.sender != relayer) revert UnauthorizedRelayer();
        _nonZero(contributor);
        if (block.timestamp > deadline) revert SignatureExpired();

        uint256 nonce = claimNonces[contributor]++;
        bytes32 structHash = keccak256(abi.encode(CLAIM_TO_TYPEHASH, contributor, recipient, relayer, nonce, deadline));
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
        if (!SignatureCheckerLib.isValidSignatureNowCalldata(contributor, digest, signature)) {
            revert InvalidSignature();
        }

        _claim(contributor, recipient);
    }

    function _claim(address contributor, address recipient) private {
        _requireState(RaiseState.Launched);
        _nonZero(recipient);
        if (!hasContributed(contributor)) revert NothingToClaim();
        if (claimed(contributor)) revert AlreadyClaimed();
        _flags[contributor] |= FLAG_CLAIMED;

        uint64 total = revealedTotal;
        euint64 winning = _winningAmount(contributor);
        _send(shareToken, recipient, ShareMath.computeShare(winning, reservedUnits, total));

        // What this wallet gets back: all of it for a loser, its part of the excess demand for a winner. The sum over
        // all wallets is at most what stayed here, because every division rounds down.
        uint64 excess = excessUnits();
        bool mayLose = clearingLevel != 0;
        if (mayLose || excess != 0) {
            euint64 back;
            if (mayLose) back = FHE.sub(contributions[contributor], winning);
            if (excess != 0) {
                euint64 part = ShareMath.computeShare(winning, excess, total);
                back = mayLose ? FHE.add(back, part) : part;
            }
            _send(cQuote, recipient, back);
        }
        emit Claimed(contributor, recipient);
    }

    function _send(address token, address recipient, euint64 amount) private {
        FHE.allowTransient(amount, token);
        IERC7984(token).confidentialTransfer(recipient, amount);
    }

    /// @dev The wallet's contribution if its maximum reaches the clearing level, an encrypted zero otherwise. These add
    ///      up to `revealedTotal` exactly, because `PriceLevels.add` used the same test.
    function _winningAmount(address contributor) private returns (euint64) {
        uint8 level = clearingLevel;
        euint64 amount = contributions[contributor];
        if (level == 0) return amount;
        return FHE.select(FHE.ge(maxLevel[contributor], level), amount, eZero);
    }

    /// @notice Give the tax vault, and nobody else, the amount a contributor's dividends are based on: only the part that
    ///         bought tokens. Read together with `revealedTotal`, so losing wallets neither earn nor dilute dividends.
    function getContributionForTaxVault(address contributor) external returns (euint64 amt) {
        if (msg.sender != taxVault || taxVault == address(0)) revert OnlyTaxVault();
        if (hasContributed(contributor)) {
            amt = _winningAmount(contributor);
            FHE.allowTransient(amt, msg.sender);
        }
    }

    /// @notice Safety escape hatch if Zama KMS decryption never finalizes within `CLOSE_TIMEOUT`.
    function abortStalledClose() external {
        _requireState(RaiseState.Closing);
        if (block.timestamp < closedAt + CLOSE_TIMEOUT) revert CloseNotTimedOut();
        state = RaiseState.Refunding;
        emit CloseAborted(msg.sender);
    }

    /// @notice Pull-based refund of the whole contribution when no level filled, or the close or launch was aborted.
    function refund() external nonReentrant {
        if (state != RaiseState.Refunding) revert RefundUnavailable();
        if (!hasContributed(msg.sender)) revert NothingToRefund();
        if (refunded(msg.sender)) revert AlreadyRefunded();
        _flags[msg.sender] |= FLAG_REFUNDED;

        euint64 amt = contributions[msg.sender];
        euint64 zero = eZero;
        contributions[msg.sender] = zero;
        _grantContribAcl(zero, msg.sender);
        _send(cQuote, msg.sender, amt);
        emit Refunded(msg.sender);
    }

    /// @notice Money that enters the pool at the clearing level. Zero until the raise succeeds.
    function poolUnits() public view returns (uint64) {
        return revealedTotal == 0 ? 0 : poolUnitsAt(clearingLevel);
    }

    /// @notice Demand at the clearing level above the pool. Each claim returns the wallet's part of it.
    function excessUnits() public view returns (uint64) {
        return revealedTotal - poolUnits();
    }

    function _poolQuoteWei(IQuoteAdapter adapter) private view returns (uint256) {
        return ShareMath.quoteToWei(poolUnits(), adapter.rate());
    }

    /// @notice Version of this prototype.
    function version() external pure returns (string memory) {
        return "price-v0.1.0";
    }

    /// @inheritdoc LauncherBase
    function _getHub() internal view override returns (address) {
        return hub;
    }

    /// @inheritdoc LauncherBase
    function _getGuardian() internal view override returns (address) {
        return guardian;
    }

    /// @inheritdoc LauncherBase
    function _description() internal view override returns (LauncherDescription memory d) {
        IQuoteAdapter adapter = IQuoteAdapter(quoteAdapter);
        d.name = name;
        d.symbol = symbol;
        d.quoteToken = adapter.portalQuoteToken();
        d.targetRaise = uint256(minRaise) * adapter.rate();
        d.poolTokenRatio = (POOL_TOKEN * 1e18) / TOTAL_SUPPLY;
        d.titleZh = PRICE_TITLE_ZH;
        d.titleEn = PRICE_TITLE_EN;
        d.summaryZh = PRICE_SUMMARY_ZH;
        d.summaryEn = PRICE_SUMMARY_EN;
    }
}
