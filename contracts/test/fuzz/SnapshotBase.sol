// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {BaseUnitTest, IZamaACL} from "../unit/BaseUnitTest.sol";

/// @notice The same setup as `BaseUnitTest`, without a network. Flap's Portal, quote USD, WBNB, PancakeSwap and the
///         OpenFour Core are loaded from `fixtures/partners.json`: their real bytecode and storage at the block the
///         fork tests are pinned to, written by `scripts/partner-snapshot.py`. Zama's test kit supplies its contracts.
/// @dev For randomised tests. On a fork each new ciphertext handle is a storage slot nobody has read, so every random
///      run would wait on the RPC. A slot missing from the snapshot reads as zero, so the fork suites stay the proof
///      that a path works on the real chain.
library Snapshot {
    string internal constant PARTNERS = "/test/fixtures/partners.json";
    uint256 internal constant TIMESTAMP = 1_798_600_000;
}

abstract contract SnapshotBase is BaseUnitTest {
    function _connect() internal virtual override {
        _connectSnapshot();
    }

    function _connectSnapshot() internal {
        vm.loadAllocs(string.concat(vm.projectRoot(), Snapshot.PARTNERS));
        vm.warp(Snapshot.TIMESTAMP);
        vm.roll(FORK_BLOCK);
        vm.chainId(97);
        FhevmChain memory chain = cleartextChain("bnb_smart_chain_testnet");
        acl = IZamaACL(chain.acl);
        fheConfig = CoprocessorConfig({
            ACLAddress: chain.acl, CoprocessorAddress: chain.fhevmExecutor, KMSVerifierAddress: chain.kmsVerifier
        });
        FHE.setCoprocessor(fheConfig);
        disableHCULimits();
    }
}
