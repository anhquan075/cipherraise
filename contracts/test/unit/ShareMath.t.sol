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

    /// Encrypts and computes in one call, as a claim does: a new ciphertext is usable only in its own transaction.
    function computeShare(uint64 contribution, uint64 reservedUnits, uint64 revealedTotal)
        external
        returns (euint64 share)
    {
        share = ShareMath.computeShare(FHE.asEuint64(contribution), reservedUnits, revealedTotal);
        FHE.allow(share, msg.sender);
    }
}

contract ShareMathTest is BaseUnitTest {
    ShareMathHarness internal harness;

    function setUp() public virtual override {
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

        vm.expectRevert(ShareMath.ZeroTotal.selector);
        harness.computeShare(100, 500_000_000e6, 0);
    }
}
