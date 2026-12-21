// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test} from "forge-std/Test.sol";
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
import {MockACL, MockFHEVMExecutor, MockKMSVerifier} from "../mocks/FheMocks.sol";
import {PortalMock} from "../mocks/PortalMock.sol";
import {MockERC20} from "../mocks/MockERC20.sol";

abstract contract BaseUnitTest is Test {
    uint256 internal constant KMS_SIGNER_PK = 0xA11CE5EED;
    uint256 internal constant RATE = 1e12;

    uint256 internal constant ALICE_PK = 0xA11CE111;
    uint256 internal constant BOB_PK = 0xB0B222;
    uint256 internal constant CAROL_PK = 0xCA401333;

    MockACL internal acl;
    MockFHEVMExecutor internal executor;
    MockKMSVerifier internal kms;
    CoprocessorConfig internal fheConfig;

    PortalMock internal portal;
    MockERC20 internal usd;
    ConfidentialQuoteToken internal cQuote;
    Erc20QuoteAdapter internal adapter;
    ShareTokenDeployer internal shareDeployer;
    CrowdTaxVaultFactory internal vaultFactory;
    ConfidentialCrowdLauncherFactory internal factory;

    address internal guardian = address(0x90001);
    address internal creator = address(0xC0001);
    address internal alice;
    address internal bob;
    address internal carol;
    address internal auditor = address(0xD0001);

    function setUp() public virtual {
        alice = vm.addr(ALICE_PK);
        bob = vm.addr(BOB_PK);
        carol = vm.addr(CAROL_PK);

        acl = new MockACL();
        executor = new MockFHEVMExecutor(acl);
        acl.setExecutor(address(executor));
        kms = new MockKMSVerifier(vm.addr(KMS_SIGNER_PK), 10901);

        fheConfig = CoprocessorConfig({
            ACLAddress: address(acl),
            CoprocessorAddress: address(executor),
            KMSVerifierAddress: address(kms)
        });
        FHE.setCoprocessor(fheConfig);

        portal = new PortalMock();
        usd = new MockERC20("Flap USD", "USD");
        cQuote = new ConfidentialQuoteToken("Confidential USD", "cUSD", "", IERC20(address(usd)), fheConfig);
        adapter = new Erc20QuoteAdapter(address(usd), address(cQuote));
        shareDeployer = new ShareTokenDeployer();

        address[] memory initialAdapters = new address[](1);
        initialAdapters[0] = address(adapter);

        vaultFactory = new CrowdTaxVaultFactory(address(portal), guardian, fheConfig, initialAdapters);
        factory = new ConfidentialCrowdLauncherFactory(
            address(portal), guardian, address(vaultFactory), address(shareDeployer), fheConfig, initialAdapters
        );

        vm.deal(creator, 10 ether);
        vm.deal(alice, 10 ether);
        vm.deal(bob, 10 ether);
        vm.deal(carol, 10 ether);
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
            salt: salt,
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
        usd.mint(user, raw);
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
        bytes memory closeProof = kms.signDecryptionProof(vm, KMS_SIGNER_PK, totalHandle, expectedTotal);
        launcher.finalize(expectedTotal, closeProof);

        bytes32 reqId = launcher.unwrapRequestId();
        if (reqId != bytes32(0)) {
            bytes memory unwrapProof = kms.signDecryptionProof(vm, KMS_SIGNER_PK, reqId, expectedTotal);
            cQuote.finalizeUnwrap(reqId, expectedTotal, unwrapProof);
        }
    }

    function _clearBalanceOf(address holder) internal view returns (uint256) {
        return executor.clearValue(euint64.unwrap(cQuote.confidentialBalanceOf(holder)));
    }

    function _clearShareBalanceOf(ConfidentialCrowdLauncher launcher, address holder) internal view returns (uint256) {
        ConfidentialQuoteToken cToken = ConfidentialQuoteToken(launcher.shareToken());
        return executor.clearValue(euint64.unwrap(cToken.confidentialBalanceOf(holder)));
    }

    function _clearContribution(ConfidentialCrowdLauncher launcher, address user) internal view returns (uint256) {
        return executor.clearValue(euint64.unwrap(launcher.contributions(user)));
    }

    function _clearTotalRaised(ConfidentialCrowdLauncher launcher) internal view returns (uint256) {
        return executor.clearValue(euint64.unwrap(launcher.totalRaised()));
    }

    function _clearClaimedTax(CrowdTaxVault vault, address user) internal view returns (uint256) {
        return executor.clearValue(euint64.unwrap(vault.claimedTax(user)));
    }
}
