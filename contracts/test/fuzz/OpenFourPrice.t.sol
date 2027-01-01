// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {euint8, euint64, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {OpenFourRaiseConfig} from "src/adapters/OpenFourCrowdLauncher.sol";
import {OpenFourPriceLauncher} from "src/adapters/OpenFourPriceLauncher.sol";
import {OpenFourPriceLauncherFactory} from "src/adapters/OpenFourPriceLauncherFactory.sol";
import {BaseUnitTest} from "../unit/BaseUnitTest.sol";
import {OpenFourBase} from "../unit/OpenFourLauncher.t.sol";
import {SnapshotBase} from "./SnapshotBase.sol";

/// @notice Offline fuzz tests for OpenFourPriceLauncher matching a plain-arithmetic 8-level clearing auction oracle.
contract OpenFourPriceFuzzTest is OpenFourBase, SnapshotBase {
    uint256 internal constant WALLETS = 5;
    uint64 internal constant LOW = 700e6;
    uint64 internal constant HIGH = 1400e6;

    OpenFourPriceLauncherFactory internal priceOfFactory;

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

    function setUp() public override(BaseUnitTest, OpenFourBase) {
        OpenFourBase.setUp();
        OpenFourPriceLauncher impl = new OpenFourPriceLauncher();
        address[] memory adapters = new address[](1);
        adapters[0] = address(adapter);
        priceOfFactory = new OpenFourPriceLauncherFactory(
            address(impl), address(core), address(shareDeployer), fheConfig, adapters
        );
    }

    function _connect() internal override(BaseUnitTest, SnapshotBase) {
        _connectSnapshot();
    }

    function _wallet(uint256 i) private pure returns (address) {
        return address(uint160(0x3000 + i));
    }

    function _rand(uint256 seed, string memory what, uint256 i) private pure returns (uint256) {
        return uint256(keccak256(abi.encode(seed, what, i)));
    }

    function _pool(Model memory m, uint256 k) private pure returns (uint256) {
        return m.low + ((uint256(m.high) - m.low) * k) / 7;
    }

    function _demandAt(Model memory m, uint256 k) private pure returns (uint256 sum, uint256 heads) {
        for (uint256 i; i < WALLETS; ++i) {
            if (!m.joined[i] || m.level[i] < k) continue;
            sum += m.credited[i];
            if (m.credited[i] >= m.unit) ++heads;
        }
    }

    function _model(uint256 seed) private pure returns (Model memory m) {
        m.low = uint64(bound(_rand(seed, "low", 0), 200e6, 2000e6));
        m.high = m.low + 700e6;
        m.walletCap = m.high;
        m.crowd = uint16(_rand(seed, "crowd", 0) % 4);
        if (m.crowd != 0) {
            m.unit = m.low / (4 * uint256(m.crowd));
            if (m.unit > m.walletCap) m.unit = m.walletCap;
        }
        uint256 wallets = 1 + (_rand(seed, "wallets", 0) % WALLETS);
        for (uint256 i; i < wallets; ++i) {
            m.joined[i] = true;
            uint256 l = _rand(seed, "level", i) % 10;
            m.level[i] = l == 9 ? 255 : l;
            uint256 r = _rand(seed, "amount", i);
            m.funded[i] = (r % 6 == 0) ? uint256(m.walletCap) + 1 : bound(r >> 4, 1, m.walletCap);
            m.credited[i] = m.funded[i] > m.walletCap ? 0 : m.funded[i];
        }
        for (uint256 k = 8; k > 0 && !m.filled; --k) {
            (uint256 sum, uint256 heads) = _demandAt(m, k - 1);
            if (sum >= _pool(m, k - 1) && heads >= m.crowd) {
                (m.filled, m.clearing, m.demand, m.pool) = (true, k - 1, sum, _pool(m, k - 1));
            }
        }
    }

    function _bid(address user, OpenFourPriceLauncher launcher, uint64 amt, uint8 lvl) private {
        (externalEuint8 h, bytes memory p) = encryptUint8(lvl, address(launcher), user);
        vm.prank(user);
        launcher.setMaxPrice(h, p);
        acl.cleanTransientStorage();
        euint64 w = _wrap(user, amt);
        vm.prank(user);
        cQuote.confidentialTransferAndCall(address(launcher), w, "");
        acl.cleanTransientStorage();
    }

    function testFuzz_openFourPriceMatchesPlainAuction(uint256 seed, bool abort) public {
        Model memory m = _model(seed);
        OpenFourRaiseConfig memory cfg = _config(m.low, m.high, m.walletCap, 0, 0);
        cfg.minContributors = m.crowd;
        vm.prank(creator);
        OpenFourPriceLauncher launcher = OpenFourPriceLauncher(priceOfFactory.create(cfg));
        acl.cleanTransientStorage();

        for (uint256 i; i < WALLETS; ++i) {
            if (!m.joined[i]) continue;
            _bid(_wallet(i), launcher, uint64(m.funded[i]), uint8(m.level[i]));
        }
        vm.warp(launcher.saleDeadline());
        launcher.close();
        acl.cleanTransientStorage();

        uint8 level = uint8(_clear(euint8.unwrap(launcher.openedLevel())));
        uint64 demand = uint64(_clear(euint64.unwrap(launcher.openedDemand())));
        assertEq(level, m.clearing, "clearing level mismatch");
        assertEq(demand, m.demand, "opened demand mismatch");

        for (uint8 k; k < 8; ++k) {
            (bytes32 dH, bytes32 cH) = launcher.levelHandles(k);
            assertFalse(acl.isAllowedForDecryption(dH), "demand handle leaked");
            assertFalse(acl.isAllowedForDecryption(cH), "crowd handle leaked");
        }

        bytes32[] memory handles = new bytes32[](2);
        handles[0] = euint8.unwrap(launcher.openedLevel());
        handles[1] = euint64.unwrap(launcher.openedDemand());
        bytes memory proof = _proofs(handles);
        launcher.finalize(level, demand, proof);
        acl.cleanTransientStorage();

        if (!m.filled) {
            assertEq(uint8(launcher.state()), uint8(OpenFourPriceLauncher.RaiseState.Refunding));
            for (uint256 i; i < WALLETS; ++i) {
                if (!m.joined[i]) continue;
                vm.prank(_wallet(i));
                launcher.refund();
                acl.cleanTransientStorage();
                assertEq(_clearBalanceOf(_wallet(i)), m.funded[i], "full refund mismatch");
            }
            assertEq(_clearBalanceOf(address(launcher)), 0, "launcher not empty after refund");
            return;
        }

        assertEq(launcher.poolUnits(), m.pool, "poolUnits mismatch");
        assertEq(launcher.excessUnits(), m.demand - m.pool, "excessUnits mismatch");
        bytes32 reqId = launcher.unwrapRequestId();
        cQuote.finalizeUnwrap(reqId, uint64(m.pool), _proof(reqId));
        acl.cleanTransientStorage();

        if (abort) {
            vm.warp(launcher.finalizedAt() + launcher.ABORT_LAUNCH_DELAY());
            launcher.abortLaunch();
            acl.cleanTransientStorage();
            for (uint256 i; i < WALLETS; ++i) {
                if (!m.joined[i]) continue;
                vm.prank(_wallet(i));
                launcher.refund();
                acl.cleanTransientStorage();
                assertEq(_clearBalanceOf(_wallet(i)), m.funded[i], "abort refund mismatch");
            }
            return;
        }

        // Launch on OpenFour Core & verify winner/loser claims
        bytes memory a = _args("Cipher Token", "CIPH", address(usd), _raise(uint64(m.pool)), 0);
        launcher.launch(a, _sign(CORE_SIGNER_PK, address(launcher), a));
        acl.cleanTransientStorage();

        _checkClaims(launcher, m);
    }

    function _checkClaims(OpenFourPriceLauncher launcher, Model memory m) private {
        uint256 reserve = launcher.reservedUnits();
        uint256 leftover = launcher.leftoverUnits();
        assertGe(leftover, m.demand - m.pool, "leftover must include excess above clearing pool");

        for (uint256 i; i < WALLETS; ++i) {
            if (!m.joined[i]) continue;
            _checkOneClaim(launcher, m, i, reserve, leftover);
        }
    }

    function _checkOneClaim(
        OpenFourPriceLauncher launcher,
        Model memory m,
        uint256 i,
        uint256 reserve,
        uint256 leftover
    ) private {
        address user = _wallet(i);
        uint256 before = _clearBalanceOf(user);
        vm.prank(user);
        launcher.claim();
        acl.cleanTransientStorage();
        bool won = m.level[i] >= m.clearing;
        bytes32 shareH = launcher.shareToken() == address(0) ? bytes32(0) : _shareHandle(launcher, user);
        uint256 gotShare = _clear(shareH);
        uint256 gotBack = _clearBalanceOf(user) - before;
        uint256 expShare = won ? (m.credited[i] * reserve) / m.demand : 0;
        uint256 expBack = won ? (m.credited[i] * leftover) / m.demand : m.credited[i];
        assertEq(gotShare, expShare, "winner/loser share mismatch");
        assertEq(gotBack, expBack, "winner/loser quote return mismatch");
    }

    function _shareHandle(OpenFourPriceLauncher launcher, address user) private view returns (bytes32) {
        (bool ok, bytes memory ret) = launcher.shareToken().staticcall(abi.encodeWithSignature("confidentialBalanceOf(address)", user));
        require(ok);
        return abi.decode(ret, (bytes32));
    }

    function _proofs(bytes32[] memory handles) private returns (bytes memory proof) {
        (, proof) = decryptPublicWithSignatures(handles);
    }
}
