// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {LibString} from "solady/utils/LibString.sol";
import {ReentrancyGuard} from "solady/utils/ReentrancyGuard.sol";
import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {SignatureCheckerLib} from "solady/utils/SignatureCheckerLib.sol";
import {DirectLaunchVaultBase} from "src/flap/DirectLaunchVaultBase.sol";
import {FieldDescriptor, ApproveAction, VaultMethodSchema, VaultUISchema} from "src/flap/IVaultSchemas.sol";
import {IQuoteAdapter} from "src/quote/IQuoteAdapter.sol";

interface ILauncherTaxSource {
    function revealedTotal() external view returns (uint64);
    function getContributionForTaxVault(address contributor) external returns (euint64);
}

interface IWBNBVault {
    function deposit() external payable;
}

interface ITaxTokenDispatch {
    function taxProcessor() external view returns (address);
}

interface ITaxProcessorDispatch {
    function dispatch() external;
}

/// @title CrowdTaxVault
/// @notice Flap `pl-v1` tax-revenue vault receiving VAULT-slot trading taxes from Flap TaxProcessorV2,
///         wrapping proceeds into `cQUOTE`, and streaming pro-rata encrypted dividends to raise
///         contributors via `claim()`, `claimTo(recipient)`, or EIP-712 `claimToWithSig()`.
contract CrowdTaxVault is DirectLaunchVaultBase, Initializable, ReentrancyGuard {
    uint256 public constant ACC_PRECISION = 1e9;

    bytes32 private constant EIP712_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 public constant CLAIM_TO_TYPEHASH = keccak256(
        "ClaimTo(address contributor,address recipient,address relayer,uint256 nonce,uint256 deadline)"
    );

    address public hub;
    address public guardian;
    address public taxToken;
    address public launcher;
    address public quoteToken; // address(0) = native BNB
    address public quoteAdapter;
    address public cQuote;
    uint64 public revealedTotal;

    uint256 public totalRevenueSynced;
    uint256 public accRevenuePerUnit;
    uint256 public revenueRemainder;
    mapping(address contributor => euint64 paid) public claimedTax;
    mapping(address contributor => uint256 nonce) public claimNonces;

    uint256[40] private __gap;

    event RevenueSynced(uint64 addedUnits, uint256 accRevenuePerUnit);
    event TaxClaimed(address indexed contributor, address indexed recipient);

    error ZeroAddress();
    error RaiseNotFinalized();
    error NoRevenueToClaim();
    error SignatureExpired();
    error InvalidSignature();
    error UnauthorizedRelayer();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /// @notice Accept native BNB tax revenue dispatched by Flap's Pool Launch TaxProcessorV2.
    receive() external payable {}

    /// @notice Initialize the Beacon proxy tax vault for a launched Flap token.
    /// @param hub_ Flap Direct Launch Portal address.
    /// @param guardian_ Flap Guardian address authorized for Beacon upgrades.
    /// @param taxToken_ Launched Flap tax token address.
    /// @param launcher_ Linked `ConfidentialCrowdLauncher` proxy holding encrypted contributions.
    /// @param quoteToken_ Raw quote token (`address(0)` for native BNB).
    /// @param quoteAdapter_ Whitelisted `IQuoteAdapter` wrapping quote revenue into `cQuote`.
    /// @param fheConfig_ Explicit Zama CoprocessorConfig for this chain.
    function initialize(
        address hub_,
        address guardian_,
        address taxToken_,
        address launcher_,
        address quoteToken_,
        address quoteAdapter_,
        CoprocessorConfig calldata fheConfig_
    ) external initializer {
        if (
            hub_ == address(0) || guardian_ == address(0) || taxToken_ == address(0) || launcher_ == address(0)
                || quoteAdapter_ == address(0)
        ) {
            revert ZeroAddress();
        }
        if (
            fheConfig_.ACLAddress == address(0) || fheConfig_.CoprocessorAddress == address(0)
                || fheConfig_.KMSVerifierAddress == address(0)
        ) {
            revert ZeroAddress();
        }

        FHE.setCoprocessor(fheConfig_);

        address resolvedQuote = IQuoteAdapter(quoteAdapter_).confidentialQuoteToken();
        if (resolvedQuote == address(0)) revert ZeroAddress();

        hub = hub_;
        guardian = guardian_;
        taxToken = taxToken_;
        launcher = launcher_;
        quoteToken = quoteToken_;
        quoteAdapter = quoteAdapter_;
        cQuote = resolvedQuote;
    }

    /// @notice Wrap newly received quote tax revenue into `cQuote` and advance `accRevenuePerUnit`.
    /// @return addedUnits Newly synced 6-decimal `cQuote` units.
    function syncRevenue() external nonReentrant returns (uint64 addedUnits) {
        return _syncRevenue();
    }

    /// @notice Claim incremental encrypted `cQuote` tax dividends to `msg.sender`.
    function claim() external nonReentrant {
        _claim(msg.sender, msg.sender, false);
    }

    /// @notice Claim incremental encrypted `cQuote` tax dividends directly to `recipient`.
    /// @param recipient Destination address receiving encrypted `cQuote` tax dividends.
    function claimTo(address recipient) external nonReentrant {
        _claim(msg.sender, recipient, false);
    }

    /// @notice Gasless EIP-712 relayed tax dividend claim. The contributor signs the address allowed to
    ///         submit it, so only that relayer can use the signature. The vault pays the relayer nothing:
    ///         the whole dividend goes to `recipient`, and the relayer pays its own gas.
    /// @param contributor Wallet that participated in the originating confidential raise.
    /// @param recipient Destination address authorized by `contributor`.
    /// @param relayer The only address allowed to submit this signature (must equal `msg.sender`).
    /// @param deadline Signature expiration timestamp.
    /// @param signature EIP-712 signature from `contributor`.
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

        _syncRevenue();
        if (accRevenuePerUnit == 0) revert NoRevenueToClaim();

        uint256 nonce = claimNonces[contributor]++;
        bytes32 structHash = keccak256(
            abi.encode(CLAIM_TO_TYPEHASH, contributor, recipient, relayer, nonce, deadline)
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
        if (!SignatureCheckerLib.isValidSignatureNowCalldata(contributor, digest, signature)) {
            revert InvalidSignature();
        }

        _claim(contributor, recipient, true);
    }

    /// @notice EIP-712 domain separator for `claimToWithSig`.
    /// @return Domain separator hash bound to chainId and this vault proxy.
    function domainSeparator() public view returns (bytes32) {
        return keccak256(
            abi.encode(
                EIP712_DOMAIN_TYPEHASH,
                keccak256("CipherRaiseTaxVault"),
                keccak256("2"),
                block.chainid,
                address(this)
            )
        );
    }

    function _syncRevenue() private returns (uint64 addedUnits) {
        uint64 total = _ensureRevealedTotal();
        // Flush pending TaxProcessorV2 quote fees into this vault before reading balances.
        try ITaxTokenDispatch(taxToken).taxProcessor() returns (address tp) {
            if (tp != address(0)) {
                try ITaxProcessorDispatch(tp).dispatch() {} catch {}
            }
        } catch {}

        IQuoteAdapter adapter = IQuoteAdapter(quoteAdapter);
        uint256 rate = adapter.rate();
        address underlying = adapter.underlyingToken();

        if (quoteToken == address(0)) {
            uint256 ethBal = address(this).balance;
            if (ethBal > 0) {
                IWBNBVault(underlying).deposit{value: ethBal}();
            }
        }

        address _cQuote = cQuote;
        // Sync at most what the uint64 counters here and in the wrapper can still hold; the rest stays
        // in the vault so that an oversized donation cannot make every claim revert.
        uint256 units = IERC20(underlying).balanceOf(address(this)) / rate;
        uint256 vaultRoom = type(uint64).max - totalRevenueSynced;
        uint256 wrapperSupply = IERC20(underlying).balanceOf(_cQuote) / rate;
        uint256 wrapperRoom = wrapperSupply < type(uint64).max ? type(uint64).max - wrapperSupply : 0;
        if (units > vaultRoom) units = vaultRoom;
        if (units > wrapperRoom) units = wrapperRoom;
        if (units == 0) return 0;

        addedUnits = uint64(units);
        uint256 wrappable = units * rate;
        SafeTransferLib.safeApproveWithRetry(underlying, _cQuote, wrappable);
        IERC7984ERC20Wrapper(_cQuote).wrap(address(this), wrappable);

        uint256 numerator = uint256(addedUnits) * ACC_PRECISION + revenueRemainder;
        uint256 deltaAcc = numerator / uint256(total);
        revenueRemainder = numerator % uint256(total);

        accRevenuePerUnit += deltaAcc;
        totalRevenueSynced += addedUnits;

        emit RevenueSynced(addedUnits, accRevenuePerUnit);
    }

    function _ensureRevealedTotal() private returns (uint64 total) {
        total = revealedTotal;
        if (total == 0) {
            total = ILauncherTaxSource(launcher).revealedTotal();
            if (total == 0) revert RaiseNotFinalized();
            revealedTotal = total;
        }
    }

    function _claim(address contributor, address recipient, bool alreadySynced) private {
        if (recipient == address(0)) revert ZeroAddress();
        if (!alreadySynced) _syncRevenue();

        euint64 contrib = ILauncherTaxSource(launcher).getContributionForTaxVault(contributor);
        euint64 payout;
        if (FHE.isInitialized(contrib) && accRevenuePerUnit > 0) {
            payout = _computeAndMarkDelta(contributor, contrib);
        } else {
            payout = FHE.asEuint64(0);
        }

        address _cQuote = cQuote;
        FHE.allowTransient(payout, _cQuote);
        IERC7984(_cQuote).confidentialTransfer(recipient, payout);

        emit TaxClaimed(contributor, recipient);
    }

    function _computeAndMarkDelta(address contributor, euint64 contrib) private returns (euint64 payout) {
        euint64 entitled = FHE.asEuint64(
            FHE.div(FHE.mul(FHE.asEuint128(contrib), SafeCast.toUint128(accRevenuePerUnit)), uint128(ACC_PRECISION))
        );
        euint64 already = claimedTax[contributor];
        bool hasAlready = FHE.isInitialized(already);

        ebool hasDelta = hasAlready ? FHE.gt(entitled, already) : FHE.gt(entitled, uint64(0));
        euint64 rawDelta = hasAlready ? FHE.sub(entitled, already) : entitled;
        euint64 zero = FHE.asEuint64(0);
        payout = FHE.select(hasDelta, rawDelta, zero);

        euint64 newPaid = FHE.select(hasDelta, entitled, hasAlready ? already : zero);
        claimedTax[contributor] = newPaid;
        FHE.allowThis(newPaid);
        FHE.allow(newPaid, contributor);
    }

    /// @notice Semantic implementation version for Beacon upgrade verification.
    /// @return Semantic version string of this tax vault implementation.
    function version() external pure returns (string memory) {
        return "v2.0.0";
    }

    /// @inheritdoc DirectLaunchVaultBase
    function _getHub() internal view override returns (address) {
        return hub;
    }

    /// @inheritdoc DirectLaunchVaultBase
    function _getGuardian() internal view override returns (address) {
        return guardian;
    }

    /// @inheritdoc DirectLaunchVaultBase
    function description() public view override returns (string memory) {
        return string.concat(
            "CipherRaise CrowdTaxVault: 100% of this vault's tax revenue is wrapped to confidential cQUOTE and streamed pro-rata to contributors of launcher ",
            LibString.toHexString(launcher),
            ". Dividends can be claimed through a relayer the contributor names in a signed message; the relayer is not paid by this vault. Synced cQUOTE units: ",
            LibString.toString(totalRevenueSynced),
            "."
        );
    }

    /// @inheritdoc DirectLaunchVaultBase
    function vaultUISchema() public pure override returns (VaultUISchema memory schema) {
        schema.vaultType = "CrowdTaxVault";
        schema.description =
            "Confidential pro-rata tax-dividend vault powered by Zama FHE and Flap Pool Launch.";

        VaultMethodSchema[] memory methods = new VaultMethodSchema[](4);
        methods[0] = VaultMethodSchema({
            name: "syncRevenue",
            description: "Wrap accumulated tax revenue into encrypted cQUOTE and update reward accumulator.",
            inputs: new FieldDescriptor[](0),
            outputs: new FieldDescriptor[](0),
            approvals: new ApproveAction[](0),
            isInputArray: false,
            isOutputArray: false,
            isWriteMethod: true
        });
        methods[1] = VaultMethodSchema({
            name: "claim",
            description: "Claim accrued confidential cQUOTE tax dividends to the connected wallet.",
            inputs: new FieldDescriptor[](0),
            outputs: new FieldDescriptor[](0),
            approvals: new ApproveAction[](0),
            isInputArray: false,
            isOutputArray: false,
            isWriteMethod: true
        });

        FieldDescriptor[] memory claimToInputs = new FieldDescriptor[](1);
        claimToInputs[0] = FieldDescriptor({
            name: "recipient",
            fieldType: "address",
            description: "Destination wallet receiving encrypted cQUOTE dividends",
            decimals: 0
        });
        methods[2] = VaultMethodSchema({
            name: "claimTo",
            description: "Claim accrued confidential cQUOTE tax dividends to a specified recipient.",
            inputs: claimToInputs,
            outputs: new FieldDescriptor[](0),
            approvals: new ApproveAction[](0),
            isInputArray: false,
            isOutputArray: false,
            isWriteMethod: true
        });

        FieldDescriptor[] memory totalOutputs = new FieldDescriptor[](1);
        totalOutputs[0] = FieldDescriptor({
            name: "totalRevenueSynced",
            fieldType: "uint256",
            description: "Total confidential cQUOTE dividend units synced from pool taxes",
            decimals: 6
        });
        methods[3] = VaultMethodSchema({
            name: "totalRevenueSynced",
            description: "View cumulative synced cQUOTE dividend units.",
            inputs: new FieldDescriptor[](0),
            outputs: totalOutputs,
            approvals: new ApproveAction[](0),
            isInputArray: false,
            isOutputArray: false,
            isWriteMethod: false
        });

        schema.methods = methods;
    }
}
