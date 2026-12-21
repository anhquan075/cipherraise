// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialCrowdLauncherFactory} from "src/ConfidentialCrowdLauncherFactory.sol";
import {ShareTokenDeployer} from "src/ShareTokenDeployer.sol";
import {CrowdTaxVaultFactory} from "src/vault/CrowdTaxVaultFactory.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {Erc20QuoteAdapter} from "src/quote/Erc20QuoteAdapter.sol";
import {MockACL, MockFHEVMExecutor, MockKMSVerifier} from "../mocks/FheMocks.sol";
import {PortalMock} from "../mocks/PortalMock.sol";
import {MockERC20} from "../mocks/MockERC20.sol";

/// @notice A wallet the fuzzer drives through the harness. A separate contract per wallet gives each one its own
///         `msg.sender`, so the launcher's per-wallet bookkeeping is exercised without cheatcodes.
contract EchidnaActor {
    uint256 internal constant RATE = 1e12;

    /// @dev Mint, wrap and send `amount6Dec` of the quote token to the launcher in one call, as a wallet would.
    function contribute(
        MockERC20 usd,
        ConfidentialQuoteToken cQuote,
        address launcher,
        uint64 amount6Dec
    ) external {
        uint256 raw = uint256(amount6Dec) * RATE;
        usd.mint(address(this), raw);
        usd.approve(address(cQuote), raw);
        euint64 wrapped = cQuote.wrap(address(this), raw);
        cQuote.confidentialTransferAndCall(launcher, wrapped, "");
    }

    function refund(address launcher) external {
        ConfidentialCrowdLauncher(payable(launcher)).refund();
    }
}

