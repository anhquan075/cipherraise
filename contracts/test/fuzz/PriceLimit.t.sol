// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {LibForgeFhevmHCU} from "@fhevm/forge/_host/LibForgeFhevmHCU.sol";
import {euint64, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialPriceLauncher} from "src/ConfidentialPriceLauncher.sol";
import {CrowdTaxVault} from "src/vault/CrowdTaxVault.sol";
import {BaseUnitTest} from "../unit/BaseUnitTest.sol";
import {PriceLimitBase, PriceLimitTest} from "../unit/PriceLimit.t.sol";
import {SnapshotBase} from "./SnapshotBase.sol";

/// @notice The unit tests of `PriceLimit.t.sol`, without a network.
contract PriceLimitOfflineTest is PriceLimitTest, SnapshotBase {
    function setUp() public override(BaseUnitTest, PriceLimitBase) {
        PriceLimitBase.setUp();
    }

    function _connect() internal override(BaseUnitTest, SnapshotBase) {
        _connectSnapshot();
    }
}

/// @notice Random raises compared with the same auction worked out in plain numbers, from the first bid to the last claim
///         or refund.
contract PriceLimitFuzzTest is PriceLimitBase, SnapshotBase {
    uint256 internal constant WALLETS = 5;
    uint64 internal constant MAX_UNITS = 1_000_000e6;

    /// @dev The auction in plain numbers. It walks down from the best price over the list of bids and keeps no running
    ///      sums, so it does not repeat the contract's method.
    struct Model {
        uint64 low;
        uint64 high;
        uint64 walletCap;
        uint16 crowd;
        uint256 unit;
        uint256[WALLETS] funded;
        uint256[WALLETS] credited;
        uint256[WALLETS] level;
        bool[WALLETS] joined;
        bool filled;
        uint256 clearing;
        uint256 demand;
        uint256 pool;
    }

    function setUp() public override(BaseUnitTest, PriceLimitBase) {
        PriceLimitBase.setUp();
    }

    function _connect() internal override(BaseUnitTest, SnapshotBase) {
        _connectSnapshot();
    }

    function _wallet(uint256 i) internal pure returns (address) {
        return address(uint160(0x1000 + i));
    }

    function _rand(uint256 seed, string memory what, uint256 i) internal pure returns (uint256) {
        return uint256(keccak256(abi.encode(seed, what, i)));
    }

    function _pool(Model memory m, uint256 k) internal pure returns (uint256) {
        return m.low + (uint256(m.high) - m.low) * k / 7;
    }

    function _demandAt(Model memory m, uint256 k) internal pure returns (uint256 sum, uint256 heads) {
        for (uint256 i; i < WALLETS; ++i) {
            if (!m.joined[i] || m.level[i] < k) continue;
            sum += m.credited[i];
            if (m.credited[i] >= m.unit) ++heads;
        }
    }

    function _model(uint256 seed) internal pure returns (Model memory m) {
        // 20 USD clears the reduced liquidity floor these tests give the factory.
        m.low = uint64(bound(_rand(seed, "low", 0), 20e6, MAX_UNITS));
        uint256 shape = _rand(seed, "shape", 0) % 4;
        m.high = shape == 0 ? m.low + 7 : uint64(bound(_rand(seed, "high", 0), m.low + 7, 3 * uint256(m.low) + 7));
        m.walletCap = shape == 1 ? m.high : uint64(bound(_rand(seed, "cap", 0), m.high / 4, m.high));
        m.crowd = uint16(_rand(seed, "crowd", 0) % 4); // 0 turns the check off
        if (m.crowd != 0) {
            m.unit = m.low / (4 * uint256(m.crowd));
            if (m.unit > m.walletCap) m.unit = m.walletCap;
        }
        uint256 wallets = _rand(seed, "wallets", 0) % 12 == 0 ? 0 : 1 + _rand(seed, "wallets", 1) % WALLETS;
        for (uint256 i; i < wallets; ++i) {
            m.joined[i] = true;
            uint256 l = _rand(seed, "level", i) % 10;
            m.level[i] = l == 9 ? 255 : l; // 8 and 255 are above the last level
            m.funded[i] = _amount(seed, i, m);
            m.credited[i] = m.funded[i] > m.walletCap ? 0 : m.funded[i];
        }
        for (uint256 k = 8; k > 0 && !m.filled; --k) {
            (uint256 sum, uint256 heads) = _demandAt(m, k - 1);
            if (sum >= _pool(m, k - 1) && heads >= m.crowd) {
                (m.filled, m.clearing, m.demand, m.pool) = (true, k - 1, sum, _pool(m, k - 1));
            }
        }
    }

    /// @dev Often lands the demand exactly on a level's pool size or one unit short, where a wrong comparison shows.
    function _amount(uint256 seed, uint256 i, Model memory m) private pure returns (uint256) {
        uint256 r = _rand(seed, "amount", i);
        uint256 kind = r % 8;
        if (kind <= 3) {
            uint256 k = _rand(seed, "aim", i) % 8;
            if (k > m.level[i]) k = m.level[i];
            (uint256 sum,) = _demandAt(m, k);
            uint256 goal = _pool(m, k) - kind % 2;
            if (sum < goal && goal - sum <= m.walletCap) return goal - sum;
        }
        if (kind == 4) return m.walletCap;
        if (kind == 5) return uint256(m.walletCap) + 1; // over the limit: must come back
        if (kind == 6 && m.unit > 1) return m.unit - r / 8 % 2;
        return bound(r >> 8, 1, m.walletCap);
    }

    function _raise(uint256 seed) private returns (ConfidentialPriceLauncher launcher, Model memory m) {
        m = _model(seed);
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(7)), m.low, m.high, m.walletCap, 1 days);
        cfg.minContributors = m.crowd;
        launcher = _createPrice(cfg);
        uint256 held;
        for (uint256 i; i < WALLETS; ++i) {
            if (!m.joined[i]) continue;
            _bid(_wallet(i), launcher, uint64(m.funded[i]), uint8(m.level[i]));
            held += m.credited[i];
        }
        assertEq(_clearBalanceOf(address(launcher)), held, "the launcher holds exactly what it credited");
        for (uint8 k; k < 8; ++k) {
            (uint256 sum, uint256 heads) = _demandAt(m, k);
            (bytes32 demand, bytes32 crowd) = launcher.levelHandles(k);
            assertEq(_clear(demand), sum, "demand at a level");
            assertEq(_clear(crowd), m.crowd == 0 ? 0 : heads, "crowd at a level");
        }

        (uint8 level, uint64 units) = _closePrice(launcher);
        assertEq(level, m.clearing, "clearing level");
        assertEq(units, m.demand, "opened demand");
        _assertLevelsSealed(launcher);
        for (uint256 i; i < WALLETS; ++i) {
            if (!m.joined[i]) continue;
            assertFalse(acl.isAllowedForDecryption(euint64.unwrap(launcher.contributions(_wallet(i)))), "amount opened");
        }
        _finalizePrice(launcher, level, units);
    }

    function _checkRefunds(ConfidentialPriceLauncher launcher, Model memory m) private {
        for (uint256 i; i < WALLETS; ++i) {
            if (!m.joined[i]) continue;
            _refundPrice(launcher, _wallet(i));
            assertEq(_clearBalanceOf(_wallet(i)), m.funded[i], "every wallet has its money back");
        }
        assertEq(_clearBalanceOf(address(launcher)), 0, "nothing stays behind");
    }

    function testFuzz_wholeRaiseMatchesThePlainAuction(uint256 seed, uint8 exit) public {
        (ConfidentialPriceLauncher launcher, Model memory m) = _raise(seed);
        if (!m.filled) {
            _state(launcher, ConfidentialPriceLauncher.RaiseState.Refunding);
            _checkRefunds(launcher, m);
            return;
        }
        assertEq(launcher.poolUnits(), m.pool);
        assertEq(launcher.excessUnits(), m.demand - m.pool);
        assertEq(_clear(launcher.unwrapRequestId()), m.pool, "exactly the pool leaves the sealed token");
        _finishPriceUnwrap(launcher);
        if (exit % 4 == 0) {
            vm.warp(launcher.finalizedAt() + launcher.ABORT_LAUNCH_DELAY());
            launcher.abortLaunch();
            acl.cleanTransientStorage();
            _checkRefunds(launcher, m);
            return;
        }
        launcher.launch();
        acl.cleanTransientStorage();
        assertEq(usd.balanceOf(launcher.launchedPool()), m.pool * RATE, "the pool opens at the clearing price");
        assertEq(usd.balanceOf(address(launcher)), 0);
        _checkClaims(launcher, m);
    }

    function _checkClaims(ConfidentialPriceLauncher launcher, Model memory m) private {
        uint256 reserve = launcher.reservedUnits();
        uint256 left = _clearBalanceOf(address(launcher));
        uint256 paidShares;
        uint256 paidBack;
        for (uint256 i; i < WALLETS; ++i) {
            if (!m.joined[i]) continue;
            address user = _wallet(i);
            uint256 before = _clearBalanceOf(user);
            _claimPrice(launcher, user);
            uint256 share = _shares(launcher, user);
            uint256 back = _clearBalanceOf(user) - before;
            bool won = m.level[i] >= m.clearing;
            assertEq(share, won ? m.credited[i] * reserve / m.demand : 0, "tokens");
            assertEq(back, won ? m.credited[i] * (m.demand - m.pool) / m.demand : m.credited[i], "money returned");
            paidShares += share;
            paidBack += back;
        }
        assertLe(paidShares, reserve);
        assertLe(reserve - paidShares, WALLETS, "only rounding dust is left");
        assertLe(paidBack, left, "never pays more than it holds");
        assertLe(left - paidBack, WALLETS, "only rounding dust is left");
        assertEq(_clearBalanceOf(address(launcher)), left - paidBack);
    }

    /// The random raises above would prove little if they all ended the same way.
    function test_theRandomRaisesReachEveryOutcome() public pure {
        uint256[9] memory seen; // one per level, then "no level filled"
        uint256 exact;
        uint256 losers;
        uint256 crowdMattered;
        for (uint256 s; s < 256; ++s) {
            Model memory m = _model(uint256(keccak256(abi.encode(s))));
            ++seen[m.filled ? m.clearing : 8];
            if (m.filled && m.demand == m.pool) ++exact;
            for (uint256 i; i < WALLETS; ++i) {
                if (m.filled && m.joined[i] && m.credited[i] != 0 && m.level[i] < m.clearing) ++losers;
            }
            for (uint256 k = m.filled ? m.clearing + 1 : 0; k < 8; ++k) {
                (uint256 sum,) = _demandAt(m, k);
                if (sum >= _pool(m, k)) {
                    ++crowdMattered;
                    break;
                }
            }
        }
        for (uint256 k; k < 9; ++k) {
            assertGe(seen[k], 5, "an outcome is hardly ever tested");
        }
        assertGe(exact, 20);
        assertGe(losers, 50);
        assertGe(crowdMattered, 20);
    }
}

