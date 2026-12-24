// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {console2} from "forge-std/Test.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {SettledFork} from "./SettledFork.sol";
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {VestingWallet} from "@openzeppelin/contracts/finance/VestingWallet.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {Distribution, DistributionTarget} from "src/flap/Distribution.sol";
import {DirectLaunchVaultFactoryBase} from "src/flap/DirectLaunchVaultFactoryBase.sol";
import {IPortalTypes, IPortal} from "src/flap/IPortal.sol";
import {VaultDataSchema, VaultUISchema, LauncherDataSchema} from "src/flap/IVaultSchemas.sol";
import {LaunchVaultAddresses} from "src/flap/LaunchVaultAddresses.sol";
import {LauncherFactoryBase} from "src/flap/LauncherFactoryBase.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialCrowdLauncherFactory} from "src/ConfidentialCrowdLauncherFactory.sol";
import {ShareTokenDeployer} from "src/ShareTokenDeployer.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {NativeQuoteAdapter} from "src/quote/NativeQuoteAdapter.sol";
import {CrowdTaxVault} from "src/vault/CrowdTaxVault.sol";
import {CrowdTaxVaultFactory} from "src/vault/CrowdTaxVaultFactory.sol";
import {IProxyAdminOwner, IZamaACL} from "../unit/BaseUnitTest.sol";

