// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {OpenFourCrowdLauncher, OpenFourRaiseConfig} from "src/adapters/OpenFourCrowdLauncher.sol";
import {BaseUnitTest} from "../unit/BaseUnitTest.sol";
import {OpenFourBase} from "../unit/OpenFourLauncher.t.sol";
import {SnapshotBase} from "./SnapshotBase.sol";

/// @dev The same raise in plain numbers. Every check below compares the encrypted contract with this.
struct Model {
    uint64 minRaise;
    uint64 hardCap;
    uint64 walletCap;
    uint16 minContributors;
    uint256 unit;
    uint256 total;
    uint256 counted;
    uint256[4] credited;
    uint256[4] funded;
}

/// @notice Whole raises with random limits, wallets and amounts, from creation to the last claim or refund:
///         what `close()` publishes, where the money goes, and that nothing is created or lost.
abstract contract LifecycleModel is SnapshotBase {
    uint64 internal constant MAX_UNITS = 1_000_000e6;

    function _wallet(uint256 i) internal pure returns (address) {
        return address(uint160(0x1000 + i));
    }

    /// @dev `shape` leans the run towards the edges: tiny limits, equal limits, amounts at a limit or one beside it.
    function _model(uint256 seed, uint64 lowestMin) internal pure returns (Model memory m) {
        m.minRaise = uint64(bound(uint256(keccak256(abi.encode(seed, "min"))), lowestMin, MAX_UNITS));
        uint256 shape = seed % 4;
        m.hardCap = shape == 0
            ? m.minRaise
            : uint64(bound(uint256(keccak256(abi.encode(seed, "cap"))), m.minRaise, 2 * uint256(MAX_UNITS)));
        m.walletCap =
            shape == 1 ? m.hardCap : uint64(bound(uint256(keccak256(abi.encode(seed, "wallet"))), 1, m.hardCap));
        m.minContributors = uint16(uint256(keccak256(abi.encode(seed, "crowd"))) % 6); // 0 turns the check off
        if (m.minContributors != 0) {
            m.unit = uint256(m.minRaise) / (4 * uint256(m.minContributors));
            if (m.unit == 0) m.unit = 1;
            if (m.unit > m.walletCap) m.unit = m.walletCap;
        }
    }

    function _amount(uint256 seed, uint256 step, bool last, Model memory m) internal pure returns (uint64) {
        uint256 r = uint256(keccak256(abi.encode(seed, "amount", step)));
        uint256 kind = r % 9;
        // The last step often aims for the minimum too. Without this only 1 raise in 80 ended exactly on it, so 1 test
        // run in 20 never checked that limit.
        if (last && kind < 6 && m.total + 1 < m.minRaise) return uint64(m.minRaise - m.total - kind % 2);
        if (kind == 0) return m.walletCap;
        if (kind == 1) return m.walletCap == 1 ? 1 : m.walletCap - 1;
        if (kind == 2) return m.walletCap + 1; // over the limit: must come back
        if (kind == 3 && m.unit != 0) return uint64(m.unit);
        if (kind == 4 && m.unit > 1) return uint64(m.unit - 1);
        // The step that lands the raise exactly on its minimum, or one unit short of it.
        if (kind >= 7 && m.total + 1 < m.minRaise) return uint64(m.minRaise - m.total - (kind - 7));
        return uint64(bound(r >> 8, 1, m.walletCap));
    }

    function _credit(Model memory m, uint256 i, uint64 amount) internal pure {
        m.funded[i] += amount;
        if (m.credited[i] + amount > m.walletCap) return;
        bool before = m.unit != 0 && m.credited[i] >= m.unit;
        m.credited[i] += amount;
        m.total += amount;
        if (m.unit != 0 && !before && m.credited[i] >= m.unit) ++m.counted;
    }

    function _met(Model memory m) internal pure returns (bool) {
        return m.total >= m.minRaise && m.counted >= m.minContributors;
    }

    function _excess(Model memory m) internal pure returns (uint256) {
        return m.total > m.hardCap ? m.total - m.hardCap : 0;
    }

    /// @dev Contributes up to 7 times from 4 wallets and mirrors each step in the model.
    function _play(uint256 seed, Model memory m, address launcher) internal {
        uint256 steps = uint256(keccak256(abi.encode(seed, "steps"))) % 8; // 0: nobody joins
        for (uint256 s; s < steps; ++s) {
            uint256 i = uint256(keccak256(abi.encode(seed, "who", s))) % 4;
            uint64 amount = _amount(seed, s, s + 1 == steps, m);
            address user = _wallet(i);
            euint64 wrapped = _wrap(user, amount);
            vm.prank(user);
            cQuote.confidentialTransferAndCall(launcher, wrapped, "");
            acl.cleanTransientStorage();
            _credit(m, i, amount);
        }
        assertEq(_clearBalanceOf(launcher), m.total, "the launcher holds exactly what it credited");
    }

    /// @dev The one public value is the total or zero, and the sealed total, count and amounts stay sealed.
    function _checkPublished(
        Model memory m,
        bytes32 opened,
        bytes32 sealedTotal,
        bytes32 count,
        bytes32[4] memory amounts
    ) internal {
        assertTrue(acl.isAllowedForDecryption(opened));
        assertEq(_clear(opened), _met(m) ? m.total : 0, "publishes the total only when both minimums are met");
        assertFalse(sealedTotal != opened && acl.isAllowedForDecryption(sealedTotal), "running total opened");
        assertFalse(count != bytes32(0) && acl.isAllowedForDecryption(count), "crowd count opened");
        for (uint256 i; i < 4; ++i) {
            assertFalse(amounts[i] != bytes32(0) && acl.isAllowedForDecryption(amounts[i]), "amount opened");
        }
    }

    function _checkAllRefunded(Model memory m, address launcher) internal {
        for (uint256 i; i < 4; ++i) {
            assertEq(_clearBalanceOf(_wallet(i)), m.funded[i], "every wallet has its money back");
        }
        assertEq(_clearBalanceOf(launcher), 0, "nothing stays behind");
    }
}

