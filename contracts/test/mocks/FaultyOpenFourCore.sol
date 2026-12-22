// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {OpenFourCreateArgs} from "src/adapters/OpenFourCrowdLauncher.sol";

/// @notice A venue that misbehaves on request: it sells only part of what the budget should buy, or mints tokens to the
///         creator before the buy. Used only for those failures; every other OpenFour test runs on the real Core.
contract FaultyOpenFourCore {
    address public immutable signer;
    uint256 public buyCapOverride;
    uint256 public mintOnCreate;
    OpenFourCreateArgs internal _args;

    constructor(address signer_) {
        signer = signer_;
    }

    function setBuyCapOverride(uint256 cap) external {
        buyCapOverride = cap;
    }

    function setMintOnCreate(uint256 amount) external {
        mintOnCreate = amount;
    }

    function createToken(bytes calldata createArgs, bytes calldata) external payable returns (address) {
        OpenFourCreateArgs memory a = abi.decode(createArgs, (OpenFourCreateArgs));
        _args = a;
        FaultyToken token = new FaultyToken(a.initParams.name, a.initParams.symbol);
        if (mintOnCreate != 0) token.mint(msg.sender, mintOnCreate);
        return address(token);
    }

    /// @dev Takes at most `buyCapOverride`, keeps a 1% fee and hands out a pro rata part of the sale.
    function buyByBudget(address token, uint256 maxPay, uint256, uint256, bytes calldata) external payable {
        uint256 budget = maxPay > buyCapOverride ? buyCapOverride : maxPay;
        IERC20(_args.initParams.quoteAsset).transferFrom(msg.sender, address(this), budget);
        FaultyToken(token)
            .mint(msg.sender, ((budget * 99) / 100) * _args.initParams.saleAmount / _args.initParams.raiseAmount);
    }
}

contract FaultyToken is ERC20 {
    constructor(string memory name_, string memory symbol_) ERC20(name_, symbol_) {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
