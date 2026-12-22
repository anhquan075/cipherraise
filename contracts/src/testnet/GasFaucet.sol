// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

/// @title GasFaucet
/// @notice Sends a visitor enough test BNB to try a raise, once per wallet. It is a testnet helper and no part of a raise.
/// @dev The site's server holds the operator key. That key can only call `drip`, so if it leaks, the daily limit is the
/// most that can leave in a day. The test BNB sits here, and only the owner can take it out or replace the operator.
contract GasFaucet {
    uint256 public constant AMOUNT = 0.002 ether;

    address public immutable owner;
    uint256 public immutable dailyLimit;
    address public operator;

    mapping(address wallet => bool) public claimed;
    mapping(uint256 day => uint256) public sentOn;

    event Dripped(address indexed to);
    event OperatorSet(address indexed operator);

    error TestnetOnly();
    error NotAllowed();
    error AlreadyClaimed();
    error HasEnough();
    error DailyLimit();
    error SendFailed();

    constructor(uint256 dailyLimit_) payable {
        if (block.chainid != 97) revert TestnetOnly();
        owner = msg.sender;
        dailyLimit = dailyLimit_;
    }

    receive() external payable {}

    function drip(address payable to) external {
        if (msg.sender != operator) revert NotAllowed();
        if (claimed[to]) revert AlreadyClaimed();
        if (to.balance >= AMOUNT) revert HasEnough();
        uint256 day = block.timestamp / 1 days;
        if (sentOn[day] >= dailyLimit) revert DailyLimit();
        claimed[to] = true;
        ++sentOn[day];
        emit Dripped(to);
        _send(to, AMOUNT);
    }

    function setOperator(address operator_) external {
        if (msg.sender != owner) revert NotAllowed();
        operator = operator_;
        emit OperatorSet(operator_);
    }

    function withdraw(address payable to) external {
        if (msg.sender != owner) revert NotAllowed();
        _send(to, address(this).balance);
    }

    function _send(address payable to, uint256 value) private {
        (bool ok,) = to.call{value: value}("");
        if (!ok) revert SendFailed();
    }
}
