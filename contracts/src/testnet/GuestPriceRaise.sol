// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint8, euint64, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {IPortal} from "../flap/IPortal.sol";
import {RaiseConfig} from "../ConfidentialCrowdLauncher.sol";
import {ITestUsd, IGuestAdapter, IGuestCUsd} from "./GuestRaise.sol";

interface IGuestPriceLauncher {
    function setMaxPrice(externalEuint8 level, bytes calldata inputProof) external;
    function launchedToken() external view returns (address);
}

interface IGuestRouter {
    function swapExactTokensForTokensSupportingFeeOnTransferTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external;
}

/// @title GuestPriceRaise
/// @notice Lets one visitor see a whole raise with hidden price limits. `start` creates an ordinary raise on our Flap
///         factory, has two accounts of ours set a hidden limit and contribute, and gives the visitor wrapped test USD.
///         The visitor sends their own limit and amount. After the launch, `trade` buys and sells the token once, so
///         that there is trading tax to share. It is a testnet helper and has no special rights in the raise.
/// @dev Our two accounts always fill one of the first four prices and always accept it. So the raise launches whatever the
///      visitor does, and a visitor whose limit is too low sees the other ending: their money comes back. The opened
///      demand always holds both of our random amounts, so it is never the visitor's amount alone.
///      Flap charges a fee for each raise. This contract pays it from its own balance, within a limit per wallet and per
///      day, so a script can waste one day's allowance and no more. A visitor who sends the fee is not limited.
contract GuestPriceRaise {
    // 6 decimals. Eight prices: pools of 2,000 to 5,500, 500 apart.
    uint64 public constant MIN_RAISE = 2_000e6;
    uint64 public constant HARD_CAP = 5_500e6;
    uint64 public constant WALLET_CAP = 2_000e6;
    uint64 public constant FILL_FROM = 1_460e6;
    /// @notice Our amounts are `FILL_FROM` plus a random number below this. FHE needs a power of two (about 537 USD).
    uint64 public constant FILL_SPREAD = 2 ** 29;
    /// @notice Our limits are this level plus a random number from 0 to 3, drawn while encrypted.
    uint8 public constant FILL_LEVEL = 4;
    uint32 public constant SALE_SECONDS = 90;
    uint256 public constant PAID_PER_WALLET = 2;
    /// @notice What `trade` spends on the token before it sells what it got. Whole test USD.
    uint256 public constant TRADE_USD = 2_500;
    /// @dev Enough test USD in each of our accounts for about a thousand raises.
    uint256 private constant FILLER_FUNDS = 1_800_000e6;

    address public immutable owner;
    IPortal public immutable portal;
    address public immutable factory;
    address public immutable quoteAdapter;
    address public immutable vaultFactory;
    IGuestRouter public immutable router;
    ITestUsd public immutable usd;
    IGuestCUsd public immutable cUsd;
    uint256 public immutable dailyLimit;
    uint256 private immutable _rate;

    /// @notice Our two accounts. Each is a contract that can only contribute to raises made here.
    GuestPriceFiller[2] public fillers;
    /// @notice Who started a raise. Zero for a raise that was not made here.
    mapping(address raise => address guest) public guestOf;
    /// @notice Whether `trade` has run for a raise.
    mapping(address raise => bool) public traded;
    mapping(uint256 day => uint256) public paidOn;
    mapping(uint256 day => mapping(address guest => uint256)) public paidFor;

    event GuestRaiseStarted(address indexed guest, address indexed raise);
    event GuestRaiseTraded(address indexed raise, address indexed token);

    error TestnetOnly();
    error NotAllowed();
    error WalletLimit();
    error DailyLimit();
    error Empty();
    error WrongFee(uint256 fee);
    error SendFailed();
    error NotLaunched();
    error AlreadyTraded();

    /// @param owner_ Who may take the test BNB back. Named here, because the deployment goes through a public factory that
    ///        gives the same address whoever sends it.
    constructor(
        address owner_,
        address portal_,
        address factory_,
        address quoteAdapter_,
        address vaultFactory_,
        address router_,
        CoprocessorConfig memory fheConfig,
        uint256 dailyLimit_
    ) payable {
        if (block.chainid != 97) revert TestnetOnly();
        owner = owner_;
        portal = IPortal(portal_);
        factory = factory_;
        quoteAdapter = quoteAdapter_;
        vaultFactory = vaultFactory_;
        router = IGuestRouter(router_);
        dailyLimit = dailyLimit_;
        usd = ITestUsd(IGuestAdapter(quoteAdapter_).underlyingToken());
        cUsd = IGuestCUsd(IGuestAdapter(quoteAdapter_).confidentialQuoteToken());
        _rate = cUsd.rate();
        usd.approve(address(cUsd), type(uint256).max);
        usd.approve(router_, type(uint256).max);
        for (uint256 i; i < 2; ++i) {
            fillers[i] = new GuestPriceFiller(cUsd, fheConfig, FILL_FROM, FILL_SPREAD, FILL_LEVEL);
            _giveCUsd(address(fillers[i]), FILLER_FUNDS);
        }
    }

    receive() external payable {}

    /// @notice Creates a raise that is open for `SALE_SECONDS`, with two wallets in it.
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

    /// @notice Buys the launched token with test USD and sells it again, once per raise. The trading tax goes to the
    ///         raise's vault, where every wallet that bought in the raise can claim its part.
    function trade(address raise) external {
        if (guestOf[raise] == address(0)) revert NotAllowed();
        if (traded[raise]) revert AlreadyTraded();
        address token = IGuestPriceLauncher(raise).launchedToken();
        if (token == address(0)) revert NotLaunched();
        traded[raise] = true;

        uint256 spend = TRADE_USD * 1e6 * _rate;
        usd.mint(address(this), spend);
        _swap(address(usd), token, spend);
        uint256 bought = IERC20(token).balanceOf(address(this));
        IERC20(token).approve(address(router), bought);
        _swap(token, address(usd), bought);
        emit GuestRaiseTraded(raise, token);
    }

    function withdraw(address payable to) external {
        if (msg.sender != owner) revert NotAllowed();
        (bool ok,) = to.call{value: address(this).balance}("");
        if (!ok) revert SendFailed();
    }

    /// @dev Test money against our own test token, so any price will do.
    function _swap(address from, address to, uint256 amount) private {
        address[] memory path = new address[](2);
        path[0] = from;
        path[1] = to;
        router.swapExactTokensForTokensSupportingFeeOnTransferTokens(amount, 0, path, address(this), block.timestamp);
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
            minContributors: 2
        });
    }

    function _giveCUsd(address to, uint256 units) private {
        usd.mint(address(this), units * _rate);
        cUsd.wrap(to, units * _rate);
    }
}