contract FlapLifecycleFuzzTest is LifecycleModel {
    function _raise(uint256 seed, uint64 lowestMin)
        private
        returns (ConfidentialCrowdLauncher launcher, Model memory m)
    {
        m = _model(seed, lowestMin);
        RaiseConfig memory cfg = _defaultConfig(bytes32(uint256(7)), m.minRaise, m.hardCap, m.walletCap, 1 days);
        cfg.minContributors = m.minContributors;
        launcher = _createLauncherWithConfig(cfg);
        _play(seed, m, address(launcher));
        for (uint256 i; i < 4; ++i) {
            assertEq(_clearContribution(launcher, _wallet(i)), m.credited[i], "credited amount");
        }

        bytes32 running = euint64.unwrap(launcher.totalRaised());
        bytes32[4] memory amounts;
        for (uint256 i; i < 4; ++i) {
            amounts[i] = euint64.unwrap(launcher.contributions(_wallet(i)));
        }
        vm.warp(launcher.saleDeadline());
        launcher.close();
        acl.cleanTransientStorage();
        bytes32 opened = euint64.unwrap(launcher.totalRaised());
        _checkPublished(m, opened, running, euint64.unwrap(launcher.nonzeroCount()), amounts);
        launcher.finalize(uint64(_clear(opened)), _proof(opened));
        acl.cleanTransientStorage();
    }

    function _refundAll(ConfidentialCrowdLauncher launcher) private {
        for (uint256 i; i < 4; ++i) {
            if (!launcher.hasContributed(_wallet(i))) continue;
            vm.prank(_wallet(i));
            launcher.refund();
            acl.cleanTransientStorage();
            assertEq(_clearContribution(launcher, _wallet(i)), 0, "refund zeros contribution");
        }
    }

    function testFuzz_wholeRaise(uint256 seed, bool abort) public {
        // 20 USD clears the reduced liquidity floor these tests give the factory.
        (ConfidentialCrowdLauncher launcher, Model memory m) = _raise(seed, 20e6);

        if (!_met(m)) {
            assertEq(uint8(launcher.state()), uint8(ConfidentialCrowdLauncher.RaiseState.Refunding));
            assertEq(launcher.revealedTotal(), 0);
            _refundAll(launcher);
            _checkAllRefunded(m, address(launcher));
            return;
        }

        assertEq(launcher.revealedTotal(), m.total);
        assertEq(launcher.excessUnits(), _excess(m));
        bytes32 id = launcher.unwrapRequestId();
        uint256 pool = m.total - _excess(m);
        assertEq(_clear(id), pool, "never more than the hard cap leaves the sealed token");
        cQuote.finalizeUnwrap(id, uint64(pool), _proof(id));
        acl.cleanTransientStorage();
        assertEq(usd.balanceOf(address(launcher)), pool * RATE);

        if (abort) {
            vm.warp(launcher.finalizedAt() + launcher.ABORT_LAUNCH_DELAY());
            launcher.abortLaunch();
            acl.cleanTransientStorage();
            _refundAll(launcher);
            _checkAllRefunded(m, address(launcher));
            return;
        }

        launcher.launch();
        assertEq(usd.balanceOf(address(launcher)), 0, "the whole pool amount went to Flap");
        uint256 reserve = launcher.reservedUnits();
        uint256 paidShares;
        uint256 paidExcess;
        for (uint256 i; i < 4; ++i) {
            address user = _wallet(i);
            uint256 before = _clearBalanceOf(user);
            vm.prank(user);
            launcher.claim();
            acl.cleanTransientStorage();
            uint256 share = _clearShareBalanceOf(launcher, user);
            uint256 back = _clearBalanceOf(user) - before;
            assertEq(share, m.credited[i] * reserve / m.total, "pro rata share");
            assertEq(back, m.credited[i] * _excess(m) / m.total, "pro rata excess");
            paidShares += share;
            paidExcess += back;
        }
        assertLe(paidShares, reserve);
        assertLe(reserve - paidShares, 4, "only rounding dust is left");
        assertEq(_clearBalanceOf(address(launcher)), _excess(m) - paidExcess);
        assertLe(_excess(m) - paidExcess, 4, "only rounding dust is left");
    }
}

