// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Vm} from "forge-std/Vm.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {VestingWallet} from "@openzeppelin/contracts/finance/VestingWallet.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {BaseUnitTest} from "./BaseUnitTest.sol";

contract CreatorVestingTest is BaseUnitTest {
    uint32 internal constant THIRTY_DAYS = 30 days;
    uint256 internal constant DISTRIBUTED = 500_000_000 ether;

    function _vestingConfig(bytes32 salt, uint16 bps, uint32 duration) internal view returns (RaiseConfig memory cfg) {
        cfg = _defaultConfig(salt, 500e6, 2000e6, 1000e6, 1 days);
        cfg.creatorBps = bps;
        cfg.vestingDuration = duration;
    }

    /// Creation that must fail: the revert expectation is set after the fee is read so it binds to the creation call.
    function _expectCreationReverts(RaiseConfig memory cfg, bytes4 selector) internal {
        uint256 fee = portal.SALT_LOCK_FEE();
        vm.prank(creator);
        vm.expectRevert(selector);
        portal.newLauncher{value: fee}(address(factory), abi.encode(cfg));
    }

    function _launch(ConfidentialCrowdLauncher launcher) internal {
        _wrapAndContribute(alice, launcher, 600e6);
        _wrapAndContribute(bob, launcher, 400e6);
        _finalizeAndUnwrap(launcher, 1000e6);
        launcher.launch();
    }

    // ---- initialize validation ----

    function test_theCreatorShareIsCappedAndNeedsADuration() public {
        bytes4 invalid = ConfidentialCrowdLauncher.InvalidVesting.selector;

        // Above 20%
        RaiseConfig memory cfg = _vestingConfig(bytes32(uint256(9001)), 2001, THIRTY_DAYS);
        _expectCreationReverts(cfg, invalid);

        // A share with no duration
        cfg = _vestingConfig(bytes32(uint256(9002)), 1000, 0);
        _expectCreationReverts(cfg, invalid);

        // A duration with no share
        cfg = _vestingConfig(bytes32(uint256(9003)), 0, THIRTY_DAYS);
        _expectCreationReverts(cfg, invalid);

        // Shorter than the minimum, longer than the maximum
        cfg = _vestingConfig(bytes32(uint256(9004)), 1000, THIRTY_DAYS - 1);
        _expectCreationReverts(cfg, invalid);
        cfg = _vestingConfig(bytes32(uint256(9005)), 1000, uint32(4 * 365 days) + 1);
        _expectCreationReverts(cfg, invalid);
    }

    function test_theLimitsAreAcceptedExactly() public {
        ConfidentialCrowdLauncher a = _createLauncherWithConfig(_vestingConfig(bytes32(uint256(9011)), 2000, THIRTY_DAYS));
        assertEq(a.creatorBps(), 2000);
        assertEq(a.vestingDuration(), THIRTY_DAYS);

        ConfidentialCrowdLauncher b =
            _createLauncherWithConfig(_vestingConfig(bytes32(uint256(9012)), 1, uint32(4 * 365 days)));
        assertEq(b.vestingDuration(), uint32(4 * 365 days));
        assertEq(b.vestingWallet(), address(0), "no wallet exists before launch");
    }

    // ---- launch ----

    function test_launchCutsTheTrancheAndWrapsTheRest() public {
        ConfidentialCrowdLauncher launcher =
            _createLauncherWithConfig(_vestingConfig(bytes32(uint256(9021)), 1000, 90 days));
        vm.recordLogs();
        _launch(launcher);

        address token = launcher.launchedToken();
        address wallet = launcher.vestingWallet();
        address cToken = launcher.shareToken();
        uint256 tranche = (DISTRIBUTED * 1000) / 10_000;

        assertTrue(wallet != address(0));
        assertEq(IERC20(token).balanceOf(wallet), tranche, "wallet holds exactly the tranche");
        assertEq(IERC20(token).balanceOf(cToken), DISTRIBUTED - tranche, "wrapper holds the rest");
        assertEq(IERC20(token).balanceOf(address(launcher)), 0, "the launcher keeps no plain tokens");
        assertEq(launcher.reservedTokens(), DISTRIBUTED, "reservedTokens stays the amount the Portal sent");
        assertEq(launcher.creatorTranche(), tranche);
        assertEq(launcher.reservedUnits(), (DISTRIBUTED - tranche) / RATE);

        VestingWallet vesting = VestingWallet(payable(wallet));
        assertEq(vesting.owner(), creator, "the creator is the beneficiary");
        assertEq(vesting.start(), block.timestamp);
        assertEq(vesting.duration(), 90 days);

        // The launcher emits one event naming the wallet and the schedule.
        Vm.Log[] memory logs = vm.getRecordedLogs();
        uint256 seen;
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].topics[0] == keccak256("CreatorTrancheVested(address,uint256,uint64,uint32)")) ++seen;
        }
        assertEq(seen, 1);
    }

    function test_contributorsClaimOnlyFromTheWrappedPart() public {
        ConfidentialCrowdLauncher launcher =
            _createLauncherWithConfig(_vestingConfig(bytes32(uint256(9022)), 2000, THIRTY_DAYS));
        _launch(launcher);

        // 80% of the distributed supply is left for contributors: 400_000_000 tokens in 6-decimal units.
        vm.prank(alice);
        launcher.claim();
        vm.prank(bob);
        launcher.claim();
        acl.cleanTransientStorage();

        assertEq(_clearShareBalanceOf(launcher, alice), 240_000_000e6, "60% of the wrapped part");
        assertEq(_clearShareBalanceOf(launcher, bob), 160_000_000e6, "40% of the wrapped part");
    }

    function test_noCreatorShareBehavesExactlyAsBefore() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(9023)), 500e6, 2000e6, 1000e6, 1 days);
        _launch(launcher);

        assertEq(launcher.vestingWallet(), address(0), "no wallet is deployed");
        assertEq(launcher.creatorTranche(), 0);
        assertEq(IERC20(launcher.launchedToken()).balanceOf(launcher.shareToken()), DISTRIBUTED);
        assertEq(launcher.reservedUnits(), DISTRIBUTED / RATE);
    }

    function test_theCreatorReleasesLinearlyAndNobodyElseIsPaid() public {
        ConfidentialCrowdLauncher launcher =
            _createLauncherWithConfig(_vestingConfig(bytes32(uint256(9024)), 1000, 100 days));
        _launch(launcher);
        address token = launcher.launchedToken();
        VestingWallet vesting = VestingWallet(payable(launcher.vestingWallet()));
        uint256 tranche = launcher.creatorTranche();

        assertEq(vesting.releasable(token), 0, "nothing is releasable at the start");

        vm.warp(vesting.start() + 25 days);
        assertEq(vesting.releasable(token), tranche / 4);

        // Anyone may trigger a release, but the tokens only ever go to the creator.
        vm.prank(alice);
        vesting.release(token);
        assertEq(IERC20(token).balanceOf(creator), tranche / 4);
        assertEq(IERC20(token).balanceOf(alice), 0);

        vm.warp(vesting.start() + 100 days);
        vesting.release(token);
        assertEq(IERC20(token).balanceOf(creator), tranche);
        assertEq(IERC20(token).balanceOf(address(vesting)), 0);
    }

    function testFuzz_trancheAndWrappedPartAlwaysAddUpToTheReserve(uint16 bps, uint32 duration) public {
        bps = uint16(bound(bps, 0, 2000));
        duration = bps == 0 ? 0 : uint32(bound(duration, THIRTY_DAYS, 4 * 365 days));

        ConfidentialCrowdLauncher launcher =
            _createLauncherWithConfig(_vestingConfig(bytes32(uint256(9100) + bps), bps, duration));
        _launch(launcher);

        address token = launcher.launchedToken();
        uint256 inWallet = launcher.vestingWallet() == address(0) ? 0 : IERC20(token).balanceOf(launcher.vestingWallet());
        uint256 inWrapper = IERC20(token).balanceOf(launcher.shareToken());

        assertEq(inWallet + inWrapper, DISTRIBUTED, "no token is lost or left behind");
        assertEq(IERC20(token).balanceOf(address(launcher)), 0);
        assertEq(inWrapper % RATE, 0, "the wrapper takes whole units, so there is no dust");
        assertEq(launcher.reservedUnits(), inWrapper / RATE);
        assertEq(inWallet, launcher.creatorTranche());
    }

    // ---- descriptions ----

    function test_onChainDescriptionsDoNotOverclaim() public {
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(uint256(9031)), 500e6, 2000e6, 1000e6, 1 days);
        string memory text = launcher.description();

        assertFalse(_contains(text, "only the total"), "the total is not the only thing public");
        assertTrue(_contains(text, "wallet addresses are public"));
        assertTrue(_contains(text, "creator tranche"), "the tranche is disclosed where Flap users read");

        string memory schema = factory.launcherDataSchema().description;
        assertFalse(_contains(schema, "only the total"));
        assertTrue(_contains(schema, "wallet addresses are public"));
        assertEq(factory.launcherDataSchema().fields.length, 14);
        assertEq(factory.launcherDataSchema().fields[11].name, "creatorBps");
        assertEq(factory.launcherDataSchema().fields[12].name, "vestingDuration");
        assertEq(factory.launcherDataSchema().fields[13].name, "minContributors");
    }

    function _contains(string memory haystack, string memory needle) internal pure returns (bool) {
        bytes memory h = bytes(haystack);
        bytes memory n = bytes(needle);
        if (n.length > h.length) return false;
        for (uint256 i; i + n.length <= h.length; ++i) {
            bool same = true;
            for (uint256 j; j < n.length; ++j) {
                if (h[i + j] != n[j]) {
                    same = false;
                    break;
                }
            }
            if (same) return true;
        }
        return false;
    }
}
