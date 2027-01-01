// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {IERC7984Receiver} from "@openzeppelin/confidential-contracts/interfaces/IERC7984Receiver.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ReentrancyGuard} from "solady/utils/ReentrancyGuard.sol";
import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {SignatureCheckerLib} from "solady/utils/SignatureCheckerLib.sol";
import {Distribution, DistributionTarget} from "src/flap/Distribution.sol";
import {IPortalTypes, IPortal} from "src/flap/IPortal.sol";
import {IStrategy} from "src/flap/IStrategy.sol";
import {LaunchExtensionHelper} from "src/flap/LaunchExtensionHelper.sol";
import {LauncherBase} from "src/flap/LauncherBase.sol";
import {LauncherDescription} from "src/flap/LauncherHelper.sol";
import {IQuoteAdapter} from "src/quote/IQuoteAdapter.sol";
import {ShareMath} from "src/ShareMath.sol";
import {IShareTokenDeployer} from "src/ShareTokenDeployer.sol";

// Display copy for Flap LauncherBase.description() (no double quotes inside strings).
string constant CIPHER_TITLE_ZH = unicode"机密众筹发射";
string constant CIPHER_TITLE_EN = "Confidential Crowd Raise";
string constant CIPHER_SUMMARY_ZH =
    unicode"贡献金额通过 Zama FHE 在链上加密，钱包地址是公开的。只有达到最低要求时才公布募资总额并通过 Flap Pool Launch 注入流动性池。创作者份额（如设置）公开并线性解锁。";
string constant CIPHER_SUMMARY_EN =
    "Contribution amounts are encrypted on-chain via Zama FHE; wallet addresses are public. The total is revealed only if the raise meets its minimum, to seed Flap Pool Launch. A creator tranche, if set, is public and vests linearly.";

interface IWBNB {
    function deposit() external payable;
    function withdraw(uint256 wad) external;
}

interface IConfidentialWrapper {
    function wrap(address to, uint256 amount) external returns (euint64);
    function unwrap(address from, address to, euint64 amount) external returns (bytes32);
    function cancelUnwrap(bytes32 unwrapRequestId) external;
    function rate() external view returns (uint256);
}

interface ICrowdTaxVaultFactoryLookup {
    function vaultForToken(address token) external view returns (address);
}

/// @notice Configuration payload decoded by `ConfidentialCrowdLauncherFactory._newLauncher`.
struct RaiseConfig {
    string name;
    string symbol;
    string meta;
    bytes32 salt;
    uint64 minRaise; // 6-decimal confidential units
    uint64 hardCap; // 6-decimal confidential units; most that enters the pool, the rest is returned pro rata
    uint64 walletCap; // 6-decimal confidential units
    uint32 saleDuration; // seconds from initialize ([MIN_SALE_DURATION, MAX_SALE_DURATION])
    address quoteAdapter;
    address vaultFactory;
    address auditor; // optional read-only auditor, final once the launcher is created (address(0) to disable)
    uint16 creatorBps; // public creator tranche of the distributed supply, 0..MAX_CREATOR_BPS
    uint32 vestingDuration; // seconds the tranche vests linearly; required when creatorBps != 0
    uint16 minContributors; // wallets that must each contribute at least `minCountedUnit`; 0 for no minimum crowd
}

