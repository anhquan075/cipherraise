// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FlapLaunchForkBase} from "./FlapLaunchForkBase.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IPortal} from "src/flap/IPortal.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialCrowdLauncherFactory} from "src/ConfidentialCrowdLauncherFactory.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {Erc20QuoteAdapter} from "src/quote/Erc20QuoteAdapter.sol";

interface ITestUsd is IERC20 {
    function mint(address to, uint256 amount) external;
}

contract FlapLaunchBSCTestnetForkTest is FlapLaunchForkBase {
    function setUp() public override {
        FhevmChain memory chain = getFhevmChain("bnb_smart_chain_testnet");
        chain.rpcUrl = vm.envOr("BSC_TESTNET_RPC_URL", string("https://bsc-testnet-rpc.publicnode.com"));
        _setUpFork(chain, 97, 0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd, 0xc9D63ddCB9549578057EAB6A83a543DdFEE2b8c3);
    }

    function _demoLauncher(address adapter, uint64 minimum, uint64 cap, uint64 limit)
        internal
        returns (ConfidentialCrowdLauncher)
    {
        // Unlike the shared fork fixture, this factory has no Portal multiplier entry.
        address[] memory adapters = new address[](1);
        adapters[0] = adapter;
        ConfidentialCrowdLauncherFactory demo = new ConfidentialCrowdLauncherFactory(
            hub, guardian, address(vaultFactory), address(shareDeployer), fheConfig, adapters
        );
        (bool enabled,) = IPortal(hub).launcherFactoryMultiplier(address(demo));
        assertFalse(enabled);
        RaiseConfig memory cfg = RaiseConfig({
            name: "CipherRaiseToken",
            symbol: "CIPHER",
            meta: "ipfs://cipherraise-raise",
            salt: _mineSalt("demo"),
            minRaise: minimum,
            hardCap: cap,
            walletCap: limit,
            saleDuration: 300,
            quoteAdapter: adapter,
            vaultFactory: address(vaultFactory),
            auditor: address(0),
            creatorBps: 0,
            vestingDuration: 0,
            minContributors: 0
        });
        uint256 fee = IPortal(hub).SALT_LOCK_FEE();
        vm.prank(creator);
        address addr = IPortal(hub).newLauncher{value: fee, gas: 1_800_000}(address(demo), abi.encode(cfg));
        acl.cleanTransientStorage();
        return ConfidentialCrowdLauncher(payable(addr));
    }

    function _assertDemoLaunch(ConfidentialCrowdLauncher launcher) internal {
        _assertDemoLaunch(launcher, launcher.minRaise());
    }

    function _assertDemoLaunch(ConfidentialCrowdLauncher launcher, uint64 total) internal {
        _finalizeUnwrapAndLaunch(launcher, total);
        assertLt(lastLaunchGas, 12_000_000);
        assertEq(uint16(uint160(launcher.launchedToken())), 0x7777);
        assertGt(launcher.launchedPool().code.length, 0);
        assertGt(launcher.taxVault().code.length, 0);
    }

    function test_demoNativeAtMinimum() public {
        ConfidentialCrowdLauncher launcher = _demoLauncher(address(nativeAdapter), 3_500_000, 10e6, 5e6);
        _wrapAndContribute(alice, launcher, 2 ether);
        _wrapAndContribute(bob, launcher, 1.5 ether);
        _assertDemoLaunch(launcher);
    }

    function test_demoUsdAtMinimum() public {
        _assertDemoLaunch(_usdRaise(2000e6, 3000e6, 1500e6, 1000 ether));
    }

    /// @dev 100,000 is what fifty full wallets put in, 200,000 is the cap of the open raise.
    function test_demoUsdLargeCrowdTotals() public {
        _assertDemoLaunch(_usdRaise(2000e6, 200_000e6, 100_000e6, 50_000 ether), 100_000e6);
    }

    function test_demoUsdAtOpenRaiseCap() public {
        _assertDemoLaunch(_usdRaise(2000e6, 200_000e6, 100_000e6, 100_000 ether), 200_000e6);
    }

    /// @dev A test USD raise that Alice and Bob each put `each` into.
    function _usdRaise(uint64 minRaise, uint64 hardCap, uint64 walletCap, uint256 each)
        internal
        returns (ConfidentialCrowdLauncher launcher)
    {
        ITestUsd usd = ITestUsd(0x190C989D5665a0e404B444b53CAE9AbCfb600157);
        ConfidentialQuoteToken cUsd = new ConfidentialQuoteToken("Confidential USD", "cUSD", "", usd, fheConfig);
        Erc20QuoteAdapter adapter = new Erc20QuoteAdapter(address(usd), address(cUsd));
        vm.prank(guardian);
        vaultFactory.setQuoteAdapter(address(adapter), true);
        launcher = _demoLauncher(address(adapter), minRaise, hardCap, walletCap);
        address[2] memory wallets = [alice, bob];
        for (uint256 i; i < wallets.length; ++i) {
            vm.startPrank(wallets[i]);
            usd.mint(wallets[i], each);
            usd.approve(address(cUsd), each);
            euint64 wrapped = cUsd.wrap(wallets[i], each);
            cUsd.confidentialTransferAndCall(address(launcher), wrapped, "");
            vm.stopPrank();
            acl.cleanTransientStorage();
        }
    }
}
