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
import {
    IConfidentialWrapper,
    IOpenFourCore,
    OpenFourCreateArgs,
    OpenFourRaiseConfig
} from "src/adapters/OpenFourCrowdLauncher.sol";
import {PriceLevels} from "src/PriceLevels.sol";
import {IQuoteAdapter} from "src/quote/IQuoteAdapter.sol";
import {ShareMath} from "src/ShareMath.sol";
import {IShareTokenDeployer} from "src/ShareTokenDeployer.sol";

/// @title OpenFourPriceLauncher
/// @notice Hidden price-limit confidential raise targeting Four.meme OpenFour `Core`.
///         Each wallet submits one encrypted maximum price level (`setMaxPrice`) and one encrypted
///         contribution (`onConfidentialTransferReceived`). After `saleDeadline`, `close()` searches
///         eight encrypted levels via the externally linked `PriceLevels` library and opens only the
///         clearing level and demand at that level (or two zeros if no level fills).
///         `launch()` creates the token on OpenFour `Core`, buys out the bonding curve with the
///         clearing pool amount, wraps the bought tokens (minus optional public creator tranche)
///         into `cTOKEN`, and wraps leftover quote plus excess demand into `cQuote`.
///         Winners and losers call the same branchless `claim()` / `claimTo()` / `claimToWithSig()`
///         and execute identical FHE operations and event shapes.
contract OpenFourPriceLauncher is Initializable, ReentrancyGuard, IERC7984Receiver {
    enum RaiseState {
        Open,
        Closing,
        Refunding,
        Unwrapping,
        Launched
    }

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
    uint256 public constant MAX_RAISE_BPS = 9_900;
    uint256 public constant MIN_RAISE_BPS = 9_000;
    uint256 public constant MIN_SALE_AMOUNT = 1 ether;
    uint256 public constant MAX_COMMITTED_SUPPLY = 10_000_000_000_000 ether;

    uint8 private constant FLAG_CONTRIBUTED = 1 << 0;
    uint8 private constant FLAG_REFUNDED = 1 << 1;
    uint8 private constant FLAG_CLAIMED = 1 << 2;

    bytes32 private constant EIP712_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 public constant CLAIM_TO_TYPEHASH =
        keccak256("ClaimTo(address contributor,address recipient,address relayer,uint256 nonce,uint256 deadline)");

    address public openFourCore;
    uint256 public presetId;
    uint256 public maxSupply;
    uint256 public saleAmount;
    bytes32 public paramsHash;
    address public creator;
    address public quoteAdapter;

    address public cQuote;
    RaiseState public state;
    uint64 public saleDeadline;

    address public auditor;
    uint64 public contributorCount;

    uint64 public minRaise;
    uint64 public hardCap;
    uint64 public walletCap;
    uint64 public closedAt;

    uint64 public finalizedAt;
    uint64 public revealedTotal;
    uint64 public minCountedUnit;
    uint16 public minContributors;
    uint8 public clearingLevel;

    string public name;
    string public symbol;
    string public meta;

    euint64 private eZero;
    PriceLevels.Book private _book;
    euint8 public openedLevel;
    euint64 public openedDemand;

    mapping(address contributor => euint64 amount) public contributions;
    mapping(address contributor => euint8 level) public maxLevel;
    mapping(address contributor => uint8 flags) private _flags;
    mapping(address contributor => uint256 nonce) public claimNonces;

    address public shareTokenDeployer;
    address public launchedToken;
    address public shareToken;
    bytes32 public unwrapRequestId;
    uint64 public reservedUnits;
    uint256 public reservedTokens;
    CoprocessorConfig private _fheConfig;

    address public vestingWallet;
    uint16 public creatorBps;
    uint32 public vestingDuration;

    uint256 public leftoverWei;
    uint64 public leftoverUnits;

    event MaxPriceSet(address indexed contributor);
    event Contributed(address indexed contributor);
    event RaiseClosed(bytes32 indexed levelHandle, bytes32 indexed demandHandle);
    event UnwrapInitiated(bytes32 indexed unwrapRequestId, uint64 poolUnits);
    event RaiseFinalized(uint8 level, uint64 demandUnits, RaiseState indexed nextState);
    event CloseAborted(address indexed caller);
    event TokenLaunched(address indexed token, address indexed shareToken, uint256 quoteSpent, uint256 tokensBought);
    event LaunchAborted(address indexed caller, uint256 quoteWeiRewrapped);
    event Claimed(address indexed contributor, address indexed recipient);
    event Refunded(address indexed contributor);
    event AuditorSet(address indexed auditor);
    event CreatorTrancheVested(address indexed wallet, uint256 amount, uint64 start, uint32 duration);

    error ZeroAddress();
    error InvalidCaps();
    error InvalidDuration(uint32 duration);
    error InvalidMetadata();
    error InvalidToken();
    error NativeQuoteUnsupported();
    error OnlyQuoteToken();
    error SaleClosed();
    error SaleStillOpen();
    error InvalidState();
    error CloseNotTimedOut();
    error AbortDelayNotElapsed();
    error QuoteNotUnwrapped();
    error AlreadyClaimed();
    error SignatureExpired();
    error InvalidSignature();
    error RefundUnavailable();
    error AlreadyRefunded();
    error NothingToRefund();
    error UnauthorizedRelayer();
    error InvalidVesting();
    error InvalidCreateArgs(string reason);
    error CurveNotSoldOut(uint256 bought, uint256 saleAmount);
    error MaxPriceNotSet();
    error AlreadyContributed();
    error NothingToClaim();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function _nonZero(address a) private pure {
        if (a == address(0)) revert ZeroAddress();
    }

    function initialize(
        address core_,
        address creator_,
        address shareTokenDeployer_,
        CoprocessorConfig calldata fheConfig_,
        OpenFourRaiseConfig calldata c
    ) external initializer {
        _nonZero(core_);
        _nonZero(creator_);
        _nonZero(shareTokenDeployer_);
        _nonZero(c.quoteAdapter);
        _nonZero(fheConfig_.ACLAddress);
        _nonZero(fheConfig_.CoprocessorAddress);
        _nonZero(fheConfig_.KMSVerifierAddress);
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
        if (bytes(c.name).length == 0 || bytes(c.name).length > MAX_NAME_LENGTH || bytes(c.symbol).length == 0 || bytes(c.symbol).length > MAX_SYMBOL_LENGTH) {
            revert InvalidMetadata();
        }

        FHE.setCoprocessor(fheConfig_);
        _fheConfig = fheConfig_;

        address resolvedQuote = IQuoteAdapter(c.quoteAdapter).confidentialQuoteToken();
        _nonZero(resolvedQuote);
        if (IQuoteAdapter(c.quoteAdapter).isNative()) revert NativeQuoteUnsupported();
        if (
            c.presetId == 0 || c.saleAmount < MIN_SALE_AMOUNT || c.saleAmount > c.maxSupply
                || c.maxSupply > MAX_COMMITTED_SUPPLY || c.paramsHash == bytes32(0)
        ) {
            revert InvalidToken();
        }

        openFourCore = core_;
        presetId = c.presetId;
        maxSupply = c.maxSupply;
        saleAmount = c.saleAmount;
        paramsHash = c.paramsHash;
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
        minRaise = c.minRaise;
        hardCap = c.hardCap;
        walletCap = c.walletCap;
        minContributors = c.minContributors;
        if (c.minContributors != 0) {
            minCountedUnit = ShareMath.countedUnit(c.minRaise, c.walletCap, c.minContributors);
        }

        name = c.name;
        symbol = c.symbol;
        meta = c.meta;

        eZero = PriceLevels.open(_book);
    }

    function poolUnitsAt(uint8 k) public view returns (uint64) {
        return PriceLevels.poolUnitsAt(minRaise, hardCap, k);
    }

    function levelHandles(uint8 k) external view returns (bytes32 demand, bytes32 crowd) {
        return (euint64.unwrap(_book.demand[k]), euint32.unwrap(_book.crowd[k]));
    }

    function setMaxPrice(externalEuint8 level, bytes calldata inputProof) external {
        _requireOpen();
        if (hasContributed(msg.sender)) revert AlreadyContributed();
        euint8 stored = FHE.fromExternal(level, inputProof);
        maxLevel[msg.sender] = stored;
        FHE.allowThis(stored);
        FHE.allow(stored, msg.sender);
        emit MaxPriceSet(msg.sender);
    }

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

    function launch(bytes calldata createArgs, bytes calldata signature) external nonReentrant {
        _requireState(RaiseState.Unwrapping);

        IQuoteAdapter adapter = IQuoteAdapter(quoteAdapter);
        uint256 quoteWei = _poolQuoteWei(adapter);
        address underlying = adapter.underlyingToken();
        if (IERC20(underlying).balanceOf(address(this)) < quoteWei) revert QuoteNotUnwrapped();

        _checkCreateArgs(createArgs, underlying, quoteWei);

        address token_ = IOpenFourCore(openFourCore).createToken(createArgs, signature);
        (uint256 spent, uint256 bought) = _buy(token_, underlying, quoteWei);
        if (bought < saleAmount) revert CurveNotSoldOut(bought, saleAmount);
        reservedTokens = bought;

        _wrapLeftover(underlying, adapter.rate(), quoteWei - spent);
        address wrappedShare = _deployAndWrapShareToken(token_);

        launchedToken = token_;
        shareToken = wrappedShare;
        state = RaiseState.Launched;

        emit TokenLaunched(token_, wrappedShare, spent, bought);
    }

    function _buy(address token_, address underlying, uint256 quoteWei)
        private
        returns (uint256 spent, uint256 bought)
    {
        address core = openFourCore;
        uint256 quoteBefore = IERC20(underlying).balanceOf(address(this));
        uint256 tokenBefore = IERC20(token_).balanceOf(address(this));
        SafeTransferLib.safeApproveWithRetry(underlying, core, quoteWei);
        IOpenFourCore(core).buyByBudget(token_, quoteWei, 0, 0, "");
        SafeTransferLib.safeApprove(underlying, core, 0);
        spent = quoteBefore - IERC20(underlying).balanceOf(address(this));
        bought = IERC20(token_).balanceOf(address(this)) - tokenBefore;
    }

    function _wrapLeftover(address underlying, uint256 rate, uint256 leftover) private {
        leftoverWei = leftover;
        uint64 units = uint64(leftover / rate);
        leftoverUnits = units + excessUnits();
        if (units == 0) return;
        address _cQuote = cQuote;
        uint256 wrapWei = uint256(units) * rate;
        SafeTransferLib.safeApproveWithRetry(underlying, _cQuote, wrapWei);
        IConfidentialWrapper(_cQuote).wrap(address(this), wrapWei);
    }

    function _checkCreateArgs(bytes calldata createArgs, address underlying, uint256 quoteWei) private view {
        OpenFourCreateArgs memory a = abi.decode(createArgs, (OpenFourCreateArgs));
        if (a.createFee != 0) revert InvalidCreateArgs("createFee");
        if (a.presaleQuote != 0) revert InvalidCreateArgs("presaleQuote");
        if (a.antiSniperEnabled) revert InvalidCreateArgs("antiSniper");
        if (a.partner != address(0)) revert InvalidCreateArgs("partner");
        if (keccak256(bytes(a.initParams.name)) != keccak256(bytes(name))) revert InvalidCreateArgs("name");
        if (keccak256(bytes(a.initParams.symbol)) != keccak256(bytes(symbol))) revert InvalidCreateArgs("symbol");
        if (a.initParams.quoteAsset != underlying) revert InvalidCreateArgs("quoteAsset");
        if (a.presetId != presetId) revert InvalidCreateArgs("presetId");
        if (a.initParams.maxSupply != maxSupply) revert InvalidCreateArgs("maxSupply");
        if (a.initParams.saleAmount != saleAmount) revert InvalidCreateArgs("saleAmount");
        if (keccak256(bytes(a.initParams.tokenUri)) != keccak256(bytes(meta))) revert InvalidCreateArgs("tokenUri");
        if (
            keccak256(
                    abi.encode(
                        a.initParams.tokenParams,
                        a.initParams.vaultParams,
                        a.initParams.curveParams,
                        a.initParams.tradeParams,
                        a.initParams.migrateParams,
                        a.initParams.customDataParams
                    )
                ) != paramsHash
        ) revert InvalidCreateArgs("params");
        uint256 raiseAmount = a.initParams.raiseAmount;
        if (
            raiseAmount > (quoteWei * MAX_RAISE_BPS) / BPS_DENOMINATOR
                || raiseAmount < (quoteWei * MIN_RAISE_BPS) / BPS_DENOMINATOR
        ) {
            revert InvalidCreateArgs("raiseAmount");
        }
        if (a.validTimestamp < block.timestamp) revert InvalidCreateArgs("validTimestamp");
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

    function creatorTranche() public view returns (uint256) {
        return (reservedTokens * creatorBps) / BPS_DENOMINATOR;
    }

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

    function domainSeparator() public view returns (bytes32) {
        return keccak256(
            abi.encode(
                EIP712_DOMAIN_TYPEHASH, keccak256("CipherRaiseLauncher"), keccak256("3"), block.chainid, address(this)
            )
        );
    }

    function claim() external nonReentrant {
        _claim(msg.sender, msg.sender);
    }

    function claimTo(address recipient) external nonReentrant {
        _claim(msg.sender, recipient);
    }

    function claimToWithSig(
        address contributor,
        address recipient,
        address relayer,
        uint256 deadline,
        bytes calldata signature
    ) external nonReentrant {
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

    /// @dev Branchless settlement for winners and losers in one transaction:
    ///      share = floor(winning * reservedUnits / revealedTotal)
    ///      cQuoteBack = (contribution - winning) + floor(winning * leftoverUnits / revealedTotal)
    function _claim(address contributor, address recipient) private {
        _requireState(RaiseState.Launched);
        _nonZero(recipient);
        if (!hasContributed(contributor)) revert NothingToClaim();
        if (claimed(contributor)) revert AlreadyClaimed();
        _flags[contributor] |= FLAG_CLAIMED;

        uint64 total = revealedTotal;
        euint64 winning = _winningAmount(contributor);
        _send(shareToken, recipient, ShareMath.computeShare(winning, reservedUnits, total));

        uint64 leftover = leftoverUnits;
        bool mayLose = clearingLevel != 0;
        if (mayLose || leftover != 0) {
            euint64 back;
            if (mayLose) back = FHE.sub(contributions[contributor], winning);
            if (leftover != 0) {
                euint64 part = ShareMath.computeShare(winning, leftover, total);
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

    function _winningAmount(address contributor) private returns (euint64) {
        uint8 level = clearingLevel;
        euint64 amount = contributions[contributor];
        if (level == 0) return amount;
        return FHE.select(FHE.ge(maxLevel[contributor], level), amount, eZero);
    }

    function abortStalledClose() external {
        _requireState(RaiseState.Closing);
        if (block.timestamp < closedAt + CLOSE_TIMEOUT) revert CloseNotTimedOut();
        state = RaiseState.Refunding;
        emit CloseAborted(msg.sender);
    }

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

    function hasContributed(address contributor) public view returns (bool) {
        return _flags[contributor] & FLAG_CONTRIBUTED != 0;
    }

    function refunded(address contributor) public view returns (bool) {
        return _flags[contributor] & FLAG_REFUNDED != 0;
    }

    function claimed(address contributor) public view returns (bool) {
        return _flags[contributor] & FLAG_CLAIMED != 0;
    }

    function poolUnits() public view returns (uint64) {
        return revealedTotal == 0 ? 0 : poolUnitsAt(clearingLevel);
    }

    function excessUnits() public view returns (uint64) {
        return revealedTotal - poolUnits();
    }

    function _poolQuoteWei(IQuoteAdapter adapter) private view returns (uint256) {
        return ShareMath.quoteToWei(poolUnits(), adapter.rate());
    }

    function version() external pure returns (string memory) {
        return "openfour-price-v0.1.0";
    }
}
