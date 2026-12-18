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
    unicode"贡献金额全程通过 Zama FHE 在链上加密，达到截止时间后仅解密总额并通过 Flap Pool Launch 注入流动性池。";
string constant CIPHER_SUMMARY_EN =
    "Individual contribution amounts stay encrypted on-chain via Zama FHE; after deadline only the total is revealed to seed Flap Pool Launch.";

interface IWBNB {
    function deposit() external payable;
    function withdraw(uint256 wad) external;
}

interface IConfidentialWrapper {
    function wrap(address to, uint256 amount) external returns (euint64);
    function unwrap(address from, address to, euint64 amount) external returns (bytes32);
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
    uint64 hardCap; // 6-decimal confidential units
    uint64 walletCap; // 6-decimal confidential units
    uint32 saleDuration; // seconds from initialize ([MIN_SALE_DURATION, MAX_SALE_DURATION])
    address quoteAdapter;
    address vaultFactory;
    address auditor; // optional read-only auditor (address(0) to disable)
}

/// @title ConfidentialCrowdLauncher
/// @notice Flap Pool Launch Beacon-proxy launcher whose contribution amounts, per-wallet cap, and
///         hard cap are evaluated homomorphically over Zama FHE (`euint64`). Only the final total
///         is revealed to seed Flap Pool Launch; contributor token shares stay encrypted in `cTOKEN`.
contract ConfidentialCrowdLauncher is LauncherBase, Initializable, ReentrancyGuard, IERC7984Receiver, IStrategy {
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

    uint32 public constant MIN_SALE_DURATION = 60;
    uint32 public constant MAX_SALE_DURATION = 30 days;
    uint256 public constant MAX_NAME_LENGTH = 64;
    uint256 public constant MAX_SYMBOL_LENGTH = 32;
    uint64 public constant CLOSE_TIMEOUT = 7 days;
    uint64 public constant ABORT_LAUNCH_DELAY = 24 hours;
    uint16 public constant MAX_RELAYER_FEE_BPS = ShareMath.MAX_RELAYER_FEE_BPS;

    bytes32 private constant EIP712_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 public constant CLAIM_TO_TYPEHASH = keccak256(
        "ClaimTo(address contributor,address recipient,uint16 relayerFeeBps,uint256 nonce,uint256 deadline)"
    );

    address public hub;
    address public guardian;
    address public creator;
    address public quoteAdapter;

    // Hot callback slot: cQuote (20B) + state (1B) + saleDeadline (8B) = 29B
    address public cQuote;
    RaiseState public state;
    uint64 public saleDeadline;

    // Hot callback slot: auditor (20B) + contributorCount (8B) = 28B
    // NOTE: `contributorCount` counts unique callback callers (including rejected/0 attempts) to avoid
    // leaking encrypted cap outcomes. Never use `contributorCount` as a financial divisor.
    address public auditor;
    uint64 public contributorCount;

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
    euint64 private eHardCap;
    euint64 public totalRaised;
    mapping(address contributor => euint64 amount) public contributions;
    mapping(address contributor => bool seen) public hasContributed;
    mapping(address contributor => bool done) public refunded;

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
    mapping(address contributor => bool done) public claimed;
    mapping(address contributor => uint256 nonce) public claimNonces;

    uint256[28] private __gap;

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
    error UnauthorizedAuditorUpdate();
    error AuditorLocked();
    error UnauthorizedNativeSender();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /// @notice Restrict accidental native transfers; only allow unwrapped WBNB from the configured underlying token.
    receive() external payable {
        if (msg.sender != IQuoteAdapter(quoteAdapter).underlyingToken()) revert UnauthorizedNativeSender();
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
        if (
            hub_ == address(0) || guardian_ == address(0) || creator_ == address(0)
                || shareTokenDeployer_ == address(0) || c.quoteAdapter == address(0)
        ) {
            revert ZeroAddress();
        }
        if (
            fheConfig_.ACLAddress == address(0) || fheConfig_.CoprocessorAddress == address(0)
                || fheConfig_.KMSVerifierAddress == address(0)
        ) {
            revert ZeroAddress();
        }
        if (c.salt == bytes32(0)) revert ZeroSalt();
        if (c.minRaise == 0 || c.hardCap < c.minRaise || c.walletCap == 0 || c.walletCap > c.hardCap) {
            revert InvalidCaps();
        }
        if (c.saleDuration < MIN_SALE_DURATION || c.saleDuration > MAX_SALE_DURATION) {
            revert InvalidDuration(c.saleDuration);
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
        if (resolvedQuote == address(0)) revert ZeroAddress();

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

        vaultFactory = c.vaultFactory;
        launchSalt = c.salt;
        minRaise = c.minRaise;
        hardCap = c.hardCap;
        walletCap = c.walletCap;

        name = c.name;
        symbol = c.symbol;
        meta = c.meta;

        eWalletCap = FHE.asEuint64(c.walletCap);
        eHardCap = FHE.asEuint64(c.hardCap);
        totalRaised = FHE.asEuint64(0);
        FHE.allowThis(eWalletCap);
        FHE.allowThis(eHardCap);
        FHE.allowThis(totalRaised);

        IPortal(hub_).lockSalt{value: fee}(c.salt, uint8(IPortalTypes.LaunchKind.DIRECT_V2_POOL_TAX));
    }

    /// @notice Optionally configure a read-only auditor before the first callback arrives.
    /// @param auditor_ Address allowed to decrypt individual contributions (`address(0)` disables).
    function setAuditor(address auditor_) external {
        if (msg.sender != creator && msg.sender != _getGuardian()) revert UnauthorizedAuditorUpdate();
        if (state != RaiseState.Open || contributorCount > 0) revert AuditorLocked();
        auditor = auditor_;
        emit AuditorSet(auditor_);
    }

    /// @inheritdoc IERC7984Receiver
    /// @notice Credits an encrypted contribution if within `walletCap` and `hardCap` using
    ///         overflow-safe remaining headroom (`cap - current`); otherwise returns an encrypted
    ///         `false` so `cQuote` refunds the sender without reverting.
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
        if (from == address(0)) revert ZeroAddress();

        ok = _applyEncryptedContribution(from, amount);
        FHE.allowTransient(ok, msg.sender);

        if (!hasContributed[from]) {
            hasContributed[from] = true;
            unchecked {
                ++contributorCount;
            }
        }
        emit Contributed(from);
    }

    function _applyEncryptedContribution(address from, euint64 amount) private returns (ebool ok) {
        // Overflow-proof headroom checks: `prev <= eWalletCap` and `totalRaised <= eHardCap` hold
        // inductively from initialize(), so `FHE.sub` never underflows and modular uint64 wrap-around
        // in `FHE.add` cannot bypass either cap.
        euint64 prev = contributions[from];
        bool hasPrev = FHE.isInitialized(prev);
        ok = FHE.and(
            FHE.le(amount, hasPrev ? FHE.sub(eWalletCap, prev) : eWalletCap),
            FHE.le(amount, FHE.sub(eHardCap, totalRaised))
        );

        euint64 updatedContrib = FHE.select(ok, hasPrev ? FHE.add(prev, amount) : amount, prev);
        contributions[from] = updatedContrib;
        FHE.allowThis(updatedContrib);
        FHE.allow(updatedContrib, from);
        address _auditor = auditor;
        if (_auditor != address(0)) FHE.allow(updatedContrib, _auditor);

        euint64 curTotal = totalRaised;
        euint64 updatedTotal = FHE.select(ok, FHE.add(curTotal, amount), curTotal);
        totalRaised = updatedTotal;
        FHE.allowThis(updatedTotal);
    }

    /// @notice Permissionless close after `saleDeadline`; marks only `totalRaised` publicly decryptable.
    function close() external {
        if (state != RaiseState.Open) revert InvalidState();
        if (block.timestamp < saleDeadline) revert SaleStillOpen();

        state = RaiseState.Closing;
        closedAt = uint64(block.timestamp);
        FHE.makePubliclyDecryptable(totalRaised);
        emit RaiseClosed(euint64.unwrap(totalRaised));
    }

    /// @notice Permissionless finalization verifying KMS decryption proof over `totalRaised`.
    /// @dev When `plainTotal >= minRaise`, initiates `cQuote.unwrap(...)` so a keeper can run
    ///      `cQuote.finalizeUnwrap(...)` and then call `launch()`.
    /// @param plainTotal Decrypted aggregate raised amount (6 decimals) signed by Zama KMS.
    /// @param decryptionProof KMS EIP-712 threshold signature bundle checked against `totalRaised`.
    function finalize(uint64 plainTotal, bytes calldata decryptionProof) external nonReentrant {
        if (state != RaiseState.Closing) revert InvalidState();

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
            FHE.allowTransient(totalRaised, _cQuote);
            unwrapRequestId = IConfidentialWrapper(_cQuote).unwrap(address(this), address(this), totalRaised);
            emit UnwrapInitiated(unwrapRequestId, plainTotal);
        }
        emit RaiseFinalized(plainTotal, state);
    }

    /// @notice Launch the token through Flap `Portal.launchTaxTokenV2` once the unwrapped quote has arrived,
    ///         then wrap all reserved distribution tokens into an ERC-7984 confidential `shareToken`.
    function launch() external nonReentrant {
        if (state != RaiseState.Unwrapping) revert InvalidState();

        IQuoteAdapter adapter = IQuoteAdapter(quoteAdapter);
        uint256 quoteWei = ShareMath.quoteToWei(revealedTotal, adapter.rate());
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
        SafeTransferLib.safeApproveWithRetry(token_, wrappedShare, reserve);
        IConfidentialWrapper(wrappedShare).wrap(address(this), reserve);
        reservedUnits = ShareMath.tokenToUnits(reserve, IConfidentialWrapper(wrappedShare).rate());
    }

    /// @inheritdoc IStrategy
    /// @notice Flap Portal callback transferring the `EXPLICIT` reserved token supply to this launcher.
    function initializeDistribution(address token_, uint256 amount, bytes calldata, bytes32) external override onlyHub {
        if (!_launching) revert NotLaunching();
        SafeTransferLib.safeTransferFrom(token_, msg.sender, address(this), amount);
        reservedTokens = amount;
        emit FlapDistributionInitialized(token_, amount);
    }

    /// @notice Safety escape hatch if unwrap completed (`quoteWei` in hand) but launch could not succeed
    ///         within `ABORT_LAUNCH_DELAY` (24 hours) after `finalize()`. Re-wraps quote and opens refunds.
    function abortLaunch() external nonReentrant {
        if (state != RaiseState.Unwrapping) revert InvalidState();
        if (block.timestamp < finalizedAt + ABORT_LAUNCH_DELAY) revert AbortDelayNotElapsed();

        IQuoteAdapter adapter = IQuoteAdapter(quoteAdapter);
        uint256 quoteWei = ShareMath.quoteToWei(revealedTotal, adapter.rate());
        address underlying = adapter.underlyingToken();
        if (IERC20(underlying).balanceOf(address(this)) < quoteWei) revert QuoteNotUnwrapped();

        state = RaiseState.Refunding;
        address _cQuote = cQuote;
        SafeTransferLib.safeApproveWithRetry(underlying, _cQuote, quoteWei);
        IConfidentialWrapper(_cQuote).wrap(address(this), quoteWei);

        emit LaunchAborted(msg.sender, quoteWei);
    }

    /// @notice EIP-712 domain separator for `claimToWithSig`.
    /// @return Domain separator hash bound to chainId and this launcher proxy.
    function domainSeparator() public view returns (bytes32) {
        return keccak256(
            abi.encode(
                EIP712_DOMAIN_TYPEHASH,
                keccak256("CipherRaiseLauncher"),
                keccak256("2"),
                block.chainid,
                address(this)
            )
        );
    }

    /// @notice Claim confidential `cTOKEN` allocation to `msg.sender`.
    function claim() external nonReentrant {
        _claim(msg.sender, msg.sender, 0, address(0));
    }

    /// @notice Claim confidential `cTOKEN` allocation directly to `recipient`.
    /// @param recipient Destination address receiving the encrypted `cTOKEN` share.
    function claimTo(address recipient) external nonReentrant {
        _claim(msg.sender, recipient, 0, address(0));
    }

    /// @notice Gasless EIP-712 relayed claim transferring contributor's encrypted `cTOKEN` share to
    ///         `recipient` minus an optional encrypted relayer tip (`0..500 bps`).
    /// @param contributor Wallet whose raise contribution entitles the share.
    /// @param recipient Destination address chosen and signed by `contributor`.
    /// @param relayerFeeBps Optional tip paid to `msg.sender` in `cTOKEN` (`0..500`).
    /// @param deadline Unix timestamp after which the signature expires.
    /// @param signature EIP-712 signature produced by `contributor` (EOA or ERC-1271).
    function claimToWithSig(
        address contributor,
        address recipient,
        uint16 relayerFeeBps,
        uint256 deadline,
        bytes calldata signature
    ) external nonReentrant {
        if (contributor == address(0)) revert ZeroAddress();
        if (block.timestamp > deadline) revert SignatureExpired();
        if (relayerFeeBps > MAX_RELAYER_FEE_BPS) revert ShareMath.RelayerFeeTooHigh(relayerFeeBps);

        uint256 nonce = claimNonces[contributor]++;
        bytes32 structHash = keccak256(
            abi.encode(CLAIM_TO_TYPEHASH, contributor, recipient, relayerFeeBps, nonce, deadline)
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
        if (!SignatureCheckerLib.isValidSignatureNowCalldata(contributor, digest, signature)) {
            revert InvalidSignature();
        }

        _claim(contributor, recipient, relayerFeeBps, msg.sender);
    }

    function _claim(address contributor, address recipient, uint16 relayerFeeBps, address relayer) private {
        if (state != RaiseState.Launched) revert InvalidState();
        if (recipient == address(0)) revert ZeroAddress();
        if (claimed[contributor]) revert AlreadyClaimed();

        claimed[contributor] = true;

        euint64 grossShare = ShareMath.computeShare(contributions[contributor], reservedUnits, revealedTotal);
        (euint64 recipientAmt, euint64 relayerAmt) = ShareMath.splitRelayerTip(grossShare, relayerFeeBps);

        address _shareToken = shareToken;
        FHE.allowTransient(recipientAmt, _shareToken);
        IERC7984(_shareToken).confidentialTransfer(recipient, recipientAmt);

        if (relayerFeeBps > 0) {
            FHE.allowTransient(relayerAmt, _shareToken);
            IERC7984(_shareToken).confidentialTransfer(relayer, relayerAmt);
        }

        emit Claimed(contributor, recipient);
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
        if (state != RaiseState.Closing) revert InvalidState();
        if (block.timestamp < closedAt + CLOSE_TIMEOUT) revert CloseNotTimedOut();

        state = RaiseState.Refunding;
        emit CloseAborted(msg.sender);
    }

    /// @notice Pull-based confidential refund when the raise ended below `minRaise` (or stalled/aborted).
    function refund() external nonReentrant {
        if (state != RaiseState.Refunding) revert RefundUnavailable();
        if (refunded[msg.sender]) revert AlreadyRefunded();

        euint64 amt = contributions[msg.sender];
        if (!FHE.isInitialized(amt)) revert NothingToRefund();

        refunded[msg.sender] = true;
        euint64 zero = FHE.asEuint64(0);
        contributions[msg.sender] = zero;
        FHE.allowThis(zero);
        FHE.allow(zero, msg.sender);
        address _auditor = auditor;
        if (_auditor != address(0)) FHE.allow(zero, _auditor);

        address _cQuote = cQuote;
        FHE.allowTransient(amt, _cQuote);
        IERC7984(_cQuote).confidentialTransfer(msg.sender, amt);
        emit Refunded(msg.sender);
    }

    /// @notice Semantic implementation version for Beacon upgrade verification.
    /// @return Semantic version string of this launcher implementation.
    function version() external pure returns (string memory) {
        return "v2.0.0";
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
