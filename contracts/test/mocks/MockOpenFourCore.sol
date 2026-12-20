// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {MockERC20} from "./MockERC20.sol";
import {OpenFourCreateArgs} from "src/adapters/OpenFourCrowdLauncher.sol";

/// @notice Stand-in for OpenFour's `Core`, to test the launcher without a fork. It checks the signature the way
///         OpenFour's toolkit signs (`signMessage(keccak256(solidityPacked("createOpenFourToken", chainId, caller,
///         keccak256(createArgs))))`) and models what the real fork `Core` was measured to do on a buy:
///         - a budget whose 99% (after the 1% fee) covers the raise still owed sells the curve out: the buyer gets
///           every unsold sale token, exactly the raise still owed is spent, the rest of the budget is handed back,
///           and the token counts as migrated;
///         - a smaller budget spends all of itself and buys a pro rata part of the sale amount.
///         It is a test double, not a copy of OpenFour's curve.
contract MockOpenFourCore {
    address public signer;
    uint256 public buyCapOverride; // 0 = no override; else the most quote a buy may take
    uint256 public mintOnCreate; // tokens minted to the creator at creation (models tokens reaching it before the buy)

    struct Info {
        address creator;
        address quote;
        uint256 raiseAmount;
        uint256 raiseLeft;
        uint256 saleAmount;
        uint256 saleLeft;
        bool migrated;
    }

    mapping(address token => Info) public infos;
    mapping(uint256 requestId => bool used) public usedRequest;

    uint256 public constant FEE_BPS = 100;

    error BadSignature();
    error RequestUsed();
    error UnknownToken();
    error AlreadyMigrated();

    constructor(address signer_) {
        signer = signer_;
    }

    function setBuyCapOverride(uint256 cap) external {
        buyCapOverride = cap;
    }

    function setMintOnCreate(uint256 amount) external {
        mintOnCreate = amount;
    }

    function createToken(bytes calldata createArgs, bytes calldata signature) external payable returns (address) {
        bytes32 digest = keccak256(abi.encodePacked("createOpenFourToken", block.chainid, msg.sender, keccak256(createArgs)));
        address recovered = ECDSA.recover(MessageHashUtils.toEthSignedMessageHash(digest), signature);
        if (recovered != signer) revert BadSignature();

        OpenFourCreateArgs memory a = abi.decode(createArgs, (OpenFourCreateArgs));
        if (usedRequest[a.requestId]) revert RequestUsed();
        usedRequest[a.requestId] = true;

        MockERC20 token = new MockERC20(a.initParams.name, a.initParams.symbol);
        infos[address(token)] = Info({
            creator: msg.sender,
            quote: a.initParams.quoteAsset,
            raiseAmount: a.initParams.raiseAmount,
            raiseLeft: a.initParams.raiseAmount,
            saleAmount: a.initParams.saleAmount,
            saleLeft: a.initParams.saleAmount,
            migrated: false
        });
        if (mintOnCreate != 0) token.mint(msg.sender, mintOnCreate);
        return address(token);
    }

    function buyByBudget(address token, uint256 maxPay, uint256 minOut, uint256, bytes calldata) external payable {
        Info storage i = infos[token];
        if (i.quote == address(0)) revert UnknownToken();
        if (i.migrated) revert AlreadyMigrated();
        uint256 budget = maxPay;
        if (buyCapOverride != 0 && budget > buyCapOverride) budget = buyCapOverride;

        // Pull the whole budget, as the real Core does, and hand back what the buy does not need.
        IERC20(i.quote).transferFrom(msg.sender, address(this), budget);
        uint256 net = (budget * (10_000 - FEE_BPS)) / 10_000;
        uint256 spend;
        uint256 out;
        if (net >= i.raiseLeft) {
            spend = i.raiseLeft;
            out = i.saleLeft;
            i.raiseLeft = 0;
            i.saleLeft = 0;
            i.migrated = true;
        } else {
            spend = budget;
            out = (net * i.saleAmount) / i.raiseAmount;
            i.raiseLeft -= net;
            i.saleLeft -= out;
        }
        require(out >= minOut, "slippage");
        if (budget > spend) IERC20(i.quote).transfer(msg.sender, budget - spend);
        MockERC20(token).mint(msg.sender, out);
    }
}
