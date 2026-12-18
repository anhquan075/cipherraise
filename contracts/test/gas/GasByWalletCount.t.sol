// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {console} from "forge-std/console.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ConfidentialCrowdLauncher} from "src/ConfidentialCrowdLauncher.sol";
import {BaseUnitTest} from "../unit/BaseUnitTest.sol";

/// @notice Measures EVM gas for each raise step at several wallet counts.
/// @dev FHE runs on the Foundry mock coprocessor (`test/mocks/FheMocks.sol`), so these figures show how cost
///      scales with wallet count and what the non-FHE logic costs. They are NOT live coprocessor figures:
///      the live gas for one wallet is recorded in `apps/web/src/data/bsc-testnet.json`.
///      Output rows are markdown table lines starting with `|`; `scripts/gas-table.sh` extracts them and runs
///      with `--isolate`, so each step is its own transaction with cold storage, as on chain.
contract GasByWalletCount is BaseUnitTest {
    uint64 internal constant PER_WALLET = 10e6;

    struct Row {
        uint256 contributeFirst;
        uint256 contributeLast;
        uint256 close;
        uint256 finalize;
        uint256 finalizeUnwrap;
        uint256 launch;
        uint256 claimFirst;
        uint256 claimLast;
        uint256 claimTo;
    }

    function test_gas_1_wallet() public {
        _measure(1, 9001);
    }

    function test_gas_10_wallets() public {
        _measure(10, 9010);
    }

    function test_gas_50_wallets() public {
        _measure(50, 9050);
    }

    function test_gas_100_wallets() public {
        _measure(100, 9100);
    }

    function _measure(uint256 n, uint256 salt) internal {
        // The wallet cap may not exceed the hard cap, so one wallet still needs room for a full wallet cap.
        uint64 hardCap = uint64(n < 2 ? 2 : n) * PER_WALLET * 2;
        ConfidentialCrowdLauncher launcher = _createLauncher(bytes32(salt), PER_WALLET, hardCap, PER_WALLET * 4, 1 days);

        Row memory r;
        address[] memory wallets = new address[](n);
        for (uint256 i = 0; i < n; i++) {
            wallets[i] = vm.addr(0x5000 + i);
            euint64 wrapped = _wrap(wallets[i], PER_WALLET);
            vm.startPrank(wallets[i]);
            uint256 g = gasleft();
            cQuote.confidentialTransferAndCall(address(launcher), wrapped, "");
            g -= gasleft();
            vm.stopPrank();
            acl.cleanTransientStorage();
            if (i == 0) r.contributeFirst = g;
            if (i == n - 1) r.contributeLast = g;
        }

        uint64 total = uint64(n) * PER_WALLET;
        vm.warp(launcher.saleDeadline());
        uint256 g0 = gasleft();
        launcher.close();
        r.close = g0 - gasleft();

        bytes32 totalHandle = euint64.unwrap(launcher.totalRaised());
        bytes memory closeProof = kms.signDecryptionProof(vm, KMS_SIGNER_PK, totalHandle, total);
        g0 = gasleft();
        launcher.finalize(total, closeProof);
        r.finalize = g0 - gasleft();

        bytes32 reqId = launcher.unwrapRequestId();
        if (reqId != bytes32(0)) {
            bytes memory unwrapProof = kms.signDecryptionProof(vm, KMS_SIGNER_PK, reqId, total);
            g0 = gasleft();
            cQuote.finalizeUnwrap(reqId, total, unwrapProof);
            r.finalizeUnwrap = g0 - gasleft();
        }

        g0 = gasleft();
        launcher.launch();
        r.launch = g0 - gasleft();

        // claim: first and last wallet; the last wallet redirects with claimTo when n > 1 so both entrypoints run.
        vm.prank(wallets[0]);
        g0 = gasleft();
        launcher.claim();
        r.claimFirst = g0 - gasleft();
        acl.cleanTransientStorage();

        vm.prank(wallets[n - 1]);
        g0 = gasleft();
        if (n > 1) {
            launcher.claimTo(address(uint160(0xF00D00 + n)));
            r.claimTo = g0 - gasleft();
            r.claimLast = r.claimTo;
        } else {
            r.claimLast = r.claimFirst;
        }
        acl.cleanTransientStorage();

        // The numbers only mean something if the raise really ran to the end.
        assertEq(launcher.contributorCount(), n, "every wallet contributed");
        assertEq(launcher.revealedTotal(), total, "the revealed total is the sum of the contributions");
        assertEq(uint8(launcher.state()), uint8(ConfidentialCrowdLauncher.RaiseState.Launched), "the raise launched");
        assertTrue(launcher.claimed(wallets[0]) && launcher.claimed(wallets[n - 1]), "first and last claimed");

        _printRow(n, r);
    }

    /// @dev Printed outside `_measure` so the row never shares a stack frame with the measurement locals.
    function _printRow(uint256 n, Row memory r) internal pure {
        string memory contribute =
            string.concat(vm.toString(r.contributeFirst), " | ", vm.toString(r.contributeLast));
        string memory lifecycle = string.concat(
            vm.toString(r.close), " | ", vm.toString(r.finalize), " | ", vm.toString(r.finalizeUnwrap)
        );
        // A single wallet has no second claimant to redirect, so `claimTo` is not run for it.
        string memory claimTo = r.claimTo == 0 ? "n/a" : vm.toString(r.claimTo);
        string memory tail = string.concat(vm.toString(r.launch), " | ", vm.toString(r.claimFirst), " | ", claimTo);
        console.log(string.concat("| ", vm.toString(n), " | ", contribute, " | ", lifecycle, " | ", tail, " |"));
    }
}
