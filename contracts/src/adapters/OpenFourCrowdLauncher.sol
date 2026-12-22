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
import {IQuoteAdapter} from "src/quote/IQuoteAdapter.sol";
import {ShareMath} from "src/ShareMath.sol";
import {IShareTokenDeployer} from "src/ShareTokenDeployer.sol";

interface IConfidentialWrapper {
    function wrap(address to, uint256 amount) external returns (euint64);
    function unwrap(address from, address to, euint64 amount) external returns (bytes32);
    function cancelUnwrap(bytes32 unwrapRequestId) external;
    function rate() external view returns (uint256);
}

/// @notice The two OpenFour `Core` calls this launcher makes.
interface IOpenFourCore {
    function createToken(bytes calldata createArgs, bytes calldata signature) external payable returns (address);
    function buyByBudget(
        address token,
        uint256 maxPayAmount,
        uint256 minAmountOut,
        uint256 options,
        bytes calldata proof
    ) external payable;
}

/// @notice Mirror of the `createArgs` tuple OpenFour's toolkit encodes (see `scripts/openfour-fork-deploy.md`).
struct OpenFourInitParams {
    string name;
    string symbol;
    string tokenUri;
    uint256 maxSupply;
    uint256 saleAmount;
    uint256 raiseAmount;
    address quoteAsset;
    bytes32 tokenSalt;
    bytes tokenParams;
    bytes vaultParams;
    bytes curveParams;
    bytes tradeParams;
    bytes migrateParams;
    bytes customDataParams;
}

struct OpenFourCreateArgs {
    uint256 requestId;
    uint256 presetId;
    uint256 validTimestamp;
    uint256 createFee;
    uint256 presaleQuote;
    bool antiSniperEnabled;
    address partner;
    OpenFourInitParams initParams;
}

/// @notice Configuration for one OpenFour-venue raise. Same fields as `RaiseConfig` minus the Flap salt and tax vault.
struct OpenFourRaiseConfig {
    string name;
    string symbol;
    string meta;
    uint64 minRaise; // 6-decimal confidential units
    uint64 hardCap; // 6-decimal confidential units; most that is spent on the buy, the rest is returned pro rata
    uint64 walletCap; // 6-decimal confidential units
    uint32 saleDuration; // seconds from initialize ([MIN_SALE_DURATION, MAX_SALE_DURATION])
    address quoteAdapter;
    address auditor; // optional read-only auditor, final once the launcher is created (address(0) to disable)
    uint16 creatorBps; // public creator tranche of the tokens the raise buys, 0..MAX_CREATOR_BPS
    uint32 vestingDuration; // seconds the tranche vests linearly; required when creatorBps != 0
    // What the token will be, fixed here so the party holding Core's signature cannot change it at launch.
    uint256 presetId; // OpenFour preset the token is created from
    uint256 maxSupply; // token units (18 decimals), at most MAX_COMMITTED_SUPPLY
    uint256 saleAmount; // token units sold on the curve, at most maxSupply
    bytes32 paramsHash; // keccak256(abi.encode(the six params blobs)); required, so every raise pins its blobs
    uint16 minContributors; // wallets that must each contribute at least `minCountedUnit`; 0 for no minimum crowd
}

