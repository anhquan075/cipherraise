// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {ShareMath} from "src/ShareMath.sol";
import {ShareMathTest} from "../unit/ShareMath.t.sol";
import {TaxVaultTest} from "../unit/TaxVault.t.sol";
import {CreatorVestingTest} from "../unit/CreatorVesting.t.sol";
import {BaseUnitTest} from "../unit/BaseUnitTest.sol";
import {SnapshotBase} from "./SnapshotBase.sol";

contract ShareMathFuzzTest is ShareMathTest, SnapshotBase {
    function setUp() public override(BaseUnitTest, ShareMathTest) {
        ShareMathTest.setUp();
    }

    function _connect() internal override(BaseUnitTest, SnapshotBase) {
        _connectSnapshot();
    }

    function testFuzz_proRataShareConservationAndUnderOneUnitLoss(uint64 a, uint64 b, uint64 reservedUnits) public {
        a = uint64(bound(a, 1, 1_000_000e6));
        b = uint64(bound(b, 1, 1_000_000e6));
        reservedUnits = uint64(bound(reservedUnits, 1, 500_000_000e6));
        uint64 total = uint64(uint256(a) + uint256(b));

        euint64 encA = FHE.asEuint64(a);
        euint64 encB = FHE.asEuint64(b);
        FHE.allowTransient(encA, address(harness));
        euint64 shareA = harness.computeShare(encA, reservedUnits, total);
        FHE.allowTransient(encB, address(harness));
        euint64 shareB = harness.computeShare(encB, reservedUnits, total);

        uint256 clearA = _clear(euint64.unwrap(shareA));
        uint256 clearB = _clear(euint64.unwrap(shareB));

        assertEq(clearA, (uint256(a) * uint256(reservedUnits)) / uint256(total));
        assertEq(clearB, (uint256(b) * uint256(reservedUnits)) / uint256(total));
        assertLe(clearA + clearB, reservedUnits, "sum of shares must never exceed reserve");
        assertLe(reservedUnits - (clearA + clearB), 2, "rounding loss must be under 1 unit per claimant");
    }
}

contract CountedUnitFuzzTest is Test {
    /// Every raise that can be created can also reach its crowd: a wallet at its limit always counts, a wallet with
    /// nothing never does, and an equal split of the minimum counts with room to spare.
    function testFuzz_countingUnitIsAlwaysReachable(uint64 minRaise, uint64 walletCap, uint16 crowd) public pure {
        minRaise = uint64(bound(minRaise, 1, type(uint64).max));
        walletCap = uint64(bound(walletCap, 1, type(uint64).max));
        crowd = uint16(bound(crowd, 1, type(uint16).max));
        uint256 unit = ShareMath.countedUnit(minRaise, walletCap, crowd);
        assertGe(unit, 1);
        assertLe(unit, walletCap);
        if (unit > 1) assertLe(unit * 4 * crowd, minRaise);
    }
}

contract TaxVaultFuzzTest is TaxVaultTest, SnapshotBase {
    function _connect() internal override(BaseUnitTest, SnapshotBase) {
        _connectSnapshot();
    }

    function testFuzz_claimPaysEntitlementDelta(uint64[5] memory waves) public {
        for (uint256 i; i < waves.length; ++i) {
            waves[i] = uint64(bound(waves[i], 0, 1e12));
        }
        _assertEntitlementMonotonic(5101, waves);
    }
}

contract CreatorVestingFuzzTest is CreatorVestingTest, SnapshotBase {
    function _connect() internal override(BaseUnitTest, SnapshotBase) {
        _connectSnapshot();
    }

    function testFuzz_trancheAndWrappedPartAlwaysAddUpToTheReserve(uint16 bps, uint32 duration) public {
        bps = uint16(bound(bps, 0, 2000));
        duration = bps == 0 ? 0 : uint32(bound(duration, THIRTY_DAYS, 4 * 365 days));

        ConfidentialCrowdLauncher launcher =
            _createLauncherWithConfig(_vestingConfig(bytes32(uint256(9100) + bps), bps, duration));
        _launch(launcher);

        address token = launcher.launchedToken();
        uint256 inWallet =
            launcher.vestingWallet() == address(0) ? 0 : IERC20(token).balanceOf(launcher.vestingWallet());
        uint256 inWrapper = IERC20(token).balanceOf(launcher.shareToken());

        assertEq(inWallet + inWrapper, DISTRIBUTED, "no token is lost or left behind");
        assertEq(IERC20(token).balanceOf(address(launcher)), 0);
        assertEq(inWrapper % RATE, 0, "the wrapper takes whole units, so there is no dust");
        assertEq(launcher.reservedUnits(), inWrapper / RATE);
        assertEq(inWallet, launcher.creatorTranche());
    }
}
