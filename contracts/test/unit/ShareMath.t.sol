// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {ShareMath} from "src/ShareMath.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

contract ShareMathHarness {
    constructor(CoprocessorConfig memory fheConfig_) {
        FHE.setCoprocessor(fheConfig_);
    }

    function quoteToWei(uint64 units6, uint256 rate) external pure returns (uint256) {
        return ShareMath.quoteToWei(units6, rate);
    }

    function tokenToUnits(uint256 rawTokens, uint256 tokenRate) external pure returns (uint64) {
        return ShareMath.tokenToUnits(rawTokens, tokenRate);
    }

    function computeShare(euint64 contribution, uint64 reservedUnits, uint64 revealedTotal)
        external
        returns (euint64)
    {
        return ShareMath.computeShare(contribution, reservedUnits, revealedTotal);
    }

    function splitRelayerTip(euint64 grossShare, uint16 relayerFeeBps)
        external
        returns (euint64 recipientAmount, euint64 relayerAmount)
    {
        return ShareMath.splitRelayerTip(grossShare, relayerFeeBps);
    }
}

contract ShareMathTest is BaseUnitTest {
    ShareMathHarness internal harness;

    function setUp() public override {
        super.setUp();
        harness = new ShareMathHarness(fheConfig);
    }

    function test_unitConversionsAndReverts() public {
        assertEq(harness.quoteToWei(5_000_000, 1e12), 5 ether);
        assertEq(harness.tokenToUnits(500_000_000 ether, 1e12), 500_000_000e6);

        vm.expectRevert(ShareMath.ZeroRate.selector);
        harness.quoteToWei(100, 0);

        vm.expectRevert(ShareMath.ZeroRate.selector);
        harness.tokenToUnits(100, 0);

        euint64 c = FHE.asEuint64(100);
        FHE.allowTransient(c, address(harness));
        vm.expectRevert(ShareMath.ZeroTotal.selector);
        harness.computeShare(c, 500_000_000e6, 0);
    }

    function testFuzz_proRataShareConservationAndUnderOneUnitLoss(
        uint64 a,
        uint64 b,
        uint64 reservedUnits
    ) public {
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

        uint256 clearA = executor.clearValue(euint64.unwrap(shareA));
        uint256 clearB = executor.clearValue(euint64.unwrap(shareB));

        assertEq(clearA, (uint256(a) * uint256(reservedUnits)) / uint256(total));
        assertEq(clearB, (uint256(b) * uint256(reservedUnits)) / uint256(total));
        assertLe(clearA + clearB, reservedUnits, "sum of shares must never exceed reserve");
        assertLe(reservedUnits - (clearA + clearB), 2, "rounding loss must be under 1 unit per claimant");
    }

    function testFuzz_relayerTipSplitConservationAndBound(uint64 gross, uint16 feeBps) public {
        gross = uint64(bound(gross, 0, type(uint64).max / 10_000));
        feeBps = uint16(bound(feeBps, 0, 500));

        euint64 encGross = FHE.asEuint64(gross);
        FHE.allowTransient(encGross, address(harness));
        (euint64 recipientAmt, euint64 relayerAmt) = harness.splitRelayerTip(encGross, feeBps);

        uint256 clearRec = executor.clearValue(euint64.unwrap(recipientAmt));
        uint256 clearRel = executor.clearValue(euint64.unwrap(relayerAmt));
        assertEq(clearRec + clearRel, gross, "split must conserve gross amount");
        assertEq(clearRel, (uint256(gross) * uint256(feeBps)) / 10_000);
    }

    function test_relayerTipAbove500BpsReverts() public {
        euint64 encGross = FHE.asEuint64(1000e6);
        FHE.allowTransient(encGross, address(harness));
        vm.expectRevert(abi.encodeWithSelector(ShareMath.RelayerFeeTooHigh.selector, uint16(501)));
        harness.splitRelayerTip(encGross, 501);
    }
}
