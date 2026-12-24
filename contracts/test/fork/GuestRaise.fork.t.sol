// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {SettledFork} from "./SettledFork.sol";
import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IPortal} from "src/flap/IPortal.sol";
import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {GuestRaise, GuestFiller} from "src/testnet/GuestRaise.sol";
import {IZamaACL} from "../unit/BaseUnitTest.sol";

/// @notice Runs a guest raise on a fork of BSC Testnet, with the contracts that are deployed there: Flap's Portal, our
///         v3.3.0 factory and its cUSD.
contract GuestRaiseForkTest is TestFhevm {
    address constant PORTAL = 0x000042108465206185A077Edc3F3fd2b49060000;
    address constant TOKEN_IMPL = 0x7777c57ff7dc441c1715b2e36fa581c48B782222;
    address constant FACTORY = 0xb482E57d49991891b1fc01f4060D0474d13c1Ce0;
    address constant VAULT_FACTORY = 0x6f60a8E869e278210B93fA43623DAa1F3a599936;
    address constant ADAPTER = 0xd653343c8F3D4e4D8cC23efD0A2Da0bf8135c0f4;
    ConfidentialQuoteToken constant C_USD = ConfidentialQuoteToken(0xf68a432d75Ac4e7c457d3e502Aec6F288843F2cF);
    uint256 constant DAILY = 3;

    IZamaACL acl;
    GuestRaise guests;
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
        guests = new GuestRaise{value: 1 ether}(PORTAL, FACTORY, ADAPTER, VAULT_FACTORY, config, DAILY);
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

    function _start(address guest) internal returns (ConfidentialCrowdLauncher raise) {
        bytes32 salt = _salt();
        vm.prank(guest);
        raise = ConfidentialCrowdLauncher(payable(guests.start(salt)));
        acl.cleanTransientStorage();
    }

    function _contribute(ConfidentialCrowdLauncher raise, uint64 units) internal {
        (externalEuint64 amount, bytes memory proof) = encryptUint64(units, address(C_USD), judge);
        vm.prank(judge);
        C_USD.confidentialTransferAndCall(address(raise), amount, proof, "");
        acl.cleanTransientStorage();
    }

    function _clear(euint64 value) internal returns (uint64) {
        return uint64(plaintextOf(value));
    }

    function _settle(ConfidentialCrowdLauncher raise, uint64 total) internal {
        vm.warp(raise.saleDeadline());
        raise.close();
        (, bytes memory proof) = decryptPublicWithSignatures(raise.totalRaised());
        raise.finalize(total, proof);
    }

    function test_oneVisitorTakesARaiseToTheLaunchAndClaims() public {
        ConfidentialCrowdLauncher raise = _start(judge);

        assertEq(guests.guestOf(address(raise)), judge);
        assertEq(raise.contributorCount(), 2, "our two accounts are in");
        assertEq(_clear(C_USD.confidentialBalanceOf(judge)), raise.walletCap(), "the visitor holds test USD, ready to send");

        // The least that counts, so any amount that counts reaches the minimum.
        uint64 mine = raise.minCountedUnit();
        _contribute(raise, mine);
        assertEq(raise.contributorCount(), 3);
        uint64 a = _clear(raise.contributions(address(guests.fillers(0))));
        uint64 b = _clear(raise.contributions(address(guests.fillers(1))));
        assertTrue(a != b, "the two amounts differ");

        uint64 total = a + b + mine;
        _settle(raise, total);
        assertEq(uint8(raise.state()), uint8(ConfidentialCrowdLauncher.RaiseState.Unwrapping));
        bytes32 id = raise.unwrapRequestId();
        (, bytes memory proof) = decryptPublicWithSignatures(euint64.wrap(id));
        C_USD.finalizeUnwrap(id, total, proof);
        raise.launch();
        assertEq(uint16(uint160(raise.launchedToken())), 0x7777);
        assertGt(raise.taxVault().code.length, 0, "dividends are possible");

        vm.prank(judge);
        raise.claimTo(judge);
        uint256 share = _clear(ConfidentialQuoteToken(raise.shareToken()).confidentialBalanceOf(judge));
        assertEq(share, uint256(mine) * raise.reservedUnits() / total);
    }

    function test_theMostEveryoneCanSendStillFitsThePool() public {
        ConfidentialCrowdLauncher raise = _start(judge);
        uint64 most = guests.FILL_FROM() + guests.FILL_SPREAD();
        assertLe(2 * most + raise.walletCap(), raise.hardCap());
        assertLe(most, raise.walletCap());
        assertGe(2 * guests.FILL_FROM() + raise.minCountedUnit(), raise.minRaise());
    }

    function test_theRaiseFailsSealedWhenTheVisitorSendsNothing() public {
        ConfidentialCrowdLauncher raise = _start(judge);
        _settle(raise, 0);
        assertEq(uint8(raise.state()), uint8(ConfidentialCrowdLauncher.RaiseState.Refunding));
        assertEq(raise.revealedTotal(), 0);
    }

    function test_theRaiseFailsSealedWhenTheVisitorSendsTooLittle() public {
        ConfidentialCrowdLauncher raise = _start(judge);
        _contribute(raise, raise.minCountedUnit() - 1);
        _settle(raise, 0);
        vm.prank(judge);
        raise.refund();
        assertEq(_clear(C_USD.confidentialBalanceOf(judge)), raise.walletCap(), "all of it came back");
    }

    /// @dev Nobody but our account and the raise may read what our account put in.
    function test_theAmountsWeAddStaySealed() public {
        ConfidentialCrowdLauncher raise = _start(judge);
        for (uint256 i; i < 2; ++i) {
            bytes32 amount = euint64.unwrap(raise.contributions(address(guests.fillers(i))));
            assertFalse(IAclReads(address(acl)).isAllowedForDecryption(amount));
            assertFalse(IAclReads(address(acl)).persistAllowed(amount, judge));
            assertFalse(IAclReads(address(acl)).persistAllowed(amount, guests.owner()));
            assertFalse(IAclReads(address(acl)).persistAllowed(amount, address(guests)));
        }
    }

    function test_paysTwicePerWalletAndUpToTheDailyLimit() public {
        _start(judge);
        _start(judge);
        bytes32 salt = _salt();
        vm.prank(judge);
        vm.expectRevert(GuestRaise.WalletLimit.selector);
        guests.start(salt);

        _start(makeAddr("second"));
        vm.prank(makeAddr("third"));
        vm.expectRevert(GuestRaise.DailyLimit.selector);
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
        vm.expectRevert(abi.encodeWithSelector(GuestRaise.WrongFee.selector, fee));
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
        vm.expectRevert(GuestRaise.Empty.selector);
        guests.start(salt);
    }

    function test_onlyTheOwnerWithdrawsAndOnlyThisContractFills() public {
        vm.startPrank(judge);
        vm.expectRevert(GuestRaise.NotAllowed.selector);
        guests.withdraw(payable(judge));
        GuestFiller filler = guests.fillers(0);
        vm.expectRevert(GuestRaise.NotAllowed.selector);
        filler.fill(judge);
    }

    function test_refusesAnyChainButTheTestnet() public {
        vm.chainId(56);
        vm.expectRevert(GuestRaise.TestnetOnly.selector);
        new GuestRaise(PORTAL, FACTORY, ADAPTER, VAULT_FACTORY, CoprocessorConfig(address(1), address(1), address(1)), 1);
    }
}

interface IAclReads {
    function isAllowedForDecryption(bytes32 handle) external view returns (bool);
    function persistAllowed(bytes32 handle, address account) external view returns (bool);
}
