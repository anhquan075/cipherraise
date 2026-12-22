// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ConfidentialCrowdLauncher, RaiseConfig} from "src/ConfidentialCrowdLauncher.sol";
import {ConfidentialCrowdLauncherFactory} from "src/ConfidentialCrowdLauncherFactory.sol";
import {ShareTokenDeployer} from "src/ShareTokenDeployer.sol";
import {CrowdTaxVault} from "src/vault/CrowdTaxVault.sol";
import {CrowdTaxVaultFactory} from "src/vault/CrowdTaxVaultFactory.sol";
import {ConfidentialQuoteToken} from "src/quote/ConfidentialQuoteToken.sol";
import {Erc20QuoteAdapter} from "src/quote/Erc20QuoteAdapter.sol";
import {IPortal} from "src/flap/IPortal.sol";
import {LaunchVaultAddresses} from "src/flap/LaunchVaultAddresses.sol";

/// @dev The part of Zama's ACL the tests read. `cleanTransientStorage` ends a "transaction": Foundry runs a whole
///      test in one, so without it a permission granted for one call would leak into the next.
interface IZamaACL {
    function cleanTransientStorage() external;
    function isAllowed(bytes32 handle, address account) external view returns (bool);
    function persistAllowed(bytes32 handle, address account) external view returns (bool);
    function isAllowedForDecryption(bytes32 handle) external view returns (bool);
}

interface IProxyAdminOwner {
    function owner() external view returns (address);
}