/// @title ConfidentialCrowdLauncher
/// @notice Flap Pool Launch Beacon-proxy launcher whose contribution amounts, per-wallet cap, and
///         minimums are evaluated homomorphically over Zama FHE (`euint64`). Wallet addresses are public.
///         The total is revealed only when the raise meets its minimums; a raise that misses them publishes a
///         zero and refunds. At most `hardCap` seeds Flap Pool Launch and the rest returns pro rata with each
///         claim. Contributor token shares stay encrypted in `cTOKEN`. An optional creator tranche is public and vests linearly.
contract ConfidentialCrowdLauncher is LauncherBase, Initializable, ReentrancyGuard, IERC7984Receiver, IStrategy {
    enum RaiseState {
        Open,
        Closing,
        Refunding,
        Unwrapping,
        Launched,
        CheckingCrowd // only raises that closed on v3.2.0; `close()` moves them on
    }

    uint256 public constant TOTAL_SUPPLY = 1_000_000_000 ether;
    uint256 public constant POOL_TOKEN = TOTAL_SUPPLY / 2;
    uint256 internal constant DISTRIBUTED_TOKEN = TOTAL_SUPPLY - POOL_TOKEN;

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
    bytes32 public constant CLAIM_TO_TYPEHASH = keccak256(
        "ClaimTo(address contributor,address recipient,address relayer,uint256 nonce,uint256 deadline)"
    );

    address public hub;
    address public guardian;
    address public creator;
    address public quoteAdapter;

    // Hot callback slot: cQuote (20B) + state (1B) + saleDeadline (8B) = 29B
    address public cQuote;
    RaiseState public state;
    uint64 public saleDeadline;

    // Hot callback slot: auditor (20B) + contributorCount (8B) + layout selector (1B).
    // NOTE: `contributorCount` counts unique callback callers (including rejected/0 attempts) to avoid
    // leaking encrypted cap outcomes. Never use `contributorCount` as a financial divisor.
    address public auditor;
    uint64 public contributorCount;
    // Only new proxies opt in. Existing raises keep reading and writing their original mappings.
    bool private _packedFlags;

    address public vaultFactory;
    bytes32 public launchSalt;

    // Packed caps & lifecycle timestamps: 4 * uint64 = 32B
    uint64 public minRaise;
    uint64 public hardCap;
    uint64 public walletCap;
    uint64 public closedAt;

    // Packed reveal state: 2 * uint64 = 16B
    uint64 public finalizedAt;
    uint64 public revealedTotal;

    string public name;
    string public symbol;
    string public meta;

    euint64 private eWalletCap;
    /// @dev Unused since v3.3.0; keeps the slot.
    euint64 private eHardCap;
    /// @notice Running encrypted total while the raise is open. `close()` replaces it with the gated value that
    ///         becomes public: the total when the raise met its minimums, an encrypted zero otherwise.
    euint64 public totalRaised;
    mapping(address contributor => euint64 amount) public contributions;
    /// @custom:oz-renamed-from hasContributed
    mapping(address contributor => bool seen) private _legacyContributed;
    /// @custom:oz-renamed-from refunded
    mapping(address contributor => bool done) private _legacyRefunded;

    // Phase 3 extensions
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
    /// @custom:oz-renamed-from claimed
    mapping(address contributor => bool done) private _legacyClaimed;
    mapping(address contributor => uint256 nonce) public claimNonces;

    // Creator tranche: wallet (20B) + creatorBps (2B) + vestingDuration (4B) = 26B
    address public vestingWallet;
    uint16 public creatorBps;
    uint32 public vestingDuration;

    /// @dev Unset on proxies upgraded from v3.0.0; `FHE.select` then substitutes a trivial zero.
    euint64 private eZero;

    // Carved from __gap so `_contributorFlags` stays at slot 61.
    uint16 public minContributors;
    uint64 public minCountedUnit;
    /// @dev Set only by v3.2.0. A failed v3.3.0 raise does not say which minimum it missed.
    bool public crowdFailed;
    euint64 public nonzeroCount;

    uint256[24] private __gap;

    // Appended beyond the original reserved range so independent beacon extensions keep their slots.
    mapping(address contributor => uint8 flags) private _contributorFlags;

    event Contributed(address indexed contributor);
    event RaiseClosed(bytes32 indexed totalHandle);
    event UnwrapInitiated(bytes32 indexed unwrapRequestId, uint64 plainTotal);
    event RaiseFinalized(uint64 plainTotal, RaiseState indexed nextState);
    event CloseAborted(address indexed caller);
    event TokenLaunched(
        address indexed token,
        address indexed pool,
        address indexed shareToken,
        address taxVault,
        uint256 poolQuoteWei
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

    function _hasFlag(address user, uint8 bit, mapping(address => bool) storage legacy) private view returns (bool) {
        return _packedFlags ? (_contributorFlags[user] & bit != 0) : legacy[user];
    }

    function _setFlag(address user, uint8 bit, mapping(address => bool) storage legacy) private {
        if (_packedFlags) _contributorFlags[user] |= bit;
        else legacy[user] = true;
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
        if (
            c.minRaise == 0 || c.hardCap < c.minRaise || c.walletCap == 0 || c.walletCap > c.hardCap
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
        _packedFlags = true;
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

        eWalletCap = FHE.asEuint64(c.walletCap);
        totalRaised = FHE.asEuint64(0);
        eZero = FHE.asEuint64(0);
        nonzeroCount = eZero;
        FHE.allowThis(eWalletCap);
        FHE.allowThis(totalRaised);
        FHE.allowThis(eZero);

        IPortal(hub_).lockSalt{value: fee}(c.salt, uint8(IPortalTypes.LaunchKind.DIRECT_V2_POOL_TAX));
    }

    /// @inheritdoc IERC7984Receiver
    /// @notice Credits an encrypted contribution if within `walletCap` using overflow-safe remaining headroom
    ///         (`cap - current`); otherwise returns an encrypted `false` so `cQuote` refunds the sender without
    ///         reverting. The hard cap plays no part here: a refusal that depended on it would tell the sender
    ///         the running total.
    /// @dev Security invariant: NEVER transfer, unwrap, or burn `cQuote` inside this hook, because OZ
    ///      `ERC7984._transferAndCall` relies on the launcher holding `amount` to execute refunds on `ok == false`.
    function onConfidentialTransferReceived(address, address from, euint64 amount, bytes calldata)
        external
        override
        nonReentrant
        returns (ebool ok)
    {
        if (msg.sender != cQuote) revert OnlyQuoteToken();
        if (state != RaiseState.Open || block.timestamp >= saleDeadline) revert SaleClosed();
        _nonZero(from);
        _checkContributor(from);

        ok = _applyEncryptedContribution(from, amount);
        FHE.allowTransient(ok, msg.sender);

        if (!hasContributed(from)) {
            _setFlag(from, FLAG_CONTRIBUTED, _legacyContributed);
            unchecked {
                ++contributorCount;
            }
        }
        emit Contributed(from);
    }

    /// @dev Empty here: anybody may contribute. `WhitelistCrowdLauncher` overrides it.
    function _checkContributor(address from) internal view virtual {}

    function _grantContribAcl(euint64 handle, address user) private {
        FHE.allowThis(handle);
        FHE.allow(handle, user);
        address _auditor = auditor;
        if (_auditor != address(0)) FHE.allow(handle, _auditor);
    }

    function _applyEncryptedContribution(address from, euint64 amount) private returns (ebool ok) {
        // `prev <= eWalletCap` holds inductively from initialize(), so `FHE.sub` never underflows. The running
        // total cannot wrap either: it equals cQuote this launcher holds, and the wrapper caps its supply at
        // `type(uint64).max`.
        euint64 prev = contributions[from];
        bool hasPrev = FHE.isInitialized(prev);
        ok = FHE.le(amount, hasPrev ? FHE.sub(eWalletCap, prev) : eWalletCap);

        euint64 amountOk = FHE.select(ok, amount, eZero);
        euint64 updatedContrib = hasPrev ? FHE.add(prev, amountOk) : amountOk;
        contributions[from] = updatedContrib;
        _grantContribAcl(updatedContrib, from);

        euint64 updatedTotal = FHE.add(totalRaised, amountOk);
        totalRaised = updatedTotal;
        FHE.allowThis(updatedTotal);

        if (minContributors != 0) {
            uint64 unit = minCountedUnit;
            euint64 prevSafe = hasPrev ? prev : eZero;
            ebool crossed = FHE.and(FHE.lt(prevSafe, unit), FHE.ge(updatedContrib, unit));
            euint64 nextCount = FHE.add(nonzeroCount, FHE.asEuint64(crossed));
            nonzeroCount = nextCount;
            FHE.allowThis(nextCount);
        }
    }

    function _requireState(RaiseState expected) private view {
        if (state != expected) revert InvalidState();
    }

    /// @notice Permissionless close after `saleDeadline`. Compares the total with `minRaise` and the crowd with
    ///         `minContributors` under encryption and opens one value: the total if both hold, zero otherwise.
    ///         Neither the crowd count nor, on failure, the total or the missed minimum is ever disclosed.
    /// @dev A raise that closed on v3.2.0 and waits in `CheckingCrowd` may call this once more after an upgrade.
    function close() external {
        if (state != RaiseState.Open && state != RaiseState.CheckingCrowd) revert InvalidState();
        if (block.timestamp < saleDeadline) revert SaleStillOpen();

        closedAt = uint64(block.timestamp);
        state = RaiseState.Closing;

        ebool met = FHE.ge(totalRaised, minRaise);
        if (minContributors != 0) met = FHE.and(met, FHE.ge(nonzeroCount, minContributors));
        euint64 gated = FHE.select(met, totalRaised, eZero);
        totalRaised = gated;
        FHE.allowThis(gated);
        FHE.makePubliclyDecryptable(gated);
        emit RaiseClosed(euint64.unwrap(gated));
    }

    /// @notice Permissionless finalization verifying the KMS decryption proof over the gated `totalRaised`.
    /// @dev Zero means a minimum was missed and opens refunds. Otherwise unwraps at most `hardCap` so a keeper can
    ///      run `cQuote.finalizeUnwrap(...)` and then call `launch()`; `excessUnits()` stays here as cQuote.
    /// @param plainTotal Decrypted gated total (6 decimals) signed by Zama KMS.
    /// @param decryptionProof KMS EIP-712 threshold signature bundle checked against `totalRaised`.
    function finalize(uint64 plainTotal, bytes calldata decryptionProof) external nonReentrant {
        _requireState(RaiseState.Closing);
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = euint64.unwrap(totalRaised);
        FHE.checkSignatures(handles, abi.encode(plainTotal), decryptionProof);

        revealedTotal = plainTotal;
        finalizedAt = uint64(block.timestamp);

        if (plainTotal < minRaise) {
            state = RaiseState.Refunding;
        } else {
            state = RaiseState.Unwrapping;
            address _cQuote = cQuote;
            uint64 poolUnits = plainTotal - excessUnits();
            euint64 amount = FHE.asEuint64(poolUnits);
            FHE.allowTransient(amount, _cQuote);
            unwrapRequestId = IConfidentialWrapper(_cQuote).unwrap(address(this), address(this), amount);
            emit UnwrapInitiated(unwrapRequestId, poolUnits);
        }
        emit RaiseFinalized(plainTotal, state);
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
        IPortalTypes.CreateTaxTokenParams memory p = _buildParams(portalQuote, quoteWei);
        Distribution memory dist = Distribution({
            target: DistributionTarget.EXPLICIT,
            strategy: address(this),
            amount: uint128(DISTRIBUTED_TOKEN),
            configData: ""
        });
        IPortalTypes.CreatorBuyParams memory creatorBuy;

        _launching = true;
        (token_, pool_) = IPortal(hub).launchTaxTokenV2{value: launchValue}(p, dist, creatorBuy);
        _launching = false;
    }

    function _deployAndWrapShareToken(address token_) private returns (address wrappedShare) {
        CoprocessorConfig memory cfg = _fheConfig;
        wrappedShare = IShareTokenDeployer(shareTokenDeployer).deployShareToken(
            string.concat("Confidential ", name), string.concat("c", symbol), IERC20(token_), cfg
        );
        uint256 reserve = reservedTokens;
        uint256 tranche = creatorTranche();
        if (tranche != 0) {
            uint32 duration = vestingDuration;
            address wallet = IShareTokenDeployer(shareTokenDeployer).deployVestingWallet(
                creator, uint64(block.timestamp), duration
            );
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

    /// @notice Whether `contributor` has ever reached the contribution callback, including rejected attempts.
    function hasContributed(address contributor) public view returns (bool seen) {
        return _hasFlag(contributor, FLAG_CONTRIBUTED, _legacyContributed);
    }

    /// @notice Whether `contributor` has already taken their refund.
    function refunded(address contributor) public view returns (bool done) {
        return _hasFlag(contributor, FLAG_REFUNDED, _legacyRefunded);
    }

    /// @notice Whether `contributor`'s share has already been claimed.
    function claimed(address contributor) public view returns (bool done) {
        return _hasFlag(contributor, FLAG_CLAIMED, _legacyClaimed);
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
                EIP712_DOMAIN_TYPEHASH,
                keccak256("CipherRaiseLauncher"),
                keccak256("3"),
                block.chainid,
                address(this)
            )
        );
    }

    /// @notice Claim confidential `cTOKEN` allocation to `msg.sender`.
    function claim() external nonReentrant {
        _claim(msg.sender, msg.sender);
    }

    /// @notice Claim confidential `cTOKEN` allocation directly to `recipient`.
    /// @param recipient Destination address receiving the encrypted `cTOKEN` share.
    function claimTo(address recipient) external nonReentrant {
        _claim(msg.sender, recipient);
    }

    /// @notice Gasless EIP-712 relayed claim transferring the contributor's whole encrypted `cTOKEN` share
    ///         to `recipient`. The contributor signs the address allowed to submit the claim, so only that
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
        bytes32 structHash = keccak256(
            abi.encode(CLAIM_TO_TYPEHASH, contributor, recipient, relayer, nonce, deadline)
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
        if (!SignatureCheckerLib.isValidSignatureNowCalldata(contributor, digest, signature)) {
            revert InvalidSignature();
        }

        _claim(contributor, recipient);
    }

    function _claim(address contributor, address recipient) private {
        _requireState(RaiseState.Launched);
        _nonZero(recipient);
        if (claimed(contributor)) revert AlreadyClaimed();

        _setFlag(contributor, FLAG_CLAIMED, _legacyClaimed);

        _sendProRata(shareToken, contributor, recipient, reservedUnits);
        uint64 excess = excessUnits();
        if (excess != 0) _sendProRata(cQuote, contributor, recipient, excess);

        emit Claimed(contributor, recipient);
    }

    /// @dev Sends `floor(contribution * units / revealedTotal)` of `token`, so all claims together never exceed `units`.
    function _sendProRata(address token, address contributor, address recipient, uint64 units) private {
        euint64 amount = ShareMath.computeShare(contributions[contributor], units, revealedTotal);
        FHE.allowTransient(amount, token);
        IERC7984(token).confidentialTransfer(recipient, amount);
    }

    /// @notice Expose `contributor`'s encrypted contribution handle solely to this launch's `taxVault`.
    /// @param contributor Contributor wallet queried during a `CrowdTaxVault` dividend claim.
    /// @return amt Encrypted 6-decimal contribution handle with transient ACL granted to `taxVault`.
    function getContributionForTaxVault(address contributor) external returns (euint64 amt) {
        if (msg.sender != taxVault || taxVault == address(0)) revert OnlyTaxVault();
        amt = contributions[contributor];
        if (FHE.isInitialized(amt)) {
            FHE.allowTransient(amt, msg.sender);
        }
    }

    /// @notice Safety escape hatch if Zama KMS decryption never finalizes within `CLOSE_TIMEOUT`.
    function abortStalledClose() external {
        if (state != RaiseState.Closing && state != RaiseState.CheckingCrowd) revert InvalidState();
        if (block.timestamp < closedAt + CLOSE_TIMEOUT) revert CloseNotTimedOut();

        state = RaiseState.Refunding;
        emit CloseAborted(msg.sender);
    }

    /// @notice Pull-based confidential refund when the raise missed a minimum (or stalled/aborted).
    function refund() external nonReentrant {
        if (state != RaiseState.Refunding) revert RefundUnavailable();
        if (refunded(msg.sender)) revert AlreadyRefunded();

        euint64 amt = contributions[msg.sender];
        if (!FHE.isInitialized(amt)) revert NothingToRefund();

        _setFlag(msg.sender, FLAG_REFUNDED, _legacyRefunded);
        euint64 zero = eZero;
        contributions[msg.sender] = zero;
        _grantContribAcl(zero, msg.sender);

        address _cQuote = cQuote;
        FHE.allowTransient(amt, _cQuote);
        IERC7984(_cQuote).confidentialTransfer(msg.sender, amt);
        emit Refunded(msg.sender);
    }

    /// @notice Units contributed above `hardCap`. They never enter the pool; each claim returns the contributor's
    ///         pro-rata part of them, encrypted, together with the share. Zero until the total is revealed.
    function excessUnits() public view returns (uint64) {
        uint64 total = revealedTotal;
        uint64 cap = hardCap;
        return total > cap ? total - cap : 0;
    }

    function _poolQuoteWei(IQuoteAdapter adapter) private view returns (uint256) {
        return ShareMath.quoteToWei(revealedTotal - excessUnits(), adapter.rate());
    }

    /// @notice Semantic implementation version for Beacon upgrade verification.
    /// @return Semantic version string of this launcher implementation.
    function version() external pure returns (string memory) {
        return "v3.3.0";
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
        d.titleZh = CIPHER_TITLE_ZH;
        d.titleEn = CIPHER_TITLE_EN;
        d.summaryZh = CIPHER_SUMMARY_ZH;
        d.summaryEn = CIPHER_SUMMARY_EN;
    }

    function _buildParams(address portalQuote, uint256 quoteWei)
        private
        view
        returns (IPortalTypes.CreateTaxTokenParams memory p)
    {
        p.name = name;
        p.symbol = symbol;
        p.meta = meta;
        p.totalSupply = TOTAL_SUPPLY;
        p.salt = launchSalt;
        p.quoteToken = portalQuote;
        p.dexId = 0;
        p.poolQuote = quoteWei;
        p.poolToken = POOL_TOKEN;
        p.buyTaxRate = 300;
        p.sellTaxRate = 500;
        p.taxDuration = 30 days;
        p.antiFarmerDuration = 1 days;
        p.feeConfigs = _feeConfigs();
        p.antiSniperMode = 0;
        p.exemptWindow = 0;
        p.exemptAddrs = new address[](0);
        p.creatorBuyQuote = 0;
        (p.extensionID, p.extensionData) = LaunchExtensionHelper.encodeCreator(creator);
        p.commissionReceiver = address(0);
    }

    function _feeConfigs() private view returns (IPortalTypes.FeeConfig[] memory fees) {
        fees = new IPortalTypes.FeeConfig[](2);
        if (vaultFactory != address(0)) {
            fees[0] = IPortalTypes.FeeConfig({
                feeType: IPortalTypes.FeeSlotType.VAULT,
                bps: 8000,
                configData: abi.encode(
                    IPortalTypes.FeeConfigVault({vaultFactory: vaultFactory, vaultData: abi.encode(address(this))})
                )
            });
            fees[1] = IPortalTypes.FeeConfig({feeType: IPortalTypes.FeeSlotType.DEFLATION, bps: 2000, configData: ""});
        } else {
            fees[0] = IPortalTypes.FeeConfig({feeType: IPortalTypes.FeeSlotType.DEFLATION, bps: 2000, configData: ""});
            fees[1] = IPortalTypes.FeeConfig({feeType: IPortalTypes.FeeSlotType.LP_BPS, bps: 8000, configData: ""});
        }
    }
}