interface IRouterV2Fork {
    function swapExactETHForTokensSupportingFeeOnTransferTokens(
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external payable;

    function swapExactTokensForETHSupportingFeeOnTransferTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external;
}

interface IWBNBDeposit {
    function deposit() external payable;
    function approve(address spender, uint256 amount) external returns (bool);
}

interface ITaxTokenFork {
    function taxProcessor() external view returns (address);
}

interface ITaxProcessorFork {
    function dispatch() external;
}

contract LauncherForkV2Stub is ConfidentialCrowdLauncher {
    function forkV2Marker() external pure returns (uint256) {
        return 2;
    }
}

contract VaultForkV2Stub is CrowdTaxVault {
    function forkVaultV2Marker() external pure returns (uint256) {
        return 2;
    }
}

/// @title FlapLaunchForkBase
/// @notice Shared dual-chain Flap pre-audit fork suite run against live Flap Portal `0x00004210...0000`,
///         real WBNB, and real PancakeSwap V2 Router on BOTH BSC Mainnet (56) and BSC Testnet (97).
abstract contract FlapLaunchForkBase is TestFhevm {
    address internal constant PORTAL_PROXY_ADMIN = 0x0000Ed588dfc01749C20bA69b5f8c77d706E0000;
    address internal constant TOKEN_IMPL = 0x7777c57ff7dc441c1715b2e36fa581c48B782222;
    uint256 internal constant ALICE_PK = 0xA11CE111;
    uint256 internal constant BOB_PK = 0xB0B222;
    uint256 internal constant RATE = 1e12;

    address internal hub;
    address internal guardian;
    address internal wbnb;
    address internal router;

    IZamaACL internal acl;
    CoprocessorConfig internal fheConfig;

    ConfidentialQuoteToken internal cWbnb;
    NativeQuoteAdapter internal nativeAdapter;
    ShareTokenDeployer internal shareDeployer;
    CrowdTaxVaultFactory internal vaultFactory;
    ConfidentialCrowdLauncherFactory internal factory;

    address internal creator = address(0xC0DE0001);
    address internal alice;
    address internal bob;
    address internal carol = address(0xC0DE0003);
    address internal trader = address(0xBEEF0001);
    uint256 internal saltCounter;
    /// Gas used by the last `launch()` call made through `_finalizeUnwrapAndLaunch`.
    uint256 internal lastLaunchGas;

    function _setUpFork(FhevmChain memory chain, uint256 expectedChainId, address wbnbAddr, address routerAddr)
        internal
    {
        fhevm.createSelectFork(chain, SettledFork.select(chain.rpcUrl));
        disableHCULimits();
        require(block.chainid == expectedChainId, "unexpected fork chainid");

        hub = LaunchVaultAddresses.hub();
        guardian = LaunchVaultAddresses.guardian();
        wbnb = wbnbAddr;
        router = routerAddr;

        alice = vm.addr(ALICE_PK);
        bob = vm.addr(BOB_PK);

        acl = IZamaACL(chain.acl);
        fheConfig = CoprocessorConfig({
            ACLAddress: chain.acl, CoprocessorAddress: chain.fhevmExecutor, KMSVerifierAddress: chain.kmsVerifier
        });
        FHE.setCoprocessor(fheConfig);

        cWbnb = new ConfidentialQuoteToken("Confidential WBNB", "cWBNB", "", IERC20(wbnb), fheConfig);
        nativeAdapter = new NativeQuoteAdapter(wbnb, address(cWbnb));
        shareDeployer = new ShareTokenDeployer();

        address[] memory adapters = new address[](1);
        adapters[0] = address(nativeAdapter);

        vaultFactory = new CrowdTaxVaultFactory(hub, guardian, fheConfig, adapters);
        factory = new ConfidentialCrowdLauncherFactory(
            hub, guardian, address(vaultFactory), address(shareDeployer), fheConfig, adapters
        );

        // Open launcher factory on forked live Portal (10,000 bps = 1.0x multiplier, enabled = true)
        address portalAdmin = IProxyAdminOwner(PORTAL_PROXY_ADMIN).owner();
        vm.prank(portalAdmin);
        IPortal(hub).setLauncherFactoryMultiplier(address(factory), 10_000, true);

        vm.deal(creator, 20 ether);
        vm.deal(alice, 20 ether);
        vm.deal(bob, 20 ether);
        vm.deal(carol, 20 ether);
        vm.deal(trader, 30 ether);
    }

    /// @dev What a sealed handle holds. Reads past permissions, for checking results only.
    function _clear(bytes32 handle) internal returns (uint256) {
        return handle == bytes32(0) ? 0 : plaintextOf(euint64.wrap(handle));
    }

    /// @dev A KMS proof for the real value of `handle`. It reverts unless the contract made the handle public.
    function _proof(bytes32 handle) internal returns (bytes memory proof) {
        (, proof) = decryptPublicWithSignatures(euint64.wrap(handle));
    }

    function _mineSalt(bytes32 seed) internal returns (bytes32 salt) {
        uint256 start = ++saltCounter << 128;
        for (uint256 i = start;; ++i) {
            assembly ("memory-safe") {
                mstore(0x00, seed)
                mstore(0x20, i)
                salt := keccak256(0x00, 0x40)
            }
            if (uint16(uint160(Clones.predictDeterministicAddress(TOKEN_IMPL, salt, hub))) == 0x7777) {
                return salt;
            }
        }
    }

    function _createNativeLauncher(bytes32 salt, uint64 minRaise, uint64 hardCap, uint64 walletCap)
        internal
        returns (ConfidentialCrowdLauncher launcher)
    {
        return _createNativeLauncherWithVesting(salt, minRaise, hardCap, walletCap, 0, 0);
    }

    function _createNativeLauncherWithVesting(
        bytes32 salt,
        uint64 minRaise,
        uint64 hardCap,
        uint64 walletCap,
        uint16 creatorBps,
        uint32 vestingDuration
    ) internal returns (ConfidentialCrowdLauncher launcher) {
        RaiseConfig memory cfg = RaiseConfig({
            name: "CipherFork",
            symbol: "CFK",
            meta: "ipfs://cipher-fork",
            salt: salt,
            minRaise: minRaise,
            hardCap: hardCap,
            walletCap: walletCap,
            saleDuration: 1 days,
            quoteAdapter: address(nativeAdapter),
            vaultFactory: address(vaultFactory),
            auditor: address(0),
            creatorBps: creatorBps,
            vestingDuration: vestingDuration,
            minContributors: 0
        });
        uint256 fee = IPortal(hub).SALT_LOCK_FEE();
        vm.prank(creator);
        address addr = IPortal(hub).newLauncher{value: fee}(address(factory), abi.encode(cfg));
        acl.cleanTransientStorage();
        launcher = ConfidentialCrowdLauncher(payable(addr));
    }

    function _wrapAndContribute(address user, ConfidentialCrowdLauncher launcher, uint256 bnbAmount) internal {
        vm.startPrank(user);
        IWBNBDeposit(wbnb).deposit{value: bnbAmount}();
        IWBNBDeposit(wbnb).approve(address(cWbnb), bnbAmount);
        euint64 wrapped = cWbnb.wrap(user, bnbAmount);
        cWbnb.confidentialTransferAndCall(address(launcher), wrapped, "");
        vm.stopPrank();
        acl.cleanTransientStorage();
    }

    function _finalizeUnwrapAndLaunch(ConfidentialCrowdLauncher launcher, uint64 expectedTotal) internal {
        vm.warp(launcher.saleDeadline());
        launcher.close();
        bytes memory closeProof = _proof(euint64.unwrap(launcher.totalRaised()));
        launcher.finalize(expectedTotal, closeProof);

        bytes32 reqId = launcher.unwrapRequestId();
        bytes memory unwrapProof = _proof(reqId);
        ConfidentialQuoteToken(launcher.cQuote()).finalizeUnwrap(reqId, expectedTotal, unwrapProof);
        uint256 before = gasleft();
        launcher.launch();
        lastLaunchGas = before - gasleft();
    }

    function _signLauncherClaim(
        ConfidentialCrowdLauncher launcher,
        uint256 pk,
        address contributor,
        address recipient,
        address relayer,
        uint256 nonce,
        uint256 deadline
    ) internal view returns (bytes memory) {
        bytes32 structHash = keccak256(
            abi.encode(launcher.CLAIM_TO_TYPEHASH(), contributor, recipient, relayer, nonce, deadline)
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", launcher.domainSeparator(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    // 1. Flap pre-audit check: factorySpecVersion (`lf-v1`/`pl-v1`), schemas, description JSON
    function test_fork_specVersionsSchemasAndDescription() public {
        assertEq(factory.factorySpecVersion(), "lf-v1");
        assertEq(vaultFactory.factorySpecVersion(), "pl-v1");

        LauncherDataSchema memory lds = factory.launcherDataSchema();
        assertEq(lds.fields.length, 14);
        assertEq(lds.fields[13].name, "minContributors");

        VaultDataSchema memory vds = vaultFactory.vaultDataSchema();
        assertEq(vds.fields.length, 1);
        assertEq(vds.fields[0].name, "launcher");
        assertTrue(vaultFactory.isQuoteTokenSupported(address(0)));
        assertEq(IPortal(hub).getLauncher(address(0)).launcherFactory, address(0));

        ConfidentialCrowdLauncher launcher =
            _createNativeLauncher(_mineSalt("schema"), 4_000_000, 10_000_000, 5_000_000);
        assertEq(IPortal(hub).getLauncher(address(launcher)).launcherFactory, address(factory));
        string memory desc = launcher.description();
        assertTrue(bytes(desc).length > 0 && bytes(desc).length < 4096);
    }

    // 2. Full Portal launchTaxTokenV2 (0x7777), claimTo, EIP-712 claimToWithSig, & real Pancake V2 tax -> CrowdTaxVault
    function test_fork_fullLaunchClaimEip712AndRealDexTaxIntoVault() public {
        bytes32 salt = _mineSalt("full-launch");
        // 4.0 BNB target (safely clears Flap's ~2.5 BNB 50% floor on both Mainnet 56 and Testnet 97)
        ConfidentialCrowdLauncher launcher = _createNativeLauncher(salt, 3_500_000, 10_000_000, 5_000_000);

        _wrapAndContribute(alice, launcher, 2.5 ether); // 2_500_000 units (62.5%)
        _wrapAndContribute(bob, launcher, 1.5 ether); // 1_500_000 units (37.5%)
        _finalizeUnwrapAndLaunch(launcher, 4_000_000);

        address token = launcher.launchedToken();
        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));
        assertEq(uint16(uint160(token)), 0x7777, "token must end in 0x7777");
        assertTrue(launcher.launchedPool() != address(0), "real V2 pool missing");
        assertTrue(address(vault) != address(0), "CrowdTaxVault missing");
        assertEq(launcher.reservedUnits(), 500_000_000e6);

        // Self-directed claimTo
        address aliceDest = address(0xA1CE01);
        vm.prank(alice);
        launcher.claimTo(aliceDest);
        acl.cleanTransientStorage();

        ConfidentialQuoteToken cToken = ConfidentialQuoteToken(launcher.shareToken());
        assertEq(_clear(euint64.unwrap(cToken.confidentialBalanceOf(aliceDest))), 312_500_000e6);

        // EIP-712 claimToWithSig: the signature names carol as the only relayer, and she gets no tip.
        address bobDest = address(0xB0B01);
        address attacker = address(0xBAD999);
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sigB = _signLauncherClaim(launcher, BOB_PK, bob, bobDest, carol, 0, deadline);

        vm.prank(attacker);
        vm.expectRevert(ConfidentialCrowdLauncher.UnauthorizedRelayer.selector);
        launcher.claimToWithSig(bob, bobDest, carol, deadline, sigB);

        vm.prank(attacker);
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidSignature.selector);
        launcher.claimToWithSig(bob, attacker, attacker, deadline, sigB);

        vm.prank(carol);
        launcher.claimToWithSig(bob, bobDest, carol, deadline, sigB);
        acl.cleanTransientStorage();

        // Bob's whole share goes to the destination: 37.5% of 500_000_000e6.
        assertEq(_clear(euint64.unwrap(cToken.confidentialBalanceOf(bobDest))), 187_500_000e6);

        vm.prank(carol);
        vm.expectRevert(ConfidentialCrowdLauncher.InvalidSignature.selector);
        launcher.claimToWithSig(bob, bobDest, carol, deadline, sigB);

        _exerciseSwapsDispatchAndTaxClaim(token, vault, aliceDest);
    }

