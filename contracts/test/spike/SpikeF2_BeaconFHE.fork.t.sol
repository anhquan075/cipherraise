// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Test, console2} from "forge-std/Test.sol";
import {FHE, ebool, euint64, euint128} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {IERC7984Receiver} from "@openzeppelin/confidential-contracts/interfaces/IERC7984Receiver.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {Initializable} from "@openzeppelin-contracts-upgradeable/proxy/utils/Initializable.sol";
import {LibClone} from "solady/utils/LibClone.sol";
import {UpgradeableBeacon} from "solady/utils/UpgradeableBeacon.sol";

interface IUSDCMock is IERC20 {
    function mint(address to, uint256 amount) external;
}

contract F2BeaconProxySpike is Initializable, IERC7984Receiver {
    address public quoteToken;
    euint64 public walletCap;
    euint64 public hardCap;
    euint64 public totalRaised;
    mapping(address => euint64) public contributions;
    mapping(address => euint64) public shares;
    uint64 public revealedTotal;

    event Contributed(address indexed from);
    event Closed(bytes32 totalHandle);

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address quoteToken_, uint64 walletCapPlain, uint64 hardCapPlain) external initializer {
        // Set Zama BSC Testnet (Chain 97) Coprocessor inside proxy initialize()
        FHE.setCoprocessor(
            CoprocessorConfig({
                ACLAddress: 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36,
                CoprocessorAddress: 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08,
                KMSVerifierAddress: 0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB
            })
        );
        quoteToken = quoteToken_;
        walletCap = FHE.asEuint64(walletCapPlain);
        hardCap = FHE.asEuint64(hardCapPlain);
        totalRaised = FHE.asEuint64(0);
        FHE.allowThis(walletCap);
        FHE.allowThis(hardCap);
        FHE.allowThis(totalRaised);
    }

    function onConfidentialTransferReceived(address, address from, euint64 amount, bytes calldata)
        external
        override
        returns (ebool ok)
    {
        require(msg.sender == quoteToken, "only quote");
        euint64 prev = contributions[from];
        // Test whether FHE.add works cleanly when prev is uninitialized (0x00)
        euint64 next = FHE.add(prev, amount);
        euint64 nextTotal = FHE.add(totalRaised, amount);

        ok = FHE.and(FHE.le(next, walletCap), FHE.le(nextTotal, hardCap));

        contributions[from] = FHE.select(ok, next, prev);
        totalRaised = FHE.select(ok, nextTotal, totalRaised);

        FHE.allowThis(contributions[from]);
        FHE.allow(contributions[from], from);
        FHE.allowThis(totalRaised);
        FHE.allowTransient(ok, msg.sender);
        emit Contributed(from);
    }

    function close() external returns (bytes32 handle) {
        FHE.makePubliclyDecryptable(totalRaised);
        handle = euint64.unwrap(totalRaised);
        emit Closed(handle);
    }

    function computeShare(address user, uint128 reservedUnits, uint128 plainTotal) external returns (euint64 share) {
        euint128 contrib128 = FHE.asEuint128(contributions[user]);
        euint128 scaled = FHE.mul(contrib128, reservedUnits);
        euint128 divRes = FHE.div(scaled, plainTotal);
        share = FHE.asEuint64(divRes);
        shares[user] = share;
        FHE.allowThis(share);
        FHE.allow(share, user);
    }
}

contract SpikeF2_BeaconFHE_ForkTest is Test {
    address constant USDC_MOCK = 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC;
    address constant CUSDC_MOCK = 0xbD875FBC6048461f703691793049Da082CeF9e78;
    address constant ACL = 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36;

    address alice = address(uint160(0xBEEF0001));
    address bob = address(uint160(0xBEEF0002));

    UpgradeableBeacon beacon;
    F2BeaconProxySpike proxy;

    function setUp() public {
        string memory rpc = vm.envOr("BSC_TESTNET_RPC_URL", string("https://bsc-testnet-rpc.publicnode.com"));
        vm.createSelectFork(rpc);
        require(block.chainid == 97, "expected BSC testnet 97");

        F2BeaconProxySpike impl = new F2BeaconProxySpike();
        beacon = new UpgradeableBeacon(address(this), address(impl));
        address proxyAddr = LibClone.deployDeterministicERC1967BeaconProxy(address(beacon), bytes32(uint256(1)));
        proxy = F2BeaconProxySpike(proxyAddr);

        // Wallet cap: 500 USDC (500_000_000), Hard cap: 800 USDC (800_000_000)
        proxy.initialize(CUSDC_MOCK, 500_000_000, 800_000_000);
    }

    function test_F2_beaconProxyInitializeAndCallbackRoundTrip() public {
        // 1. Alice mints USDCMock, wraps into cUSDCMock, contributes 300 USDC via confidentialTransferAndCall
        uint256 aliceAmt = 300_000_000;
        vm.startPrank(alice);
        IUSDCMock(USDC_MOCK).mint(alice, aliceAmt + 400_000_000);
        IUSDCMock(USDC_MOCK).approve(CUSDC_MOCK, aliceAmt + 400_000_000);
        euint64 wrappedAlice1 = IERC7984ERC20Wrapper(CUSDC_MOCK).wrap(alice, aliceAmt);
        uint256 g0 = gasleft();
        IERC7984(CUSDC_MOCK).confidentialTransferAndCall(address(proxy), wrappedAlice1, "");
        uint256 gasContrib1 = g0 - gasleft();
        console2.log("F2 Gas 1st contribute (uninit slot + callback):", gasContrib1);

        // 2. Alice tries +400 USDC (total 700 > walletCap 500): should NOT revert, callback returns false & refunds!
        euint64 wrappedAlice2 = IERC7984ERC20Wrapper(CUSDC_MOCK).wrap(alice, 400_000_000);
        uint256 g1 = gasleft();
        IERC7984(CUSDC_MOCK).confidentialTransferAndCall(address(proxy), wrappedAlice2, "");
        uint256 gasOverCap = g1 - gasleft();
        console2.log("F2 Gas over-cap callback (silent refund):", gasOverCap);
        vm.stopPrank();

        // 3. Bob contributes 400 USDC (totalRaised = 700 <= hardCap 800)
        vm.startPrank(bob);
        IUSDCMock(USDC_MOCK).mint(bob, 400_000_000);
        IUSDCMock(USDC_MOCK).approve(CUSDC_MOCK, 400_000_000);
        euint64 wrappedBob = IERC7984ERC20Wrapper(CUSDC_MOCK).wrap(bob, 400_000_000);
        IERC7984(CUSDC_MOCK).confidentialTransferAndCall(address(proxy), wrappedBob, "");
        vm.stopPrank();

        // 4. Close -> makePubliclyDecryptable
        bytes32 totalHandle = proxy.close();
        assertTrue(totalHandle != bytes32(0), "total handle non-zero");
        console2.log("F2 totalHandle:");
        console2.logBytes32(totalHandle);

        // 5. 128-bit share math (500_000_000_000_000 reserved units / 700_000_000 total)
        uint256 g2 = gasleft();
        euint64 aliceShare = proxy.computeShare(alice, 500_000_000_000_000, 700_000_000);
        uint256 gasShare = g2 - gasleft();
        console2.log("F2 Gas 128-bit share math:", gasShare);
        assertTrue(euint64.unwrap(aliceShare) != bytes32(0), "share handle non-zero");
    }
}