/// @notice Zama refuses a transaction above 20,000,000 HCU in total or 5,000,000 along its longest chain. These tests run
///         every step with both limits on and record what it used. Zama's kit holds `HCULimit v0.5.0`, the version on BSC
///         Testnet.
contract PriceLimitCostTest is PriceLimitBase, SnapshotBase {
    uint256 internal constant MAX_TX = 20_000_000;
    uint256 internal constant MAX_CHAIN = 5_000_000;

    function setUp() public override(BaseUnitTest, PriceLimitBase) {
        PriceLimitBase.setUp();
    }

    function _connect() internal override(BaseUnitTest, SnapshotBase) {
        _connectSnapshot();
    }

    function _limits(bool on) private {
        if (on) {
            LibForgeFhevmHCU.setCaps(type(uint48).max, uint48(MAX_TX), uint48(MAX_CHAIN));
            resetHCU();
        } else {
            disableHCULimits();
        }
    }

    function _record(string memory step) private {
        uint256 gasUsed = vm.lastCallGas().gasTotalUsed;
        FhevmHCUMeter memory hcu = lastHCU();
        assertLt(hcu.transaction, MAX_TX);
        assertLt(hcu.maxHandle, MAX_CHAIN);
        emit log_named_uint(string.concat(step, " gas"), gasUsed);
        emit log_named_uint(string.concat(step, " HCU"), hcu.transaction);
        emit log_named_uint(string.concat(step, " longest chain"), hcu.maxHandle);
        acl.cleanTransientStorage();
        _limits(false);
    }

    function _measuredBid(
        string memory step,
        address user,
        ConfidentialPriceLauncher launcher,
        uint64 amount,
        uint8 level
    ) private {
        (externalEuint8 handle, bytes memory proof) = encryptUint8(level, address(launcher), user);
        _limits(true);
        vm.prank(user);
        launcher.setMaxPrice(handle, proof);
        _record("setMaxPrice");
        euint64 wrapped = _wrap(user, amount);
        _limits(true);
        vm.prank(user);
        cQuote.confidentialTransferAndCall(address(launcher), wrapped, "");
        _record(step);
    }

    function test_everyStepStaysInsideZamasLimits() public {
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(40)), LOW, HIGH, HIGH, 1 days);
        cfg.minContributors = 3;
        cfg.auditor = auditor;
        uint256 fee = portal.SALT_LOCK_FEE();
        bytes memory data = abi.encode(cfg);
        _limits(true);
        vm.prank(creator);
        address at = portal.newLauncher{value: fee}(address(priceFactory), data);
        _record("create");
        ConfidentialPriceLauncher launcher = ConfidentialPriceLauncher(payable(at));

        _measuredBid("contribute, first", alice, launcher, 700e6, 7);
        _measuredBid("contribute, later", bob, launcher, 500e6, 6);
        _bid(carol, launcher, 300e6, 5);
        _bid(address(0xDA0E), launcher, 200e6, 0);

        vm.warp(launcher.saleDeadline());
        _limits(true);
        launcher.close();
        _record("close");
        bytes memory proof = _priceProof(launcher);
        _limits(true);
        launcher.finalize(5, 1500e6, proof);
        _record("finalize");
        bytes32 id = launcher.unwrapRequestId();
        proof = _proof(id);
        _limits(true);
        cQuote.finalizeUnwrap(id, 1200e6, proof);
        _record("finalizeUnwrap");
        _limits(true);
        launcher.launch();
        _record("launch");
        _limits(true);
        vm.prank(alice);
        launcher.claim();
        _record("claim, winner");
        _limits(true);
        vm.prank(address(0xDA0E));
        launcher.claim();
        _record("claim, loser");

        CrowdTaxVault vault = CrowdTaxVault(payable(launcher.taxVault()));
        _mintUsd(address(vault), 100e6 * RATE);
        vm.prank(alice);
        vault.claim();
        _mintUsd(address(vault), 100e6 * RATE);
        _limits(true);
        vm.prank(alice);
        vault.claim();
        _record("dividend claim, second");
    }

    function test_theWaysOutStayInsideZamasLimits() public {
        ConfidentialPriceLauncher launcher = _priceRaise(41, 0);
        _bid(alice, launcher, 700e6, 7);
        (uint8 level, uint64 units) = _closePrice(launcher);
        _finalizePrice(launcher, level, units);
        _finishPriceUnwrap(launcher);
        vm.warp(launcher.finalizedAt() + launcher.ABORT_LAUNCH_DELAY());
        _limits(true);
        launcher.abortLaunch();
        _record("abortLaunch");
        _limits(true);
        vm.prank(alice);
        launcher.refund();
        _record("refund");
    }

    /// The limits really are on in the two tests above.
    function test_aLowerLimitStopsAContribution() public {
        ConfidentialPriceLauncher launcher = _priceRaise(42, 3);
        _setLevel(alice, launcher, 7);
        euint64 wrapped = _wrap(alice, 700e6);
        LibForgeFhevmHCU.setCaps(type(uint48).max, 1_000_000, 1_000_000);
        vm.prank(alice);
        vm.expectRevert();
        cQuote.confidentialTransferAndCall(address(launcher), wrapped, "");
    }
}
