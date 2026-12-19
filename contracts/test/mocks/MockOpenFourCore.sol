// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {MockERC20} from "./MockERC20.sol";
import {OpenFourCreateArgs} from "src/adapters/OpenFourCrowdLauncher.sol";

/// @notice Stand-in for OpenFour's `Core`, to test the launcher without a fork. It checks the signature the way
///         OpenFour's toolkit signs (`signMessage(keccak256(solidityPacked("createOpenFourToken", chainId, caller,
///         keccak256(createArgs))))`) and sells tokens on a flat price with a 1% fee. It is a test double, not a
///         copy of OpenFour's curve.
contract MockOpenFourCore {
    address public signer;
    uint256 public buyCapOverride; // 0 = no override; else the most quote a buy may take

    struct Info {
        address creator;
        address quote;
        uint256 raiseLeft;
    }

    mapping(address token => Info) public infos;
    mapping(uint256 requestId => bool used) public usedRequest;

    uint256 public constant TOKENS_PER_QUOTE = 1000;

    error BadSignature();
    error RequestUsed();
    error UnknownToken();

    constructor(address signer_) {
        signer = signer_;
    }

    function setBuyCapOverride(uint256 cap) external {
        buyCapOverride = cap;
    }

    function createToken(bytes calldata createArgs, bytes calldata signature) external payable returns (address) {
        bytes32 digest = keccak256(abi.encodePacked("createOpenFourToken", block.chainid, msg.sender, keccak256(createArgs)));
        address recovered = ECDSA.recover(MessageHashUtils.toEthSignedMessageHash(digest), signature);
        if (recovered != signer) revert BadSignature();

        OpenFourCreateArgs memory a = abi.decode(createArgs, (OpenFourCreateArgs));
        if (usedRequest[a.requestId]) revert RequestUsed();
        usedRequest[a.requestId] = true;

        MockERC20 token = new MockERC20(a.initParams.name, a.initParams.symbol);
        infos[address(token)] =
            Info({creator: msg.sender, quote: a.initParams.quoteAsset, raiseLeft: a.initParams.raiseAmount});
        return address(token);
    }

    function buyByBudget(address token, uint256 maxPay, uint256 minOut, uint256, bytes calldata) external payable {
        Info storage i = infos[token];
        if (i.quote == address(0)) revert UnknownToken();
        uint256 spend = maxPay;
        uint256 curveCap = (i.raiseLeft * 100) / 99;
        if (spend > curveCap) spend = curveCap;
        if (buyCapOverride != 0 && spend > buyCapOverride) spend = buyCapOverride;
        uint256 net = (spend * 99) / 100;
        i.raiseLeft -= net;
        uint256 out = net * TOKENS_PER_QUOTE;
        require(out >= minOut, "slippage");
        IERC20(i.quote).transferFrom(msg.sender, address(this), spend);
        MockERC20(token).mint(msg.sender, out);
    }
}
