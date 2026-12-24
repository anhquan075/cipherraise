// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {IPortal} from "../flap/IPortal.sol";
import {RaiseConfig} from "../ConfidentialCrowdLauncher.sol";

interface ITestUsd is IERC20 {
    function mint(address to, uint256 amount) external;
}

interface IGuestAdapter {
    function underlyingToken() external view returns (address);
    function confidentialQuoteToken() external view returns (address);
}

interface IGuestCUsd {
    function rate() external view returns (uint256);
    function wrap(address to, uint256 amount) external returns (euint64);
    function confidentialTransferAndCall(address to, euint64 amount, bytes calldata data) external returns (euint64);
}

/// @title GuestRaise
/// @notice Lets one visitor see a whole raise. `start` creates an ordinary raise on our Flap factory, has two accounts of
///         ours contribute to it, and gives the visitor wrapped test USD. The visitor sends the third contribution. It is
///         a testnet helper and has no special rights in the raise.
/// @dev Flap charges a fee for each raise. This contract pays it from its own balance, within a limit per wallet and per
///      day, so a script can waste one day's allowance and no more. A visitor who sends the fee is not limited.
contract GuestRaise {
    // 6 decimals. Our two amounts and the smallest third one that counts always reach the minimum, and the largest
    // three always fit under the cap.
    uint64 public constant MIN_RAISE = 2_000e6;
    uint64 public constant HARD_CAP = 5_000e6;
    uint64 public constant WALLET_CAP = 1_500e6;
    uint64 public constant FILL_FROM = 950e6;
    /// @notice Our amounts are `FILL_FROM` plus a random number below this. FHE needs a power of two (about 537 USD).
    uint64 public constant FILL_SPREAD = 2 ** 29;
    uint32 public constant SALE_SECONDS = 240;
    uint256 public constant PAID_PER_WALLET = 2;
    /// @dev Enough test USD in each of our accounts for about a thousand raises.
    uint256 private constant FILLER_FUNDS = 1_500_000e6;

    address public immutable owner;
    IPortal public immutable portal;
    address public immutable factory;
    address public immutable quoteAdapter;
    address public immutable vaultFactory;
    ITestUsd public immutable usd;
    IGuestCUsd public immutable cUsd;
    uint256 public immutable dailyLimit;
    uint256 private immutable _rate;

    /// @notice Our two accounts. Each is a contract that can only contribute to raises made here.
    GuestFiller[2] public fillers;
    /// @notice Who started a raise. Zero for a raise that was not made here.
    mapping(address raise => address guest) public guestOf;
    mapping(uint256 day => uint256) public paidOn;
    mapping(uint256 day => mapping(address guest => uint256)) public paidFor;

    event GuestRaiseStarted(address indexed guest, address indexed raise);

    error TestnetOnly();
    error NotAllowed();
    error WalletLimit();
    error DailyLimit();
    error Empty();
    error WrongFee(uint256 fee);
    error SendFailed();

    constructor(
        address portal_,
        address factory_,
        address quoteAdapter_,
        address vaultFactory_,
        CoprocessorConfig memory fheConfig,
        uint256 dailyLimit_
    ) payable {
        if (block.chainid != 97) revert TestnetOnly();
        owner = msg.sender;
        portal = IPortal(portal_);
        factory = factory_;
        quoteAdapter = quoteAdapter_;
        vaultFactory = vaultFactory_;
        dailyLimit = dailyLimit_;
        usd = ITestUsd(IGuestAdapter(quoteAdapter_).underlyingToken());
        cUsd = IGuestCUsd(IGuestAdapter(quoteAdapter_).confidentialQuoteToken());
        _rate = cUsd.rate();
        usd.approve(address(cUsd), type(uint256).max);
        for (uint256 i; i < 2; ++i) {
            fillers[i] = new GuestFiller(cUsd, fheConfig, FILL_FROM, FILL_SPREAD);
            _giveCUsd(address(fillers[i]), FILLER_FUNDS);
        }
    }

    receive() external payable {}

    /// @notice Creates a raise that is open for `SALE_SECONDS`, with two of its three wallets filled.
    /// @param salt Flap launch salt. The token address it leads to must end in 7777.
    function start(bytes32 salt) external payable returns (address raise) {
        uint256 fee = portal.SALT_LOCK_FEE();
        if (msg.value == 0) {
            uint256 day = block.timestamp / 1 days;
            if (paidFor[day][msg.sender] >= PAID_PER_WALLET) revert WalletLimit();
            if (paidOn[day] >= dailyLimit) revert DailyLimit();
            if (address(this).balance < fee) revert Empty();
            ++paidFor[day][msg.sender];
            ++paidOn[day];
        } else if (msg.value != fee) {
            revert WrongFee(fee);
        }

        raise = portal.newLauncher{value: fee}(factory, abi.encode(_terms(salt)));
        guestOf[raise] = msg.sender;
        emit GuestRaiseStarted(msg.sender, raise);

        fillers[0].fill(raise);
        fillers[1].fill(raise);
        _giveCUsd(msg.sender, WALLET_CAP);
    }

    function withdraw(address payable to) external {
        if (msg.sender != owner) revert NotAllowed();
        (bool ok,) = to.call{value: address(this).balance}("");
        if (!ok) revert SendFailed();
    }

    function _terms(bytes32 salt) private view returns (RaiseConfig memory) {
        return RaiseConfig({
            name: "CipherRaise Guest Raise",
            symbol: "GUEST",
            meta: "ipfs://cipherraise-guest",
            salt: salt,
            minRaise: MIN_RAISE,
            hardCap: HARD_CAP,
            walletCap: WALLET_CAP,
            saleDuration: SALE_SECONDS,
            quoteAdapter: quoteAdapter,
            vaultFactory: vaultFactory,
            auditor: address(0),
            creatorBps: 0,
            vestingDuration: 0,
            minContributors: 3
        });
    }

    function _giveCUsd(address to, uint256 units) private {
        usd.mint(address(this), units * _rate);
        cUsd.wrap(to, units * _rate);
    }
}

/// @notice One of our two accounts in a guest raise. The chain draws its amount at random while it is encrypted, and
///         this contract has no function that opens it or shares it.
contract GuestFiller {
    address private immutable _guests;
    IGuestCUsd private immutable _cUsd;
    uint64 private immutable _from;
    uint64 private immutable _spread;

    constructor(IGuestCUsd cUsd, CoprocessorConfig memory fheConfig, uint64 from, uint64 spread) {
        FHE.setCoprocessor(fheConfig);
        _guests = msg.sender;
        _cUsd = cUsd;
        _from = from;
        _spread = spread;
    }

    function fill(address raise) external {
        if (msg.sender != _guests) revert GuestRaise.NotAllowed();
        euint64 amount = FHE.add(FHE.randEuint64(_spread), _from);
        FHE.allowTransient(amount, address(_cUsd));
        _cUsd.confidentialTransferAndCall(raise, amount, "");
    }
}