contract OpenFourLifecycleFuzzTest is OpenFourBase, LifecycleModel {
    function setUp() public override(BaseUnitTest, OpenFourBase) {
        OpenFourBase.setUp();
    }

    function _connect() internal override(BaseUnitTest, SnapshotBase) {
        _connectSnapshot();
    }

    function _refundAll(OpenFourCrowdLauncher launcher) private {
        for (uint256 i; i < 4; ++i) {
            if (!launcher.hasContributed(_wallet(i))) continue;
            vm.prank(_wallet(i));
            launcher.refund();
            acl.cleanTransientStorage();
        }
    }

    function testFuzz_wholeRaise(uint256 seed, bool abort) public {
        Model memory m = _model(seed, 1e6);
        OpenFourRaiseConfig memory cfg = _config(m.minRaise, m.hardCap, m.walletCap, 0, 0);
        cfg.minContributors = m.minContributors;
        OpenFourCrowdLauncher launcher = _create(cfg);
        _play(seed, m, address(launcher));

        bytes32 running = euint64.unwrap(launcher.totalRaised());
        bytes32[4] memory amounts;
        for (uint256 i; i < 4; ++i) {
            amounts[i] = euint64.unwrap(launcher.contributions(_wallet(i)));
        }
        bytes32 count = euint64.unwrap(launcher.nonzeroCount());
        _finalize(launcher, _met(m) ? uint64(m.total) : 0);
        acl.cleanTransientStorage();
        _checkPublished(m, euint64.unwrap(launcher.totalRaised()), running, count, amounts);

        if (!_met(m)) {
            assertEq(launcher.revealedTotal(), 0);
            _refundAll(launcher);
            _checkAllRefunded(m, address(launcher));
            return;
        }
        if (abort) {
            vm.warp(launcher.finalizedAt() + launcher.ABORT_LAUNCH_DELAY());
            launcher.abortLaunch();
            acl.cleanTransientStorage();
            _refundAll(launcher);
            _checkAllRefunded(m, address(launcher));
            return;
        }

        _goodLaunch(launcher, uint64(m.total - _excess(m)));
        _checkClaims(launcher, m);
    }

    function _checkClaims(OpenFourCrowdLauncher launcher, Model memory m) private {
        uint256 reserve = launcher.reservedUnits();
        uint256 leftover = launcher.leftoverUnits();
        assertEq(leftover, _excess(m) + launcher.leftoverWei() / RATE, "the excess and what the Core handed back");
        assertEq(_clearBalanceOf(address(launcher)), leftover, "all of it is here to claim");
        uint256 paidShares;
        uint256 paidBack;
        for (uint256 i; i < 4; ++i) {
            address user = _wallet(i);
            uint256 before = _clearBalanceOf(user);
            vm.prank(user);
            launcher.claim();
            acl.cleanTransientStorage();
            if (leftover != 0) _claimLeftover(launcher, user, user);
            uint256 share = _share(launcher, user);
            uint256 back = _clearBalanceOf(user) - before;
            assertEq(share, m.credited[i] * reserve / m.total, "pro rata share");
            assertEq(back, m.credited[i] * leftover / m.total, "pro rata leftover");
            paidShares += share;
            paidBack += back;
        }
        assertLe(paidShares, reserve);
        assertLe(reserve - paidShares, 4, "only rounding dust is left");
        assertLe(paidBack, leftover);
        assertLe(leftover - paidBack, 4, "only rounding dust is left");
    }
}
