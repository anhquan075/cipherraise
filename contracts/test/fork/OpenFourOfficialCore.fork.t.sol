// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {OpenFourCrowdLauncher, OpenFourCreateArgs} from "src/adapters/OpenFourCrowdLauncher.sol";
import {CipherRaiseTradeModule} from "src/adapters/openfour-modules/CipherRaiseTradeModule.sol";
import {CipherRaiseCustomData} from "src/adapters/openfour-modules/CipherRaiseCustomData.sol";
import {ShareTokenDeployer} from "src/ShareTokenDeployer.sol";
import {IZamaACL} from "../unit/BaseUnitTest.sol";
import {ICoreFork, OpenFourForkTest} from "./OpenFourFork.t.sol";
import {OpenFourModulesInCoreForkTest} from "./OpenFourNativeModules.fork.t.sol";
import {SettledFork} from "./SettledFork.sol";

/// @notice Runs every launch and module test against Four.meme's OWN OpenFour Core instead of our fork of it.
/// @dev Local copies of the chain: nothing is sent. Two things only Four.meme can do are done here by impersonating its
///      owner: signing the token creation, and listing our two modules. So these tests show that our launcher and
///      modules fit the official contracts. They do not show that Four.meme signed or listed anything.
abstract contract OfficialCoreForkTest is OpenFourModulesInCoreForkTest {
    function _registry() internal pure virtual returns (address);

    function test_theCoreIsFourMemesAndNotOurFork() public view {
        assertTrue(core != OUR_FORK_CORE);
        assertEq(ICoreFork(core).registry(), _registry());
    }

    function test_theOfficialCoreRefusesALaunchItsSignerDidNotSign() public {
        OpenFourCreateArgs memory t = _template();
        OpenFourCrowdLauncher launcher = _newLauncher(t, 2000, 10_000, 4000);
        _contributeWbnb(alice, launcher, 1000);
        _contributeWbnb(bob, launcher, 1000);
        _finalizeTotal(launcher, 2000);
        (bytes memory enc, bytes memory sig) = _signedArgs(t, launcher, 2000 * wAdapter.rate(), 9890);

        address owner = ICoreFork(core).owner();
        vm.prank(owner);
        ICoreFork(core).setSigner(address(0xF00D));
        vm.expectRevert("SignatureVerifier: invalid signature");
        launcher.launch(enc, sig);

        // The same launch goes through once the key that signed it is the Core's signer again.
        vm.prank(owner);
        ICoreFork(core).setSigner(vm.addr(SIGNER_PK));
        launcher.launch(enc, sig);
        assertGt(launcher.launchedToken().code.length, 0);
    }
}

/// @notice Four.meme's BSC testnet Core, listed in its repository (`docs/developer/fork-deploy/source/bsctestnet.json`).
contract OpenFourOfficialTestnetForkTest is OfficialCoreForkTest {
    function _coreUnderTest() internal pure override returns (address) {
        return 0xd6DAC7815A3B007822E0829bcDB3f193041285Db;
    }

    function _registry() internal pure override returns (address) {
        return 0xE5014c0616e528B0ABF7CC120A58032c1FbE7060;
    }
}

/// @notice Four.meme's BNB Chain mainnet Core, listed in its integration guide. Zama's contracts are on mainnet at the
///         addresses its test kit lists, although Zama has not announced the network as open.
contract OpenFourOfficialMainnetForkTest is OfficialCoreForkTest {
    function _coreUnderTest() internal pure override returns (address) {
        return 0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3;
    }

    function _registry() internal pure override returns (address) {
        return 0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94;
    }

    /// @dev Mainnet's Bonding V1 sells at most 1 billion tokens. Testnet's allows 100 billion, and our testnet raises
    ///      sell 8 billion of 10 billion. The supply is a setting of each raise, so the launcher itself is unchanged.
    function _template() internal view override returns (OpenFourCreateArgs memory t) {
        t = super._template();
        t.initParams.maxSupply = 1_000_000_000 ether;
        t.initParams.saleAmount = 800_000_000 ether;
    }

    function test_mainnetRefusesTheTokenSupplyOurTestnetRaisesUse() public {
        OpenFourCreateArgs memory t = super._template();
        assertEq(t.initParams.saleAmount, 8_000_000_000 ether);
        OpenFourCrowdLauncher launcher = _newLauncher(t, 2000, 10_000, 4000);
        _contributeWbnb(alice, launcher, 1000);
        _contributeWbnb(bob, launcher, 1000);
        _finalizeTotal(launcher, 2000);
        (bytes memory enc, bytes memory sig) = _signedArgs(t, launcher, 2000 * wAdapter.rate(), 9890);
        vm.expectRevert("Validator: initial sale out of range");
        launcher.launch(enc, sig);
    }

    /// @dev Our modules are not deployed on mainnet, so the test deploys them on its local copy.
    function _moduleImplementations() internal override returns (address trade, address data) {
        return (address(new CipherRaiseTradeModule()), address(new CipherRaiseCustomData()));
    }

    /// @dev The mainnet Core passes on our module's own reason: who tried to buy, and who may.
    function _refusalOf(address buyer, address launcher) internal pure override returns (bytes memory) {
        return abi.encodeWithSelector(CipherRaiseTradeModule.OnlyLinkedLauncher.selector, buyer, launcher);
    }

    function _connect() internal override {
        FhevmChain memory chain = getFhevmChain("mainnet", "bnb_smart_chain");
        chain.rpcUrl = vm.envOr("BSC_RPC_URL", string("https://bsc-rpc.publicnode.com"));
        fhevm.createSelectFork(chain, SettledFork.select(chain.rpcUrl));
        assertEq(block.chainid, 56);
        acl = IZamaACL(chain.acl);
        fheConfig = CoprocessorConfig({
            ACLAddress: chain.acl, CoprocessorAddress: chain.fhevmExecutor, KMSVerifierAddress: chain.kmsVerifier
        });
        FHE.setCoprocessor(fheConfig);
        disableHCULimits();
    }

    /// @dev Skips the Flap contracts the testnet setup also opens: they play no part in an OpenFour launch.
    function setUp() public override {
        _connect();
        alice = vm.addr(ALICE_PK);
        bob = vm.addr(BOB_PK);
        carol = vm.addr(CAROL_PK);
        shareDeployer = new ShareTokenDeployer();
        _openFactoryOnCore();
    }
}