/// @title OpenFourCrowdLauncher
/// @notice The same encrypted raise as `ConfidentialCrowdLauncher` (contribute, close, reveal, claim, refund), with
///         one change: after the total is revealed it creates a token on OpenFour's `Core` and buys with the whole
///         total, instead of calling the Flap Portal. The buy must sell the bonding curve out; a sold-out curve is
///         what lets OpenFour migrate the token. The shares are the whole sale amount; the quote `Core` hands back
///         is returned to contributors pro rata and encrypted (`claimLeftoverTo`). It is a separate contract because
///         the deployed launcher is frozen and its `launch()` is Flap-specific.
/// @dev Venue differences: no Flap salt, no pool, no tax vault (the bonding preset has none). The token and its
///      bonding curve are OpenFour's; `createToken` needs a signature from OpenFour's `Core.signer` over this
///      launcher's address and the exact `createArgs`. On our own testnet fork that signer is the deployer; on
///      OpenFour's production `Core` it is OpenFour's. Amounts stay encrypted until `close()`, as in the Flap path.
contract OpenFourCrowdLauncher is Initializable, ReentrancyGuard, IERC7984Receiver {
    enum RaiseState {
        Open,
        Closing,
        Refunding,
        Unwrapping,
        Launched
    }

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
    uint256 private constant FLAG_CONTRIBUTED = 1 << 0;
    uint256 private constant FLAG_REFUNDED = 1 << 1;
    uint256 private constant FLAG_CLAIMED = 1 << 2;
    uint256 private constant FLAG_LEFTOVER_CLAIMED = 1 << 3;
    /// @notice Largest signed `raiseAmount`, in basis points of the revealed total. `Core` keeps about 1% of a buy
    ///         budget as fee, so the budget covers the curve only when `raiseAmount` is at most about 99% of it. On
    ///         OpenFour's BSC-testnet fork `Core` (budgets 0.0013 to 0.04 WBNB), 99.00% sold the curve out in the buy
    ///         and 99.05% did not, so this bound has almost no margin; a signer may pick a lower value in the band.
    uint256 public constant MAX_RAISE_BPS = 9_900;
    /// @notice Smallest signed `raiseAmount`, in basis points of the revealed total. A lower one would still sell out
    ///         and only hand more quote back to contributors, but a very thin raise makes a token with little
    ///         liquidity behind it, so the signature holder may not choose one.
    uint256 public constant MIN_RAISE_BPS = 9_000;
    /// @notice Smallest committed sale: one whole token. Below it every encrypted share could round to zero.
    uint256 public constant MIN_SALE_AMOUNT = 1 ether;
    /// @notice Largest committed `maxSupply` (1e13 tokens of 18 decimals). Keeps every share inside the uint64
    ///         units the confidential wrapper holds (rate 1e12).
    uint256 public constant MAX_COMMITTED_SUPPLY = 10_000_000_000_000 ether;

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

    string public name;
    string public symbol;
    string public meta;

    euint64 private eWalletCap;
    /// @notice Running encrypted total while the raise is open. `close()` replaces it with the gated value that
    ///         becomes public: the total when the raise met its minimums, an encrypted zero otherwise.
    euint64 public totalRaised;
    mapping(address contributor => euint64 amount) public contributions;
    /// @dev Per-contributor `FLAG_*` bits, packed so each contributor pays for one fresh slot instead of four.
    mapping(address contributor => uint256 flags) private _contributorFlags;

    address public shareTokenDeployer;
    address public launchedToken;
    address public shareToken;
    bytes32 public unwrapRequestId;
    uint64 public reservedUnits;
    uint256 public reservedTokens;
    CoprocessorConfig private _fheConfig;
    mapping(address contributor => uint256 nonce) public claimNonces;

    address public vestingWallet;
    uint16 public creatorBps;
    uint32 public vestingDuration;

    /// @notice Quote (underlying wei) the buy did not spend: what `Core` handed back after the curve sold out.
    uint256 public leftoverWei;
    /// @notice cQuote units held for contributors: the whole units of `leftoverWei`, wrapped, plus `excessUnits()`.
    ///         The part of `leftoverWei` below one unit (under `rate` wei) stays in the launcher as plain dust.
    uint64 public leftoverUnits;

    euint64 private eZero;
    uint16 public minContributors;
    uint64 public minCountedUnit;
    euint64 public nonzeroCount;

    event Contributed(address indexed contributor);
    event RaiseClosed(bytes32 indexed totalHandle);
    event UnwrapInitiated(bytes32 indexed unwrapRequestId, uint64 plainTotal);
    event RaiseFinalized(uint64 plainTotal, RaiseState indexed nextState);
    event CloseAborted(address indexed caller);
    event TokenLaunched(address indexed token, address indexed shareToken, uint256 quoteSpent, uint256 tokensBought);
    event LaunchAborted(address indexed caller, uint256 quoteWeiRewrapped);
    event Claimed(address indexed contributor, address indexed recipient);
    event LeftoverClaimed(address indexed contributor, address indexed recipient);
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
    error NoLeftover();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /// @notice Initialize a clone: configure Zama FHE for it and open the raise.
    /// @param core_ OpenFour `Core` this launcher creates its token on.
    /// @param creator_ Creator wallet; receives the public tranche, if any.
    /// @param shareTokenDeployer_ Helper contract deploying the `cTOKEN` ERC-7984 wrapper on launch.
    /// @param fheConfig_ Explicit Zama CoprocessorConfig (`ACL`, `Coprocessor`, `KMSVerifier`).
    /// @param c Raise configuration.
    function initialize(
        address core_,
        address creator_,
        address shareTokenDeployer_,
        CoprocessorConfig calldata fheConfig_,
        OpenFourRaiseConfig calldata c
    ) external initializer {
        if (
            core_ == address(0) || creator_ == address(0) || shareTokenDeployer_ == address(0)
                || c.quoteAdapter == address(0)
        ) {
            revert ZeroAddress();
        }
        if (
            fheConfig_.ACLAddress == address(0) || fheConfig_.CoprocessorAddress == address(0)
                || fheConfig_.KMSVerifierAddress == address(0)
        ) {
            revert ZeroAddress();
        }
        if (c.minRaise == 0 || c.hardCap < c.minRaise || c.walletCap == 0 || c.walletCap > c.hardCap) {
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

        FHE.setCoprocessor(fheConfig_);
        _fheConfig = fheConfig_;

        address resolvedQuote = IQuoteAdapter(c.quoteAdapter).confidentialQuoteToken();
        if (resolvedQuote == address(0)) revert ZeroAddress();
        // OpenFour's Core pulls an ERC-20 quote by allowance, so a native-BNB adapter is not supported here.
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

        eWalletCap = FHE.asEuint64(c.walletCap);
        totalRaised = FHE.asEuint64(0);
        eZero = FHE.asEuint64(0);
        nonzeroCount = eZero;
        FHE.allowThis(eWalletCap);
        FHE.allowThis(totalRaised);
        FHE.allowThis(eZero);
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
        if (from == address(0)) revert ZeroAddress();

        ok = _applyEncryptedContribution(from, amount);
        FHE.allowTransient(ok, msg.sender);

        uint256 flags = _contributorFlags[from];
        if (flags & FLAG_CONTRIBUTED == 0) {
            _contributorFlags[from] = flags | FLAG_CONTRIBUTED;
            unchecked {
                ++contributorCount;
            }
        }
        emit Contributed(from);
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
        FHE.allowThis(updatedContrib);
        FHE.allow(updatedContrib, from);
        address _auditor = auditor;
        if (_auditor != address(0)) FHE.allow(updatedContrib, _auditor);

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

    /// @notice Permissionless close after `saleDeadline`. Compares the total with `minRaise` and the crowd with
    ///         `minContributors` under encryption and opens one value: the total if both hold, zero otherwise.
    ///         Neither the crowd count nor, on failure, the total or the missed minimum is ever disclosed.
    function close() external {
        if (state != RaiseState.Open) revert InvalidState();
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
            uint64 buyUnits = plainTotal - excessUnits();
            euint64 amount = FHE.asEuint64(buyUnits);
            FHE.allowTransient(amount, _cQuote);
            unwrapRequestId = IConfidentialWrapper(_cQuote).unwrap(address(this), address(this), amount);
            emit UnwrapInitiated(unwrapRequestId, buyUnits);
        }
        emit RaiseFinalized(plainTotal, state);
    }

    /// @notice Create the token on OpenFour and buy with the revealed total, up to `hardCap`, once the unwrapped quote has
    ///         arrived. The buy must sell the curve out (so OpenFour can migrate the token); anything less reverts.
    ///         Then wrap everything bought (less the creator tranche) into the `cTOKEN` share token, and wrap the
    ///         quote `Core` handed back into cQuote for `claimLeftoverTo`.
    /// @dev Permissionless, like `launch()` on the Flap path. The caller supplies `createArgs` and `signature`
    ///      from OpenFour's `Core.signer`, signed for this launcher as the caller. The arguments are checked here so
    ///      a caller cannot change what is launched: name, symbol and quote must match this raise, no fee, no
    ///      partner, no presale, no anti-sniper. The token does not exist before this transaction, so nobody can
    ///      buy ahead of the launcher; `minAmountOut` is therefore 0.
    /// @param createArgs ABI-encoded `OpenFourCreateArgs`, exactly as OpenFour's toolkit encodes it.
    /// @param signature `Core.signer` signature over `keccak256(solidityPacked("createOpenFourToken", chainId, this, keccak256(createArgs)))`.
    function launch(bytes calldata createArgs, bytes calldata signature) external nonReentrant {
        if (state != RaiseState.Unwrapping) revert InvalidState();

        IQuoteAdapter adapter = IQuoteAdapter(quoteAdapter);
        uint256 quoteWei = _buyQuoteWei(adapter);
        address underlying = adapter.underlyingToken();
        if (IERC20(underlying).balanceOf(address(this)) < quoteWei) revert QuoteNotUnwrapped();

        _checkCreateArgs(createArgs, underlying, quoteWei);

        address token_ = IOpenFourCore(openFourCore).createToken(createArgs, signature);
        (uint256 spent, uint256 bought) = _buy(token_, underlying, quoteWei);
        // A partial buy would leave the token on the curve; only a sold-out curve can migrate.
        if (bought < saleAmount) revert CurveNotSoldOut(bought, saleAmount);
        reservedTokens = bought;

        // `Core` can pull at most the approved `quoteWei`, so this cannot underflow.
        _wrapLeftover(underlying, adapter.rate(), quoteWei - spent);
        address wrappedShare = _deployAndWrapShareToken(token_);

        launchedToken = token_;
        shareToken = wrappedShare;
        state = RaiseState.Launched;

        emit TokenLaunched(token_, wrappedShare, spent, bought);
    }

    /// @dev Both amounts are balance changes of this launcher, so quote or tokens sent in from outside count neither
    ///      as spent nor as bought, and cannot block a launch or fake a sell-out.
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

    /// @dev Wraps the whole cQuote units of the unspent quote and adds the excess above the hard cap, which never left
    ///      cQuote. This launcher holds both until contributors claim them. The sum is at most `revealedTotal`, so it
    ///      fits in uint64.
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
        // What the token is was fixed at creation of this raise; the signature holder cannot change it.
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
        // The budget must cover the whole curve (after `Core`'s fee) so the buy sells it out, and the raise must
        // not be so small that the token is thin. What the budget does not need comes back as leftover quote.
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

    /// @notice Tokens set aside for the creator: `creatorBps` of what the buy returned. It is zero until launch,
    ///         because the amount depends on the curve. The percentage itself is public from creation.
    function creatorTranche() public view returns (uint256) {
        return (reservedTokens * creatorBps) / BPS_DENOMINATOR;
    }

    /// @notice Safety escape hatch after `ABORT_LAUNCH_DELAY` (24 hours). Re-wraps unwrapped quote
    ///         if available; otherwise cancels the stalled unwrap on a cancellable wrapper.
    function abortLaunch() external nonReentrant {
        if (state != RaiseState.Unwrapping) revert InvalidState();
        if (block.timestamp < finalizedAt + ABORT_LAUNCH_DELAY) revert AbortDelayNotElapsed();

        IQuoteAdapter adapter = IQuoteAdapter(quoteAdapter);
        uint256 quoteWei = _buyQuoteWei(adapter);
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
        if (contributor == address(0)) revert ZeroAddress();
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
        if (state != RaiseState.Launched) revert InvalidState();
        if (recipient == address(0)) revert ZeroAddress();
        uint256 flags = _contributorFlags[contributor];
        if (flags & FLAG_CLAIMED != 0) revert AlreadyClaimed();

        _contributorFlags[contributor] = flags | FLAG_CLAIMED;

        euint64 share = ShareMath.computeShare(contributions[contributor], reservedUnits, revealedTotal);

        address _shareToken = shareToken;
        FHE.allowTransient(share, _shareToken);
        IERC7984(_shareToken).confidentialTransfer(recipient, share);

        emit Claimed(contributor, recipient);
    }

    /// @notice Send the caller's share of the quote that was not spent (Core's leftover and any excess) to `recipient`, encrypted:
    ///         `floor(contribution * leftoverUnits / revealedTotal)` cQuote units, so the claims never exceed what
    ///         the launcher holds. Separate from `claim` so each transaction keeps its FHE work small.
    /// @param recipient Destination address receiving the encrypted cQuote.
    function claimLeftoverTo(address recipient) external nonReentrant {
        if (state != RaiseState.Launched) revert InvalidState();
        if (recipient == address(0)) revert ZeroAddress();
        uint64 units = leftoverUnits;
        if (units == 0) revert NoLeftover();
        uint256 flags = _contributorFlags[msg.sender];
        if (flags & FLAG_LEFTOVER_CLAIMED != 0) revert AlreadyClaimed();

        _contributorFlags[msg.sender] = flags | FLAG_LEFTOVER_CLAIMED;

        euint64 amount = ShareMath.computeShare(contributions[msg.sender], units, revealedTotal);

        address _cQuote = cQuote;
        FHE.allowTransient(amount, _cQuote);
        IERC7984(_cQuote).confidentialTransfer(recipient, amount);

        emit LeftoverClaimed(msg.sender, recipient);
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
        uint256 flags = _contributorFlags[msg.sender];
        if (flags & FLAG_REFUNDED != 0) revert AlreadyRefunded();

        euint64 amt = contributions[msg.sender];
        if (!FHE.isInitialized(amt)) revert NothingToRefund();

        _contributorFlags[msg.sender] = flags | FLAG_REFUNDED;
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

    /// @notice Whether `contributor` has contributed at least once.
    function hasContributed(address contributor) external view returns (bool seen) {
        return _contributorFlags[contributor] & FLAG_CONTRIBUTED != 0;
    }

    /// @notice Whether `contributor` has taken their refund.
    function refunded(address contributor) external view returns (bool done) {
        return _contributorFlags[contributor] & FLAG_REFUNDED != 0;
    }

    /// @notice Whether `contributor`'s share of the launched token has been claimed.
    function claimed(address contributor) external view returns (bool done) {
        return _contributorFlags[contributor] & FLAG_CLAIMED != 0;
    }

    /// @notice Whether `contributor`'s share of the leftover quote has been claimed.
    function leftoverClaimed(address contributor) external view returns (bool done) {
        return _contributorFlags[contributor] & FLAG_LEFTOVER_CLAIMED != 0;
    }

    /// @notice Units contributed above `hardCap`. They never reach the buy; `claimLeftoverTo` returns them pro rata
    ///         with the quote the buy did not spend. Zero until the total is revealed.
    function excessUnits() public view returns (uint64) {
        uint64 total = revealedTotal;
        uint64 cap = hardCap;
        return total > cap ? total - cap : 0;
    }

    function _buyQuoteWei(IQuoteAdapter adapter) private view returns (uint256) {
        return ShareMath.quoteToWei(revealedTotal - excessUnits(), adapter.rate());
    }

    /// @notice Semantic implementation version.
    /// @return Semantic version string of this launcher implementation.
    function version() external pure returns (string memory) {
        return "openfour-v1.5.0";
    }
}