    function _exerciseSwapsDispatchAndTaxClaim(address token, CrowdTaxVault vault, address aliceDest) internal {
        // Real PancakeSwap V2 buy & sell swaps -> Flap TaxProcessorV2 swaps accumulated tax tokens
        // once volume clears the internal swap-back threshold and dispatches native BNB/WBNB into CrowdTaxVault.
        address[] memory buyPath = new address[](2);
        buyPath[0] = wbnb;
        buyPath[1] = token;
        address[] memory sellPath = new address[](2);
        sellPath[0] = token;
        sellPath[1] = wbnb;

        vm.startPrank(trader);
        IRouterV2Fork(router).swapExactETHForTokensSupportingFeeOnTransferTokens{value: 5 ether}(
            0, buyPath, trader, block.timestamp + 600
        );
        vm.warp(block.timestamp + 2 days);
        uint256 bought1 = IERC20(token).balanceOf(trader);
        require(bought1 > 0, "trader received 0");
        IERC20(token).approve(router, type(uint256).max);
        IRouterV2Fork(router)
            .swapExactTokensForETHSupportingFeeOnTransferTokens(
                (bought1 * 8) / 10, 0, sellPath, trader, block.timestamp + 600
            );

        IRouterV2Fork(router).swapExactETHForTokensSupportingFeeOnTransferTokens{value: 3 ether}(
            0, buyPath, trader, block.timestamp + 600
        );
        uint256 rem2 = IERC20(token).balanceOf(trader);
        IRouterV2Fork(router)
            .swapExactTokensForETHSupportingFeeOnTransferTokens(
                (rem2 * 8) / 10, 0, sellPath, trader, block.timestamp + 600
            );
        vm.stopPrank();

        address taxProc = ITaxTokenFork(token).taxProcessor();
        assertTrue(taxProc != address(0), "taxProcessor missing");
        ITaxProcessorFork(taxProc).dispatch();

        uint256 vaultRawQuote = address(vault).balance + IERC20(wbnb).balanceOf(address(vault));
        console2.log("Fork Chain ID:", block.chainid, "TaxVault native+WBNB balance:", vaultRawQuote);
        assertGt(vaultRawQuote, 0, "CrowdTaxVault must receive real BNB/WBNB tax from V2 swaps");

        vault.syncRevenue();
        assertGt(vault.totalRevenueSynced(), 0, "CrowdTaxVault must wrap BNB/WBNB tax to cWBNB");

        vm.prank(alice);
        vault.claimTo(aliceDest);
        acl.cleanTransientStorage();
        uint256 aliceTax = _clear(euint64.unwrap(cWbnb.confidentialBalanceOf(aliceDest)));
        console2.log("Alice encrypted cWBNB dividend claimed (units):", aliceTax);
        assertGt(aliceTax, 0, "Alice must receive encrypted tax dividends");
    }