/// @notice Every test here runs on a fork of BSC testnet against the contracts our partners run there: Zama's ACL,
///         executor and KMS verifier (through Zama's own Foundry kit), Flap's Portal and Flap's quote USD. Only
///         CipherRaise's contracts are deployed by the test. Nothing is sent on chain.
/// @dev What a fork cannot do is run Zama's off-chain coprocessor and key service. The kit replays the
///      computation in clear and registers its own signers, so permission checks and proof checks are the real ones.
abstract contract BaseUnitTest is TestFhevm {
    address internal constant PORTAL_PROXY_ADMIN = 0x0000Ed588dfc01749C20bA69b5f8c77d706E0000;
    address internal constant FLAP_TOKEN_IMPL = 0x7777c57ff7dc441c1715b2e36fa581c48B782222;
    address internal constant FLAP_USD = 0x190C989D5665a0e404B444b53CAE9AbCfb600157;
    address internal constant WBNB = 0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd;
    /// @dev Pinned, so every run sees the same chain and later runs read it from Foundry's disk cache.
    uint256 internal constant FORK_BLOCK = 149_965_000;
    uint256 internal constant RATE = 1e12;

    uint256 internal constant ALICE_PK = 0xA11CE111;
    uint256 internal constant BOB_PK = 0xB0B222;
    uint256 internal constant CAROL_PK = 0xCA401333;

    IZamaACL internal acl;
    CoprocessorConfig internal fheConfig;

    IPortal internal portal;
    IERC20 internal usd;
    ConfidentialQuoteToken internal cQuote;
    Erc20QuoteAdapter internal adapter;
    ShareTokenDeployer internal shareDeployer;
    CrowdTaxVaultFactory internal vaultFactory;
    ConfidentialCrowdLauncherFactory internal factory;

    address internal guardian;
    address internal creator = address(0xC0001);
    address internal alice;
    address internal bob;
    address internal carol;
    address internal auditor = address(0xD0001);

    function _connect() internal virtual {
        FhevmChain memory chain = getFhevmChain("bnb_smart_chain_testnet");
        chain.rpcUrl = vm.envOr("BSC_TESTNET_RPC_URL", string("https://bsc-testnet-rpc.publicnode.com"));
        fhevm.createSelectFork(chain, vm.envOr("BSC_TESTNET_FORK_BLOCK", FORK_BLOCK));
        acl = IZamaACL(chain.acl);
        fheConfig = CoprocessorConfig({
            ACLAddress: chain.acl, CoprocessorAddress: chain.fhevmExecutor, KMSVerifierAddress: chain.kmsVerifier
        });
        FHE.setCoprocessor(fheConfig);
        // One test runs many transactions' worth of FHE work, so the per-transaction limits do not apply to it.
        disableHCULimits();
    }

    function setUp() public virtual override {
        _connect();

        alice = vm.addr(ALICE_PK);
        bob = vm.addr(BOB_PK);
        carol = vm.addr(CAROL_PK);

        portal = IPortal(LaunchVaultAddresses.hub());
        guardian = LaunchVaultAddresses.guardian();
        usd = IERC20(FLAP_USD);
        cQuote = new ConfidentialQuoteToken("Confidential USD", "cUSD", "", IERC20(address(usd)), fheConfig);
        adapter = new Erc20QuoteAdapter(address(usd), address(cQuote));
        shareDeployer = new ShareTokenDeployer();

        address[] memory initialAdapters = new address[](1);
        initialAdapters[0] = address(adapter);

        vaultFactory = new CrowdTaxVaultFactory(address(portal), guardian, fheConfig, initialAdapters);
        factory = new ConfidentialCrowdLauncherFactory(
            address(portal), guardian, address(vaultFactory), address(shareDeployer), fheConfig, initialAdapters
        );

        // Flap opens the Portal to a launcher factory by giving it a liquidity floor. The tests raise less than the
        // full floor, so its owner grants the reduced one here. `_setFloorMultiplier(10_000)` undoes it.
        _setFloorMultiplier(MIN_FLOOR_BPS);

        vm.deal(creator, 10 ether);
        vm.deal(alice, 10 ether);
        vm.deal(bob, 10 ether);
        vm.deal(carol, 10 ether);
    }

    uint16 internal constant MIN_FLOOR_BPS = 100;

    function _setFloorMultiplier(uint16 bps) internal {
        vm.prank(IProxyAdminOwner(PORTAL_PROXY_ADMIN).owner());
        portal.setLauncherFactoryMultiplier(address(factory), bps, true);
    }

    /// @dev Finds a salt that gives Flap's tax token its `7777` ending, as the app does before a creation.
    function _mineSalt(bytes32 seed) internal view returns (bytes32 salt) {
        address hub = address(portal);
        bytes32 initHash = keccak256(
            abi.encodePacked(
                hex"3d602d80600a3d3981f3363d3d373d3d3d363d73", FLAP_TOKEN_IMPL, hex"5af43d82803e903d91602b57fd5bf3"
            )
        );
        assembly ("memory-safe") {
            let m := mload(0x40)
            mstore8(m, 0xff)
            mstore(add(m, 0x01), shl(96, hub))
            mstore(add(m, 0x35), initHash)
            mstore(0x00, seed)
            for { let i := 0 } 1 { i := add(i, 1) } {
                mstore(0x20, i)
                salt := keccak256(0x00, 0x40)
                mstore(add(m, 0x15), salt)
                if eq(and(keccak256(m, 0x55), 0xffff), 0x7777) { break }
            }
        }
        require(
            uint16(uint160(Clones.predictDeterministicAddress(FLAP_TOKEN_IMPL, salt, hub))) == 0x7777, "bad mined salt"
        );
    }

    function _mintUsd(address to, uint256 amount) internal {
        deal(address(usd), to, usd.balanceOf(to) + amount);
    }

    /// @dev What a sealed handle holds. Reads past permissions, for checking results only.
    function _clear(bytes32 handle) internal returns (uint256) {
        return handle == bytes32(0) ? 0 : plaintextOf(euint64.wrap(handle));
    }

    /// @dev A KMS proof for the real value of `handle`. It reverts unless the contract made the handle public.
    function _proof(bytes32 handle) internal returns (bytes memory proof) {
        (, proof) = decryptPublicWithSignatures(euint64.wrap(handle));
    }

    function _defaultConfig(bytes32 salt, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint32 duration)
        internal
        view
        returns (RaiseConfig memory)
    {
        return RaiseConfig({
            name: "Cipher Token",
            symbol: "CIPH",
            meta: "ipfs://cipher-meta",
            salt: _mineSalt(salt),
            minRaise: minRaise,
            hardCap: hardCap,
            walletCap: walletCap,
            saleDuration: duration,
            quoteAdapter: address(adapter),
            vaultFactory: address(vaultFactory),
            auditor: address(0),
            creatorBps: 0,
            vestingDuration: 0,
            minContributors: 0
        });
    }

    function _createLauncherWithConfig(RaiseConfig memory cfg) internal returns (ConfidentialCrowdLauncher launcher) {
        uint256 fee = portal.SALT_LOCK_FEE();
        vm.startPrank(creator);
        address addr = portal.newLauncher{value: fee}(address(factory), abi.encode(cfg));
        vm.stopPrank();
        acl.cleanTransientStorage();
        launcher = ConfidentialCrowdLauncher(payable(addr));
    }

    function _createLauncher(bytes32 salt, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint32 duration)
        internal
        returns (ConfidentialCrowdLauncher launcher)
    {
        return _createLauncherWithConfig(_defaultConfig(salt, minRaise, hardCap, walletCap, duration));
    }

    function _wrap(address user, uint64 amount6Dec) internal returns (euint64 wrapped) {
        uint256 raw = uint256(amount6Dec) * RATE;
        _mintUsd(user, raw);
        vm.startPrank(user);
        usd.approve(address(cQuote), raw);
        wrapped = cQuote.wrap(user, raw);
        vm.stopPrank();
    }

    function _wrapAndContribute(address user, ConfidentialCrowdLauncher launcher, uint64 amount6Dec) internal {
        euint64 wrapped = _wrap(user, amount6Dec);
        vm.startPrank(user);
        cQuote.confidentialTransferAndCall(address(launcher), wrapped, "");
        vm.stopPrank();
        acl.cleanTransientStorage();
    }

    function _finalizeAndUnwrap(ConfidentialCrowdLauncher launcher, uint64 expectedTotal) internal {
        vm.warp(launcher.saleDeadline());
        launcher.close();
        bytes32 totalHandle = euint64.unwrap(launcher.totalRaised());
        assertEq(_clear(totalHandle), expectedTotal, "public value after close");
        bytes memory closeProof = _proof(totalHandle);
        launcher.finalize(expectedTotal, closeProof);

        bytes32 reqId = launcher.unwrapRequestId();
        if (reqId != bytes32(0)) {
            uint64 pool = uint64(_clear(reqId));
            bytes memory unwrapProof = _proof(reqId);
            cQuote.finalizeUnwrap(reqId, pool, unwrapProof);
        }
    }

    function _clearBalanceOf(address holder) internal returns (uint256) {
        return _clear(euint64.unwrap(cQuote.confidentialBalanceOf(holder)));
    }

    function _clearShareBalanceOf(ConfidentialCrowdLauncher launcher, address holder) internal returns (uint256) {
        ConfidentialQuoteToken cToken = ConfidentialQuoteToken(launcher.shareToken());
        return _clear(euint64.unwrap(cToken.confidentialBalanceOf(holder)));
    }

    function _clearContribution(ConfidentialCrowdLauncher launcher, address user) internal returns (uint256) {
        return _clear(euint64.unwrap(launcher.contributions(user)));
    }

    function _clearTotalRaised(ConfidentialCrowdLauncher launcher) internal returns (uint256) {
        return _clear(euint64.unwrap(launcher.totalRaised()));
    }

    function _clearClaimedTax(CrowdTaxVault vault, address user) internal returns (uint256) {
        return _clear(euint64.unwrap(vault.claimedTax(user)));
    }
}