/// @title EchidnaLauncherHarness
/// @notice Property-based fuzzing of the raise lifecycle with the same mocked FHE stack the Foundry tests use.
///         It ports the two invariants of `FuzzAndInvariant.t.sol` to Echidna and runs them across arbitrary
///         sequences of contributions, closes, timeouts and refunds.
/// @dev The KMS signature step cannot be fuzzed (Echidna has no `vm.sign`), so the refund path is reached through
///      `abortStalledClose` (7 days after `close`), which the contract allows without any proof. The `finalize`
///      success path stays covered by the Foundry unit and fork tests.
contract EchidnaLauncherHarness {
    uint256 internal constant ACTORS = 3;
    uint64 internal constant HARD_CAP = 3_000e6;
    uint64 internal constant WALLET_CAP = 2_000e6;
    uint64 internal constant MIN_RAISE = 1_000e6;
    uint64 internal constant MAX_DEPOSIT = 3_000e6;

    MockACL internal acl;
    MockFHEVMExecutor internal executor;
    MockERC20 internal usd;
    ConfidentialQuoteToken internal cQuote;
    ConfidentialCrowdLauncher internal launcher;
    EchidnaActor[ACTORS] internal actors;

    /// @dev Total each wallet has ever sent in, in 6-decimal quote units (the fuzzer's own accounting).
    uint256[ACTORS] internal deposited;
    bool internal refundsStarted;

    constructor() payable {
        acl = new MockACL();
        executor = new MockFHEVMExecutor(acl);
        acl.setExecutor(address(executor));
        // The signer is never used: no property reaches `finalize`.
        MockKMSVerifier kms = new MockKMSVerifier(address(0xBEEF), 10901);
        CoprocessorConfig memory fheConfig = CoprocessorConfig({
            ACLAddress: address(acl),
            CoprocessorAddress: address(executor),
            KMSVerifierAddress: address(kms)
        });
        FHE.setCoprocessor(fheConfig);

        PortalMock portal = new PortalMock();
        usd = new MockERC20("Flap USD", "USD");
        cQuote = new ConfidentialQuoteToken("Confidential USD", "cUSD", "", IERC20(address(usd)), fheConfig);
        Erc20QuoteAdapter adapter = new Erc20QuoteAdapter(address(usd), address(cQuote));
        ShareTokenDeployer shareDeployer = new ShareTokenDeployer();

        address[] memory initialAdapters = new address[](1);
        initialAdapters[0] = address(adapter);
        CrowdTaxVaultFactory vaultFactory =
            new CrowdTaxVaultFactory(address(portal), address(0x90001), fheConfig, initialAdapters);
        ConfidentialCrowdLauncherFactory factory = new ConfidentialCrowdLauncherFactory(
            address(portal), address(0x90001), address(vaultFactory), address(shareDeployer), fheConfig, initialAdapters
        );

        RaiseConfig memory cfg = RaiseConfig({
            name: "Cipher Token",
            symbol: "CIPH",
            meta: "ipfs://cipher-meta",
            salt: bytes32(uint256(7001)),
            minRaise: MIN_RAISE,
            hardCap: HARD_CAP,
            walletCap: WALLET_CAP,
            saleDuration: 30 days,
            quoteAdapter: address(adapter),
            vaultFactory: address(vaultFactory),
            auditor: address(0),
            creatorBps: 0,
            vestingDuration: 0,
            minContributors: 0
        });
        launcher = ConfidentialCrowdLauncher(
            payable(portal.newLauncher{value: portal.SALT_LOCK_FEE()}(address(factory), abi.encode(cfg)))
        );
        acl.cleanTransientStorage();

        for (uint256 i = 0; i < ACTORS; i++) {
            actors[i] = new EchidnaActor();
        }
    }

    // ---------------------------------------------------------------- fuzzed actions

    /// @notice A wallet contributes. Amounts above the caps are allowed on purpose: the contract must refuse
    ///         the excess (silently, as the confidential token cannot revert on a hidden amount).
    function contribute(uint8 who, uint64 amount6Dec) external {
        uint256 i = who % ACTORS;
        // Bias a share of the calls to the amounts where cap logic breaks: the wallet cap, one over, one unit, the hard-cap room.
        uint256 pick = uint256(amount6Dec) % 8;
        if (pick == 0) amount6Dec = WALLET_CAP;
        else if (pick == 1) amount6Dec = WALLET_CAP + 1;
        else if (pick == 2) amount6Dec = 1;
        else if (pick == 3 || pick == 4) {
            // Exactly the room left under the hard cap, or one unit more than that.
            uint256 room = HARD_CAP - _clear(launcher.totalRaised());
            amount6Dec = uint64(room == 0 ? 1 : room + (pick == 4 ? 1 : 0));
        }
        else amount6Dec = uint64(1 + (uint256(amount6Dec) % MAX_DEPOSIT));
        try actors[i].contribute(usd, cQuote, address(launcher), amount6Dec) {
            deposited[i] += amount6Dec;
        } catch {}
        acl.cleanTransientStorage();
    }

    /// @notice Anyone closes the raise once the deadline has passed.
    function close() external {
        try launcher.close() {} catch {}
        acl.cleanTransientStorage();
    }

    /// @notice Anyone opens refunds if the close was never finalized within the timeout.
    function abortStalledClose() external {
        try launcher.abortStalledClose() {
            refundsStarted = true;
        } catch {}
        acl.cleanTransientStorage();
    }

    /// @notice A wallet pulls its refund.
    function refund(uint8 who) external {
        try actors[who % ACTORS].refund(address(launcher)) {} catch {}
        acl.cleanTransientStorage();
    }

    // ---------------------------------------------------------------- properties

    /// @dev No wallet ever holds more than the per-wallet cap, whatever it sent.
    function echidna_wallet_cap_never_exceeded() external view returns (bool) {
        for (uint256 i = 0; i < ACTORS; i++) {
            if (_clear(launcher.contributions(address(actors[i]))) > WALLET_CAP) return false;
        }
        return true;
    }

    /// @dev The total never passes the hard cap.
    function echidna_hard_cap_never_exceeded() external view returns (bool) {
        return _clear(launcher.totalRaised()) <= HARD_CAP;
    }

    /// @dev Until refunds begin, the per-wallet amounts add up exactly to the recorded total.
    function echidna_contributions_sum_to_total_before_refunds() external view returns (bool) {
        if (refundsStarted) return true;
        uint256 sum;
        for (uint256 i = 0; i < ACTORS; i++) {
            sum += _clear(launcher.contributions(address(actors[i])));
        }
        return sum == _clear(launcher.totalRaised());
    }

    /// @dev The launcher's confidential balance always equals the sum of what wallets still have in it.
    function echidna_launcher_balance_equals_open_contributions() external view returns (bool) {
        uint256 sum;
        for (uint256 i = 0; i < ACTORS; i++) {
            sum += _clear(launcher.contributions(address(actors[i])));
        }
        return sum == _clear(cQuote.confidentialBalanceOf(address(launcher)));
    }

    /// @dev Nothing is created or lost: for every wallet, what it holds plus what it has in the raise equals
    ///      what it sent in. After a refund the second term is zero and the first returns to the full deposit.
    function echidna_wallet_funds_conserved() external view returns (bool) {
        for (uint256 i = 0; i < ACTORS; i++) {
            uint256 held = _clear(cQuote.confidentialBalanceOf(address(actors[i])));
            uint256 inRaise = _clear(launcher.contributions(address(actors[i])));
            if (held + inRaise != deposited[i]) return false;
        }
        return true;
    }

    function _clear(euint64 handle) internal view returns (uint256) {
        bytes32 raw = euint64.unwrap(handle);
        return raw == bytes32(0) ? 0 : executor.clearValue(raw);
    }
}