    // 3. Vault Factory rejects stranger launcher invocations
    function test_fork_strangerLauncherRejectedByVaultFactory() public {
        ConfidentialCrowdLauncher launcher =
            _createNativeLauncher(_mineSalt("stranger"), 3_500_000, 10_000_000, 5_000_000);

        IPortalTypes.CreateTaxTokenParams memory p;
        p.quoteToken = address(0);
        p.feeConfigs = new IPortalTypes.FeeConfig[](1);
        p.feeConfigs[0] = IPortalTypes.FeeConfig({
            feeType: IPortalTypes.FeeSlotType.VAULT,
            bps: 8000,
            configData: abi.encode(
                IPortalTypes.FeeConfigVault({
                    vaultFactory: address(vaultFactory), vaultData: abi.encode(address(launcher))
                })
            )
        });
        Distribution memory dist = Distribution({
            target: DistributionTarget.EXPLICIT, strategy: address(launcher), amount: 500_000_000 ether, configData: ""
        });

        vm.prank(hub);
        vm.expectRevert(
            abi.encodeWithSelector(CrowdTaxVaultFactory.UnauthorizedLauncher.selector, bob, address(launcher))
        );
        vaultFactory.newVault(address(0x9999), bob, 0, abi.encode(p, dist));
    }

    // 4. 24-hour abortLaunch on live fork refunds contributors completely
    function test_fork_abortLaunchAfter24hRefundsContributors() public {
        ConfidentialCrowdLauncher launcher = _createNativeLauncher(_mineSalt("abort"), 3_500_000, 10_000_000, 5_000_000);
        _wrapAndContribute(alice, launcher, 2.5 ether);
        _wrapAndContribute(bob, launcher, 1.5 ether);

        vm.warp(launcher.saleDeadline());
        launcher.close();
        bytes memory closeProof = _proof(euint64.unwrap(launcher.totalRaised()));
        launcher.finalize(4_000_000, closeProof);
        bytes32 reqId = launcher.unwrapRequestId();
        bytes memory unwrapProof = _proof(reqId);
        cWbnb.finalizeUnwrap(reqId, 4_000_000, unwrapProof);

        vm.warp(launcher.finalizedAt() + 24 hours);
        vm.prank(carol);
        launcher.abortLaunch();

        vm.prank(alice);
        launcher.refund();
        acl.cleanTransientStorage();

        vm.prank(bob);
        launcher.refund();
        acl.cleanTransientStorage();

        assertEq(_clear(euint64.unwrap(cWbnb.confidentialBalanceOf(alice))), 2_500_000);
        assertEq(_clear(euint64.unwrap(cWbnb.confidentialBalanceOf(bob))), 1_500_000);
    }

