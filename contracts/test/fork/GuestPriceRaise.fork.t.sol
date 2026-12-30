// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {SettledFork} from "./SettledFork.sol";
import {FHE, euint8, euint64, externalEuint8, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IPortal} from "src/flap/IPortal.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {CrowdTaxVault} from "src/vault/CrowdTaxVault.sol";
import {ConfidentialPriceLauncher} from "src/ConfidentialPriceLauncher.sol";
import {PriceLevels} from "src/PriceLevels.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {GuestPriceRaise, GuestPriceFiller} from "src/testnet/GuestPriceRaise.sol";
import {IZamaACL} from "../unit/BaseUnitTest.sol";

/// @notice Runs a guest raise with hidden limits on a fork of BSC Testnet, with the contracts that are deployed there:
///         Flap's Portal, our price-v0.1.0 factory and its cUSD.
contract GuestPriceRaiseForkTest is TestFhevm {
    address constant PORTAL = 0x000042108465206185A077Edc3F3fd2b49060000;
    address constant TOKEN_IMPL = 0x7777c57ff7dc441c1715b2e36fa581c48B782222;
    address constant FACTORY = 0xe17AD2E8ddEEd9945841984BA3FE0D34c060EEBa;
    address constant VAULT_FACTORY = 0x6f60a8E869e278210B93fA43623DAa1F3a599936;
    address constant ADAPTER = 0xd653343c8F3D4e4D8cC23efD0A2Da0bf8135c0f4;
    ConfidentialQuoteToken constant C_USD = ConfidentialQuoteToken(0xf68a432d75Ac4e7c457d3e502Aec6F288843F2cF);
    address constant ROUTER = 0xc9D63ddCB9549578057EAB6A83a543DdFEE2b8c3;
    uint256 constant DAILY = 3;

    IZamaACL acl;
    GuestPriceRaise guests;
    address judge = makeAddr("judge");
    uint256 fee;
    uint256 salts;

    function setUp() public override {
        FhevmChain memory chain = getFhevmChain("bnb_smart_chain_testnet");
        chain.rpcUrl = vm.envOr("BSC_TESTNET_RPC_URL", string("https://bsc-testnet-rpc.publicnode.com"));
        fhevm.createSelectFork(chain, SettledFork.select(chain.rpcUrl));
        acl = IZamaACL(chain.acl);
        CoprocessorConfig memory config = CoprocessorConfig({
            ACLAddress: chain.acl, CoprocessorAddress: chain.fhevmExecutor, KMSVerifierAddress: chain.kmsVerifier
        });
        FHE.setCoprocessor(config);
        // The fork does not know what the live cUSD holds. Its supply does not matter here, so it starts at zero.
        forkUnknown(C_USD.confidentialTotalSupply(), 0);
        fee = IPortal(PORTAL).SALT_LOCK_FEE();
        guests = new GuestPriceRaise{value: 1 ether}(address(this), PORTAL, FACTORY, ADAPTER, VAULT_FACTORY, ROUTER, config, DAILY);
        acl.cleanTransientStorage();
    }

    function _salt() internal returns (bytes32 salt) {
        for (uint256 i = ++salts << 128;; ++i) {
            // Hashed in scratch space: tens of thousands of tries would otherwise fill the memory.
            assembly ("memory-safe") {
                mstore(0x00, i)
                salt := keccak256(0x00, 0x20)
            }
            if (uint16(uint160(Clones.predictDeterministicAddress(TOKEN_IMPL, salt, PORTAL))) == 0x7777) return salt;
        }
    }

    function _start(address guest) internal returns (ConfidentialPriceLauncher raise) {
        bytes32 salt = _salt();
        vm.prank(guest);
        raise = ConfidentialPriceLauncher(payable(guests.start(salt)));
        acl.cleanTransientStorage();
    }

    /// The visitor's two transactions: a limit, then an amount.
    function _join(ConfidentialPriceLauncher raise, uint64 units, uint8 level) internal {
        (externalEuint8 limit, bytes memory limitProof) = encryptUint8(level, address(raise), judge);
        vm.prank(judge);
        raise.setMaxPrice(limit, limitProof);
        acl.cleanTransientStorage();
        (externalEuint64 amount, bytes memory proof) = encryptUint64(units, address(C_USD), judge);
        vm.prank(judge);
        C_USD.confidentialTransferAndCall(address(raise), amount, proof, "");
        acl.cleanTransientStorage();
    }

    function _clear(euint64 value) internal returns (uint64) {
        return uint64(plaintextOf(value));
    }

    function _filled(ConfidentialPriceLauncher raise, uint256 i) internal returns (uint64) {
        return _clear(raise.contributions(address(guests.fillers(i))));
    }

    /// What the hosted keeper does: close, open the two values, unwrap and launch.
    function _launch(ConfidentialPriceLauncher raise) internal returns (uint8 level, uint64 demand) {
        vm.warp(raise.saleDeadline());
        raise.close();
        level = uint8(plaintextOf(raise.openedLevel()));
        demand = _clear(raise.openedDemand());
        bytes32[] memory handles = new bytes32[](2);
        handles[0] = euint8.unwrap(raise.openedLevel());
        handles[1] = euint64.unwrap(raise.openedDemand());
        (, bytes memory proof) = decryptPublicWithSignatures(handles);
        raise.finalize(level, demand, proof);
        bytes32 id = raise.unwrapRequestId();
        (, proof) = decryptPublicWithSignatures(euint64.wrap(id));
        C_USD.finalizeUnwrap(id, raise.poolUnits(), proof);
        raise.launch();
        acl.cleanTransientStorage();
    }

    function _claim(ConfidentialPriceLauncher raise) internal returns (uint256 share, uint64 cUsd) {
        vm.prank(judge);
        raise.claim();
        acl.cleanTransientStorage();
        share = _clear(ConfidentialQuoteToken(raise.shareToken()).confidentialBalanceOf(judge));
        cUsd = _clear(C_USD.confidentialBalanceOf(judge));
    }

    function test_oneVisitorTakesARaiseToTheLaunchAClaimAndADividend() public {
        ConfidentialPriceLauncher raise = _start(judge);
        assertEq(guests.guestOf(address(raise)), judge);
        assertEq(raise.contributorCount(), 2, "our two accounts are in");
        assertEq(_clear(C_USD.confidentialBalanceOf(judge)), raise.walletCap(), "the visitor holds test USD, ready to send");

        uint64 mine = 1_500e6;
        _join(raise, mine, 7);
        (uint8 level, uint64 demand) = _launch(raise);
        assertEq(demand, _filled(raise, 0) + _filled(raise, 1) + mine, "all three bought");
        assertGe(level, guests.FILL_LEVEL(), "the visitor's money moved the price up");
        assertEq(uint16(uint160(raise.launchedToken())), 0x7777);

        (uint256 share, uint64 cUsd) = _claim(raise);
        assertEq(share, uint256(mine) * raise.reservedUnits() / demand);
        assertEq(cUsd, raise.walletCap() - mine + uint256(mine) * raise.excessUnits() / demand);

        vm.prank(judge);
        guests.trade(address(raise));
        CrowdTaxVault vault = CrowdTaxVault(payable(raise.taxVault()));
        vm.prank(judge);
        vault.claim();
        acl.cleanTransientStorage();
        uint64 dividend = _clear(C_USD.confidentialBalanceOf(judge)) - cUsd;
        assertGt(dividend, 0, "real trading tax reached the visitor");
        assertEq(dividend, uint256(mine) * vault.accRevenuePerUnit() / vault.ACC_PRECISION());
    }

    function test_aLimitBelowThePriceBringsEverythingBack() public {
        ConfidentialPriceLauncher raise = _start(judge);
        _join(raise, 1_500e6, 0);
        (uint8 level, uint64 demand) = _launch(raise);
        assertGt(level, 0);
        assertEq(demand, _filled(raise, 0) + _filled(raise, 1), "the opened demand holds nothing of the visitor's");

        (uint256 share, uint64 cUsd) = _claim(raise);
        assertEq(share, 0);
        assertEq(cUsd, raise.walletCap(), "all of it came back");
        guests.trade(address(raise));
        vm.prank(judge);
        CrowdTaxVault(payable(raise.taxVault())).claim();
        assertEq(_clear(C_USD.confidentialBalanceOf(judge)), cUsd, "no tokens, no dividend");
    }

    function test_theRaiseLaunchesWhenTheVisitorSendsNothing() public {
        ConfidentialPriceLauncher raise = _start(judge);
        (uint8 level, uint64 demand) = _launch(raise);
        assertGe(level, 1);
        assertLt(level, guests.FILL_LEVEL());
        assertEq(demand, _filled(raise, 0) + _filled(raise, 1));
    }

    /// @dev For every amount and limit: our two accounts fill one of levels 1 to 3 alone, they accept all of those, and no
    ///      level above fills without both of them. So the opened demand never holds the visitor's amount alone.
    function test_theOpenedDemandAlwaysHoldsBothOfOurAmounts() public view {
        uint64 low = guests.MIN_RAISE();
        uint64 high = guests.HARD_CAP();
        uint64 least = guests.FILL_FROM();
        uint64 most = least + guests.FILL_SPREAD();
        uint8 floor = guests.FILL_LEVEL();
        assertGe(2 * least, PriceLevels.poolUnitsAt(low, high, 1));
        assertLt(2 * most, PriceLevels.poolUnitsAt(low, high, floor));
        assertLe(most + guests.WALLET_CAP(), PriceLevels.poolUnitsAt(low, high, floor), "one of ours and a visitor fill nothing there");
        assertLe(most, guests.WALLET_CAP());
        assertLe(floor + 3, 7);
    }

    function test_ourAmountsAndLimitsStaySealed() public {
        ConfidentialPriceLauncher raise = _start(judge);
        assertTrue(_filled(raise, 0) != _filled(raise, 1), "the two amounts differ");
        for (uint256 i; i < 2; ++i) {
            address filler = address(guests.fillers(i));
            uint256 level = plaintextOf(raise.maxLevel(filler));
            assertTrue(level >= guests.FILL_LEVEL() && level <= 7);
            bytes32[2] memory sealed_ = [euint64.unwrap(raise.contributions(filler)), euint8.unwrap(raise.maxLevel(filler))];
            for (uint256 k; k < 2; ++k) {
                assertFalse(IAclReads(address(acl)).isAllowedForDecryption(sealed_[k]));
                assertFalse(IAclReads(address(acl)).persistAllowed(sealed_[k], judge));
                assertFalse(IAclReads(address(acl)).persistAllowed(sealed_[k], guests.owner()));
                assertFalse(IAclReads(address(acl)).persistAllowed(sealed_[k], address(guests)));
            }
        }
    }

    function test_tradesOncePerRaiseAfterItsLaunchAndOnlyForItsOwn() public {
        vm.expectRevert(GuestPriceRaise.NotAllowed.selector);
        guests.trade(judge);
        ConfidentialPriceLauncher raise = _start(judge);
        vm.expectRevert(GuestPriceRaise.NotLaunched.selector);
        guests.trade(address(raise));
        _launch(raise);
        guests.trade(address(raise));
        assertTrue(guests.traded(address(raise)));
        assertEq(IERC20(raise.launchedToken()).balanceOf(address(guests)), 0, "it keeps none of the token");
        vm.expectRevert(GuestPriceRaise.AlreadyTraded.selector);
        guests.trade(address(raise));
    }

    function test_paysTwicePerWalletAndUpToTheDailyLimit() public {
        _start(judge);
        _start(judge);
        bytes32 salt = _salt();
        vm.prank(judge);
        vm.expectRevert(GuestPriceRaise.WalletLimit.selector);
        guests.start(salt);

        _start(makeAddr("second"));
        vm.prank(makeAddr("third"));
        vm.expectRevert(GuestPriceRaise.DailyLimit.selector);
        guests.start(salt);

        assertEq(address(guests).balance, 1 ether - 3 * fee);
        vm.warp(block.timestamp + 1 days);
        _start(judge);
    }

    function test_aVisitorWhoPaysTheFeeIsNotLimited() public {
        for (uint256 i; i < DAILY; ++i) _start(address(uint160(0x1000 + i)));
        bytes32 salt = _salt();
        vm.deal(judge, 2 * fee);
        vm.startPrank(judge);
        vm.expectRevert(abi.encodeWithSelector(GuestPriceRaise.WrongFee.selector, fee));
        guests.start{value: fee + 1}(salt);
        guests.start{value: fee}(salt);
        assertEq(judge.balance, fee);
        assertEq(address(guests).balance, 1 ether - DAILY * fee);
    }

    function test_anEmptyContractSaysSo() public {
        guests.withdraw(payable(makeAddr("safe")));
        assertEq(makeAddr("safe").balance, 1 ether);
        bytes32 salt = _salt();
        vm.prank(judge);
        vm.expectRevert(GuestPriceRaise.Empty.selector);
        guests.start(salt);
    }

    function test_onlyTheOwnerWithdrawsAndOnlyThisContractFills() public {
        vm.startPrank(judge);
        vm.expectRevert(GuestPriceRaise.NotAllowed.selector);
        guests.withdraw(payable(judge));
        GuestPriceFiller filler = guests.fillers(0);
        vm.expectRevert(GuestPriceRaise.NotAllowed.selector);
        filler.fill(judge);
    }

    function test_refusesAnyChainButTheTestnet() public {
        vm.chainId(56);
        vm.expectRevert(GuestPriceRaise.TestnetOnly.selector);
        new GuestPriceRaise(address(this), PORTAL, FACTORY, ADAPTER, VAULT_FACTORY, ROUTER, CoprocessorConfig(address(1), address(1), address(1)), 1);
    }
}

interface IAclReads {
    function isAllowedForDecryption(bytes32 handle) external view returns (bool);
    function persistAllowed(bytes32 handle, address account) external view returns (bool);
}