/// @notice One of our two accounts in a guest raise. The chain draws its amount and its price limit at random while they
///         are encrypted, and this contract has no function that opens them or shares them.
contract GuestPriceFiller {
    address private immutable _guests;
    IGuestCUsd private immutable _cUsd;
    uint64 private immutable _from;
    uint64 private immutable _spread;
    uint8 private immutable _level;

    constructor(IGuestCUsd cUsd, CoprocessorConfig memory fheConfig, uint64 from, uint64 spread, uint8 level) {
        FHE.setCoprocessor(fheConfig);
        _guests = msg.sender;
        _cUsd = cUsd;
        _from = from;
        _spread = spread;
        _level = level;
    }

    function fill(address raise) external {
        if (msg.sender != _guests) revert GuestPriceRaise.NotAllowed();
        euint8 limit = FHE.add(FHE.randEuint8(4), _level);
        FHE.allowTransient(limit, raise);
        // Without a proof the raise takes a value this account made on chain itself, and refuses anybody else's.
        IGuestPriceLauncher(raise).setMaxPrice(externalEuint8.wrap(euint8.unwrap(limit)), "");

        euint64 amount = FHE.add(FHE.randEuint64(_spread), _from);
        FHE.allowTransient(amount, address(_cUsd));
        _cUsd.confidentialTransferAndCall(raise, amount, "");
    }
}
