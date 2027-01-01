// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

/// @notice The Groth16 verifier published with Semaphore v4, unchanged.
interface ISemaphoreVerifier {
    function verifyProof(
        uint256[2] calldata a,
        uint256[2][2] calldata b,
        uint256[2] calldata c,
        uint256[4] calldata signals,
        uint256 treeDepth
    ) external view returns (bool);
}

/// @title PrivateWhitelist
/// @notice Lets the people on a list into a raise without publishing the list. The chain stores one number per raise: the
///         Merkle root of the members' codes. A member proves in zero knowledge that their code is in that tree and
///         names the wallet they will use. Nobody, including the creator, can tell from the chain which member it was,
///         as long as members made their own secrets.
/// @dev What stays public: the root, each admitted wallet, and when it joined. Gas money or timing can still link a
///      wallet to a person. Each member gets one wallet per raise, so the wallet limit of a raise becomes a limit per
///      member. The list is fixed when the raise is created.
contract PrivateWhitelist {
    /// @notice Every proof uses one circuit size, so it does not show how long the list is.
    uint256 public constant TREE_DEPTH = 16;
    /// @notice Order of the BN254 scalar field. A real root is below it.
    uint256 public constant FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617;

    address public immutable factory;
    ISemaphoreVerifier public immutable verifier;

    mapping(address raise => uint256 root) public rootOf;
    mapping(address raise => mapping(address wallet => bool)) public isAdmitted;
    /// @notice A nullifier is the same for one member in one raise from every wallet, and says nothing about who it is.
    mapping(address raise => mapping(uint256 nullifier => bool)) public nullifierUsed;

    event ListOpened(address indexed raise, uint256 root);
    event Joined(address indexed raise, address indexed wallet);

    error ZeroAddress();
    error OnlyFactory();
    error InvalidRoot();
    error NoList();
    error InvalidProof();
    error MemberAlreadyJoined();
    error WalletAlreadyJoined();

    /// @dev Deployed by the factory whose raises it serves.
    constructor(address verifier_) {
        if (verifier_.code.length == 0) revert ZeroAddress();
        factory = msg.sender;
        verifier = ISemaphoreVerifier(verifier_);
    }

    /// @notice Fix the list of a new raise. Factory only, once per raise.
    function openList(address raise, uint256 root) external {
        if (msg.sender != factory) revert OnlyFactory();
        if (root == 0 || root >= FIELD) revert InvalidRoot();
        rootOf[raise] = root;
        emit ListOpened(raise, root);
    }

    /// @notice Admit `wallet` to `raise`. Anyone may send it: the proof names the wallet, so a copied proof cannot admit
    ///         another one.
    /// @param nullifier Public output of the proof that stops a member from joining twice.
    /// @param points The Groth16 proof as Semaphore packs it.
    function join(address raise, address wallet, uint256 nullifier, uint256[8] calldata points) external {
        uint256 root = rootOf[raise];
        if (root == 0) revert NoList();
        if (nullifierUsed[raise][nullifier]) revert MemberAlreadyJoined();
        if (isAdmitted[raise][wallet]) revert WalletAlreadyJoined();

        // The verifier refuses signals that are not below the field order, so a nullifier has one spelling.
        if (!verifier.verifyProof(
                [points[0], points[1]],
                [[points[2], points[3]], [points[4], points[5]]],
                [points[6], points[7]],
                [root, nullifier, _signal(uint256(uint160(wallet))), _signal(scopeOf(raise))],
                TREE_DEPTH
            )) revert InvalidProof();

        nullifierUsed[raise][nullifier] = true;
        isAdmitted[raise][wallet] = true;
        emit Joined(raise, wallet);
    }

    /// @notice What ties a proof to this chain, this contract and one raise.
    function scopeOf(address raise) public view returns (uint256) {
        return uint256(keccak256(abi.encode(block.chainid, address(this), raise)));
    }

    /// @dev Semaphore's way of fitting a 256-bit value into the field.
    function _signal(uint256 value) private pure returns (uint256) {
        return uint256(keccak256(abi.encode(value))) >> 8;
    }
}
