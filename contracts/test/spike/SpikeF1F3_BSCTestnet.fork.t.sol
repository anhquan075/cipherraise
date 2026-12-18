// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test, console2} from "forge-std/Test.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {IPortal} from "src/flap/IPortal.sol";
import {LaunchVaultAddresses} from "src/flap/LaunchVaultAddresses.sol";
import {SpikeLauncher, SpikeLauncherFactory, SpikeLaunchConfig, SpikeTaxTokenWrapper} from "./SpikeF1F3Launchers.sol";

interface IRouterV2 {
    function swapExactETHForTokensSupportingFeeOnTransferTokens(
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external payable;
}

interface IProxyAdminOwner {
    function owner() external view returns (address);
}

contract SpikeF1F3_BSCTestnet_ForkTest is Test {
    address constant PORTAL = 0x000042108465206185A077Edc3F3fd2b49060000;
    address constant PORTAL_PROXY_ADMIN = 0x0000Ed588dfc01749C20bA69b5f8c77d706E0000;
    address constant TOKEN_IMPL = 0x7777c57ff7dc441c1715b2e36fa581c48B782222;
    address constant GUARDIAN_97 = 0x00004d58290854c5E9880F4b5B1993c6Ad8b0000;

    address creator = address(uint160(0xC0DE0001));
    address alice = address(uint160(0xC0DE0002));
    address bob = address(uint160(0xC0DE0003));

    IPortal portal = IPortal(PORTAL);
    uint256 saltCounter;

    function setUp() public {
        string memory rpc = vm.envOr("BSC_TESTNET_RPC_URL", string("https://bsc-testnet-rpc.publicnode.com"));
        vm.createSelectFork(rpc);
        require(block.chainid == 97, "expected BSC testnet 97");
        require(PORTAL == LaunchVaultAddresses.hub(), "hub mismatch");
        require(GUARDIAN_97 == LaunchVaultAddresses.guardian(), "guardian mismatch");

        vm.deal(creator, 50 ether);
        vm.deal(alice, 50 ether);
        vm.deal(bob, 50 ether);
    }

    function _mineSalt(bytes32 seed) internal returns (bytes32 salt) {
        uint256 start = ++saltCounter << 128;
        for (uint256 i = start;; ++i) {
            assembly ("memory-safe") {
                mstore(0x00, seed)
                mstore(0x20, i)
                salt := keccak256(0x00, 0x40)
            }
            if (uint16(uint160(Clones.predictDeterministicAddress(TOKEN_IMPL, salt, PORTAL))) == 0x7777) {
                return salt;
            }
        }
    }

    function test_F1_unopenedFactoryBehaviorOnTestnet() public {
        SpikeLauncherFactory factory = new SpikeLauncherFactory(PORTAL, GUARDIAN_97);
        uint256 fee = portal.SALT_LOCK_FEE();
        (bool enabledBefore,) = portal.launcherFactoryMultiplier(address(factory));
        assertFalse(enabledBefore);

        SpikeLaunchConfig memory c = SpikeLaunchConfig({
            name: "Spike Unopened",
            symbol: "SPKU",
            meta: "ipfs://spike",
            salt: _mineSalt("f1-unopened"),
            targetRaise: 3 ether,
            poolToken: 500_000 ether,
            exemptWindow: 0,
            antiFarmerDuration: 1 days
        });

        vm.startPrank(creator);
        try portal.newLauncher{value: fee}(address(factory), abi.encode(c)) returns (address launcherAddr) {
            console2.log("F1 RESULT: Unopened factory ALLOWED newLauncher ->", launcherAddr);
            vm.stopPrank();

            vm.startPrank(alice);
            try SpikeLauncher(payable(launcherAddr)).contributeAndLaunch{value: 3 ether}() {
                console2.log("F1 RESULT: Unopened factory ALSO ALLOWED launchTaxTokenV2!");
                console2.log("Launched token:", SpikeLauncher(payable(launcherAddr)).token());
            } catch (bytes memory launchErr) {
                console2.log("F1 RESULT: Unopened factory REVERTED at launchTaxTokenV2:");
                console2.logBytes(launchErr);
            }
            vm.stopPrank();
        } catch (bytes memory newLauncherErr) {
            vm.stopPrank();
            console2.log("F1 RESULT: Unopened factory REVERTED at Portal.newLauncher:");
            console2.logBytes(newLauncherErr);
        }
    }

    function test_F1_measureCreationFloor_50pct_and_80pct() public {
        SpikeLauncherFactory factory = new SpikeLauncherFactory(PORTAL, GUARDIAN_97);
        address admin = IProxyAdminOwner(PORTAL_PROXY_ADMIN).owner();
        vm.startPrank(admin);
        portal.setLauncherFactoryMultiplier(address(factory), 10_000, true);
        vm.stopPrank();

        // Probe 50% pool share (floor ~$1500 = ~2.5 BNB at $600/BNB)
        uint256[4] memory probes50 = [uint256(2.0 ether), 2.49 ether, 2.5 ether, 2.51 ether];
        for (uint256 i = 0; i < probes50.length; i++) {
            _tryLaunchWithQuote("f1-50", factory, probes50[i], 500_000 ether, "50%");
        }

        // Probe 80% pool share (floor ~$937.50 = ~1.5625 BNB at $600/BNB)
        uint256[4] memory probes80 = [uint256(1.5 ether), 1.5625 ether, 1.57 ether, 1.6 ether];
        for (uint256 i = 0; i < probes80.length; i++) {
            _tryLaunchWithQuote("f1-80", factory, probes80[i], 800_000 ether, "80%");
        }
    }

    function _tryLaunchWithQuote(
        bytes32 seed,
        SpikeLauncherFactory factory,
        uint256 quoteAmt,
        uint256 poolTok,
        string memory label
    ) internal {
        uint256 fee = portal.SALT_LOCK_FEE();
        SpikeLaunchConfig memory c = SpikeLaunchConfig({
            name: "Floor Probe",
            symbol: "FLR",
            meta: "ipfs://spike",
            salt: _mineSalt(keccak256(abi.encode(seed, quoteAmt))),
            targetRaise: quoteAmt,
            poolToken: poolTok,
            exemptWindow: 0,
            antiFarmerDuration: 1 days
        });
        vm.startPrank(creator);
        address launcherAddr = portal.newLauncher{value: fee}(address(factory), abi.encode(c));
        vm.stopPrank();

        vm.startPrank(alice);
        try SpikeLauncher(payable(launcherAddr)).contributeAndLaunch{value: quoteAmt}() {
            console2.log(label, "PASS quoteWei:", quoteAmt);
        } catch (bytes memory err) {
            console2.log(label, "FAIL quoteWei:", quoteAmt);
            console2.logBytes(err);
        }
        vm.stopPrank();
    }

    function test_F3_taxTokenPlainTransfersAndERC7984WrapperAfterExemptWindow() public {
        SpikeLauncherFactory factory = new SpikeLauncherFactory(PORTAL, GUARDIAN_97);
        address admin = IProxyAdminOwner(PORTAL_PROXY_ADMIN).owner();
        vm.startPrank(admin);
        portal.setLauncherFactoryMultiplier(address(factory), 10_000, true);
        vm.stopPrank();

        uint256 fee = portal.SALT_LOCK_FEE();
        SpikeLaunchConfig memory c = SpikeLaunchConfig({
            name: "Tax Wrapper Probe",
            symbol: "TWPR",
            meta: "ipfs://spike-f3",
            salt: _mineSalt("f3-tax-probe"),
            targetRaise: 3 ether,
            poolToken: 500_000 ether,
            exemptWindow: 0,
            antiFarmerDuration: 1 days
        });

        vm.startPrank(creator);
        SpikeLauncher launcher = SpikeLauncher(payable(portal.newLauncher{value: fee}(address(factory), abi.encode(c))));
        vm.stopPrank();

        vm.startPrank(alice);
        launcher.contributeAndLaunch{value: 3 ether}();
        vm.stopPrank();

        address tok = launcher.token();
        assertEq(uint16(uint160(tok)), 0x7777);

        // 1) Immediate post-launch transfer out (inside antiFarmerDuration, zero exemptWindow)
        uint256 testAmt = 100_000 ether;
        launcher.transferTokenOut(alice, testAmt);
        uint256 aliceImmediate = IERC20(tok).balanceOf(alice);
        console2.log("F3 Immediate launcher->alice sent:", testAmt, "received:", aliceImmediate);

        // 2) Warp 7 days past antiFarmerDuration (1 day)
        vm.warp(block.timestamp + 7 days);

        // 3) Plain wallet-to-wallet transfer alice -> bob (10,000 tokens)
        uint256 p2pAmt = 10_000 ether;
        vm.startPrank(alice);
        IERC20(tok).transfer(bob, p2pAmt);
        vm.stopPrank();
        uint256 bobBal = IERC20(tok).balanceOf(bob);
        console2.log("F3 Post-warp P2P sent:", p2pAmt, "bob received:", bobBal);

        // 4) Wrap into real OpenZeppelin ERC7984ERC20Wrapper (with Chain 97 Zama coprocessor)
        SpikeTaxTokenWrapper wrapper = new SpikeTaxTokenWrapper(IERC20(tok));
        uint256 wrapAmt = 50_000 ether;
        vm.startPrank(alice);
        IERC20(tok).approve(address(wrapper), wrapAmt);
        wrapper.wrap(alice, wrapAmt);
        vm.stopPrank();

        uint256 wrapperBal = IERC20(tok).balanceOf(address(wrapper));
        console2.log("F3 Post-warp Wrap sent:", wrapAmt, "wrapper received:", wrapperBal);
        console2.log("F3 Wrapper rate():", wrapper.rate());

        // 5) Positive control: V2 swap buy triggers tax (confirming tax token is truly active)
        address trader = address(uint160(0xBEEF9999));
        vm.deal(trader, 5 ether);
        address[] memory path = new address[](2);
        path[0] = 0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd; // BSC Testnet WBNB
        path[1] = tok;
        vm.startPrank(trader);
        IRouterV2(0xc9D63ddCB9549578057EAB6A83a543DdFEE2b8c3)
            .swapExactETHForTokensSupportingFeeOnTransferTokens{value: 0.1 ether}(0, path, trader, block.timestamp + 600);
        vm.stopPrank();
        console2.log("F3 Control V2 swap trader balance:", IERC20(tok).balanceOf(trader));

        assertEq(aliceImmediate, testAmt, "launcher->alice charged tax!");
        assertEq(bobBal, p2pAmt, "plain P2P transfer charged tax!");
        assertEq(wrapperBal, wrapAmt, "wrapper suffered fee-on-transfer!");
    }
}