    // 5. Real chain Flap Guardian Beacon upgrades preserve both Launcher & CrowdTaxVault state
    function test_fork_guardianBeaconUpgradesPreserveLauncherAndVaultState() public {
        ConfidentialCrowdLauncher launcher =
            _createNativeLauncher(_mineSalt("upgrade"), 3_500_000, 10_000_000, 5_000_000);
        _wrapAndContribute(alice, launcher, 4 ether);
        _finalizeUnwrapAndLaunch(launcher, 4_000_000);

        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));
        address tokenBefore = launcher.launchedToken();

        LauncherForkV2Stub launcherV2 = new LauncherForkV2Stub();
        VaultForkV2Stub vaultV2 = new VaultForkV2Stub();

        // Non-guardian reverts on both factories
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(LauncherFactoryBase.NotGuardian.selector, creator));
        factory.upgradeVaultImplementation(address(launcherV2));

        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(DirectLaunchVaultFactoryBase.NotGuardian.selector, creator));
        vaultFactory.upgradeVaultImplementation(address(vaultV2));

        // Real chain Guardian upgrades both Beacons
        vm.prank(guardian);
        factory.upgradeVaultImplementation(address(launcherV2));
        vm.prank(guardian);
        vaultFactory.upgradeVaultImplementation(address(vaultV2));

        assertEq(LauncherForkV2Stub(payable(address(launcher))).forkV2Marker(), 2);
        assertEq(VaultForkV2Stub(payable(address(vault))).forkVaultV2Marker(), 2);
        assertEq(launcher.launchedToken(), tokenBefore);
        assertEq(vault.launcher(), address(launcher));
        assertEq(_clear(euint64.unwrap(launcher.contributions(alice))), 4_000_000);
    }

    // 7. Creator tranche against the real Portal: exact split, linear release, taxed sells, no leftovers
    function test_fork_creatorTrancheSplitsVestsAndIsTaxedLikeAnyHolder() public {
        ConfidentialCrowdLauncher launcher =
            _createNativeLauncherWithVesting(_mineSalt("vesting"), 3_500_000, 10_000_000, 5_000_000, 1000, 90 days);
        _wrapAndContribute(alice, launcher, 2.5 ether);
        _wrapAndContribute(bob, launcher, 1.5 ether);
        _finalizeUnwrapAndLaunch(launcher, 4_000_000);
        console2.log("launch() gas with a creator tranche:", lastLaunchGas);

        address token = launcher.launchedToken();
        address wallet = launcher.vestingWallet();
        uint256 tranche = (500_000_000 ether * 1000) / 10_000;

        assertTrue(wallet != address(0), "vesting wallet missing");
        assertEq(
            IERC20(token).balanceOf(wallet), tranche, "the Portal's token must not tax or trim the tranche transfer"
        );
        assertEq(IERC20(token).balanceOf(launcher.shareToken()), 500_000_000 ether - tranche, "wrapper holds the rest");
        assertEq(IERC20(token).balanceOf(address(launcher)), 0, "no plain tokens may be left in the launcher");
        assertEq(launcher.reservedUnits(), (500_000_000 ether - tranche) / RATE);

        VestingWallet vesting = VestingWallet(payable(wallet));
        assertEq(vesting.owner(), creator);
        assertEq(vesting.start(), block.timestamp);
        assertEq(vesting.duration(), 90 days);

        // Linear release: a third of the tranche after a third of the schedule, paid only to the creator.
        vm.warp(block.timestamp + 30 days);
        vm.prank(carol);
        vesting.release(token);
        assertEq(IERC20(token).balanceOf(creator), tranche / 3, "one third released after one third of the schedule");
        assertEq(IERC20(token).balanceOf(carol), 0);

        // A sell by the creator goes through the normal Flap tax, like any other holder's.
        address pool = launcher.launchedPool();
        address[] memory sellPath = new address[](2);
        sellPath[0] = token;
        sellPath[1] = wbnb;
        uint256 poolBefore = IERC20(token).balanceOf(pool);
        uint256 selling = tranche / 3;
        vm.startPrank(creator);
        IERC20(token).approve(router, type(uint256).max);
        IRouterV2Fork(router)
            .swapExactTokensForETHSupportingFeeOnTransferTokens(selling, 0, sellPath, creator, block.timestamp + 600);
        vm.stopPrank();
        uint256 reachedPool = IERC20(token).balanceOf(pool) - poolBefore;
        assertLt(reachedPool, selling, "a sell must lose part of the amount to tax");
        assertGe(reachedPool, (selling * 90) / 100, "the tax on a sell is the configured rate, not more");
        console2.log("sold:", selling, "reached pool:", reachedPool);
    }

    // 8. No creator share: launch is exactly what it was before the tranche existed
    function test_fork_launchWithoutCreatorTrancheLeavesNoVestingWallet() public {
        ConfidentialCrowdLauncher launcher =
            _createNativeLauncher(_mineSalt("novesting"), 3_500_000, 10_000_000, 5_000_000);
        _wrapAndContribute(alice, launcher, 2.5 ether);
        _wrapAndContribute(bob, launcher, 1.5 ether);
        _finalizeUnwrapAndLaunch(launcher, 4_000_000);
        console2.log("launch() gas without a creator tranche:", lastLaunchGas);

        assertEq(launcher.vestingWallet(), address(0));
        assertEq(IERC20(launcher.launchedToken()).balanceOf(launcher.shareToken()), 500_000_000 ether);
        assertEq(IERC20(launcher.launchedToken()).balanceOf(address(launcher)), 0);
        assertEq(launcher.reservedUnits(), 500_000_000e6);
    }
}
