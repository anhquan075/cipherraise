// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
import {GasFaucet} from "../../src/testnet/GasFaucet.sol";

contract GasFaucetTest is Test {
    GasFaucet faucet;
    address operator = makeAddr("operator");
    address judge = makeAddr("judge");

    function setUp() public {
        vm.chainId(97);
        faucet = new GasFaucet(3);
        faucet.setOperator(operator);
        vm.deal(address(faucet), 1 ether);
    }

    function _drip(address to) internal {
        vm.prank(operator);
        faucet.drip(payable(to));
    }

    function test_sendsOncePerWallet() public {
        _drip(judge);
        assertEq(judge.balance, faucet.AMOUNT());
        vm.deal(judge, 0);
        vm.expectRevert(GasFaucet.AlreadyClaimed.selector);
        _drip(judge);
    }

    function test_onlyTheOperatorSends() public {
        vm.expectRevert(GasFaucet.NotAllowed.selector);
        faucet.drip(payable(judge));
        vm.prank(judge);
        vm.expectRevert(GasFaucet.NotAllowed.selector);
        faucet.drip(payable(judge));
    }

    function test_refusesAWalletThatHasEnough() public {
        vm.deal(judge, faucet.AMOUNT());
        vm.expectRevert(GasFaucet.HasEnough.selector);
        _drip(judge);
    }

    function test_dailyLimitStopsAStolenKeyAndResetsNextDay() public {
        for (uint160 i = 1; i <= 3; i++) {
            _drip(address(0x1000 + i));
        }
        vm.expectRevert(GasFaucet.DailyLimit.selector);
        _drip(judge);
        vm.warp(block.timestamp + 1 days);
        _drip(judge);
        assertEq(judge.balance, faucet.AMOUNT());
    }

    function test_emptyFaucetReverts() public {
        vm.deal(address(faucet), 0);
        vm.expectRevert(GasFaucet.SendFailed.selector);
        _drip(judge);
        assertFalse(faucet.claimed(judge));
    }

    function test_onlyTheOwnerChangesTheOperatorOrWithdraws() public {
        vm.startPrank(operator);
        vm.expectRevert(GasFaucet.NotAllowed.selector);
        faucet.setOperator(judge);
        vm.expectRevert(GasFaucet.NotAllowed.selector);
        faucet.withdraw(payable(operator));
        vm.stopPrank();
        faucet.withdraw(payable(judge));
        assertEq(judge.balance, 1 ether);
    }

    function test_refusesToDeployOffTestnet() public {
        vm.chainId(56);
        vm.expectRevert(GasFaucet.TestnetOnly.selector);
        new GasFaucet(3);
    }
}
