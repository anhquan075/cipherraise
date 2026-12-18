// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FheType} from "@fhevm/solidity/lib/FheType.sol";
import {IKMSVerifier} from "@fhevm/solidity/lib/FHE.sol";
import {ECDSA} from "solady/utils/ECDSA.sol";
import {Vm} from "forge-std/Vm.sol";

/// @title MockACL
/// @notice Offline Foundry mock enforcing persistent & transient ACL allowances and public decryption flags.
contract MockACL {
    address public executor;

    mapping(bytes32 handle => mapping(address account => bool allowed)) public persistAllowed;
    mapping(bytes32 handle => mapping(address account => bool allowed)) private _transientAllowed;
    mapping(bytes32 handle => bool decryptable) public isAllowedForDecryption;

    bytes32[] private _transientKeysHandles;
    address[] private _transientKeysAccounts;

    error SenderNotAllowed(bytes32 handle, address sender);

    function setExecutor(address executor_) external {
        require(executor == address(0), "executor already set");
        executor = executor_;
    }

    function allow(bytes32 handle, address account) external {
        if (!isAllowed(handle, msg.sender)) revert SenderNotAllowed(handle, msg.sender);
        persistAllowed[handle][account] = true;
    }

    function allowTransient(bytes32 handle, address account) external {
        if (msg.sender != executor && !isAllowed(handle, msg.sender)) {
            revert SenderNotAllowed(handle, msg.sender);
        }
        if (!_transientAllowed[handle][account]) {
            _transientAllowed[handle][account] = true;
            _transientKeysHandles.push(handle);
            _transientKeysAccounts.push(account);
        }
    }

    function allowForDecryption(bytes32[] memory handlesList) external {
        for (uint256 i = 0; i < handlesList.length; ++i) {
            bytes32 h = handlesList[i];
            if (!isAllowed(h, msg.sender)) revert SenderNotAllowed(h, msg.sender);
            isAllowedForDecryption[h] = true;
        }
    }

    function isAllowed(bytes32 handle, address account) public view returns (bool) {
        return persistAllowed[handle][account] || _transientAllowed[handle][account];
    }

    /// @notice Simulates end-of-transaction clearing of transient ACL allowances in tests.
    function cleanTransientStorage() external {
        uint256 len = _transientKeysHandles.length;
        for (uint256 i = 0; i < len; ++i) {
            _transientAllowed[_transientKeysHandles[i]][_transientKeysAccounts[i]] = false;
        }
        delete _transientKeysHandles;
        delete _transientKeysAccounts;
    }
}

/// @title MockFHEVMExecutor
/// @notice Offline Foundry mock implementing Zama `IFHEVMExecutor` operations with real ACL checks.
contract MockFHEVMExecutor {
    MockACL public immutable acl;

    uint256 private _nonce;
    mapping(bytes32 handle => uint256 value) public clearValue;
    mapping(bytes32 handle => FheType fheType) public handleType;

    error ACLDenied(bytes32 handle, address caller);
    error InvalidHandleType(bytes32 handle, FheType actual, FheType expected);

    constructor(MockACL acl_) {
        acl = acl_;
    }

    function _requireAllowed(bytes32 h) internal view {
        if (!acl.isAllowed(h, msg.sender)) revert ACLDenied(h, msg.sender);
    }

    function _newHandle(uint256 value, FheType t) internal returns (bytes32 h) {
        uint256 masked = _maskForType(value, t);
        h = keccak256(abi.encode(++_nonce, masked, uint8(t)));
        // Ensure top bits non-zero and type encoded cleanly
        if (h == bytes32(0)) h = bytes32(uint256(1));
        clearValue[h] = masked;
        handleType[h] = t;
        acl.allowTransient(h, msg.sender);
    }

    function _maskForType(uint256 v, FheType t) internal pure returns (uint256) {
        if (t == FheType.Bool) return v & 1;
        if (t == FheType.Uint8) return uint8(v);
        if (t == FheType.Uint16) return uint16(v);
        if (t == FheType.Uint32) return uint32(v);
        if (t == FheType.Uint64) return uint64(v);
        if (t == FheType.Uint128) return uint128(v);
        return v;
    }

    function _readRhs(bytes32 rhs, bytes1 scalarByte) internal view returns (uint256) {
        if (scalarByte == 0x01) {
            return uint256(rhs);
        }
        _requireAllowed(rhs);
        return clearValue[rhs];
    }

    function checkHandleType(bytes32 handle, FheType expectedType) external view {
        FheType actual = handleType[handle];
        if (actual != expectedType) revert InvalidHandleType(handle, actual, expectedType);
    }

    function trivialEncrypt(uint256 ct, FheType toType) external returns (bytes32) {
        return _newHandle(ct, toType);
    }

    function cast(bytes32 ciphertext, FheType toType) external returns (bytes32) {
        _requireAllowed(ciphertext);
        return _newHandle(clearValue[ciphertext], toType);
    }

    function fheAdd(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32) {
        _requireAllowed(lhs);
        uint256 r = _readRhs(rhs, scalarByte);
        FheType t = handleType[lhs];
        unchecked {
            return _newHandle(clearValue[lhs] + r, t);
        }
    }

    function fheSub(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32) {
        _requireAllowed(lhs);
        uint256 r = _readRhs(rhs, scalarByte);
        FheType t = handleType[lhs];
        unchecked {
            return _newHandle(clearValue[lhs] - r, t);
        }
    }

    function fheMul(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32) {
        _requireAllowed(lhs);
        uint256 r = _readRhs(rhs, scalarByte);
        FheType t = handleType[lhs];
        unchecked {
            return _newHandle(clearValue[lhs] * r, t);
        }
    }

    function fheDiv(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32) {
        _requireAllowed(lhs);
        uint256 r = _readRhs(rhs, scalarByte);
        require(r != 0, "div by zero");
        return _newHandle(clearValue[lhs] / r, handleType[lhs]);
    }

    function fheBitAnd(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32) {
        _requireAllowed(lhs);
        uint256 r = _readRhs(rhs, scalarByte);
        return _newHandle(clearValue[lhs] & r, handleType[lhs]);
    }

    function fheBitOr(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32) {
        _requireAllowed(lhs);
        uint256 r = _readRhs(rhs, scalarByte);
        return _newHandle(clearValue[lhs] | r, handleType[lhs]);
    }

    function fheEq(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32) {
        _requireAllowed(lhs);
        uint256 r = _readRhs(rhs, scalarByte);
        return _newHandle(clearValue[lhs] == r ? 1 : 0, FheType.Bool);
    }

    function fheNe(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32) {
        _requireAllowed(lhs);
        uint256 r = _readRhs(rhs, scalarByte);
        return _newHandle(clearValue[lhs] != r ? 1 : 0, FheType.Bool);
    }

    function fheGe(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32) {
        _requireAllowed(lhs);
        uint256 r = _readRhs(rhs, scalarByte);
        return _newHandle(clearValue[lhs] >= r ? 1 : 0, FheType.Bool);
    }

    function fheGt(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32) {
        _requireAllowed(lhs);
        uint256 r = _readRhs(rhs, scalarByte);
        return _newHandle(clearValue[lhs] > r ? 1 : 0, FheType.Bool);
    }

    function fheLe(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32) {
        _requireAllowed(lhs);
        uint256 r = _readRhs(rhs, scalarByte);
        return _newHandle(clearValue[lhs] <= r ? 1 : 0, FheType.Bool);
    }

    function fheLt(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32) {
        _requireAllowed(lhs);
        uint256 r = _readRhs(rhs, scalarByte);
        return _newHandle(clearValue[lhs] < r ? 1 : 0, FheType.Bool);
    }

    function fheMin(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32) {
        _requireAllowed(lhs);
        uint256 l = clearValue[lhs];
        uint256 r = _readRhs(rhs, scalarByte);
        return _newHandle(l < r ? l : r, handleType[lhs]);
    }

    function fheMax(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32) {
        _requireAllowed(lhs);
        uint256 l = clearValue[lhs];
        uint256 r = _readRhs(rhs, scalarByte);
        return _newHandle(l > r ? l : r, handleType[lhs]);
    }

    function fheNot(bytes32 ct) external returns (bytes32) {
        _requireAllowed(ct);
        FheType t = handleType[ct];
        if (t == FheType.Bool) return _newHandle(clearValue[ct] == 0 ? 1 : 0, t);
        return _newHandle(~clearValue[ct], t);
    }

    function fheIfThenElse(bytes32 control, bytes32 ifTrue, bytes32 ifFalse) external returns (bytes32) {
        _requireAllowed(control);
        _requireAllowed(ifTrue);
        _requireAllowed(ifFalse);
        uint256 val = (clearValue[control] & 1) == 1 ? clearValue[ifTrue] : clearValue[ifFalse];
        return _newHandle(val, handleType[ifTrue]);
    }
}

/// @title MockKMSVerifier
/// @notice Offline KMS verifier returning a configured signer and building real EIP-712 proofs.
contract MockKMSVerifier is IKMSVerifier {
    bytes32 private constant DECRYPTION_RESULT_TYPEHASH =
        keccak256("PublicDecryptVerification(bytes32[] ctHandles,bytes decryptedResult,bytes extraData)");
    bytes32 private constant EIP712_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    address public immutable kmsSigner;
    uint256 public immutable gatewayChainId;

    constructor(address kmsSigner_, uint256 gatewayChainId_) {
        kmsSigner = kmsSigner_;
        gatewayChainId = gatewayChainId_;
    }

    function verifyDecryptionEIP712KMSSignatures(
        bytes32[] memory handlesList,
        bytes memory decryptedResult,
        bytes memory decryptionProof
    ) external view override returns (bool) {
        if (decryptionProof.length < 66) return false;
        if (uint8(decryptionProof[0]) != 1) return false;

        bytes memory sig = new bytes(65);
        for (uint256 i = 0; i < 65; ++i) {
            sig[i] = decryptionProof[1 + i];
        }
        bytes memory extraData = new bytes(decryptionProof.length - 66);
        for (uint256 i = 0; i < extraData.length; ++i) {
            extraData[i] = decryptionProof[66 + i];
        }

        bytes32 domainHash = keccak256(
            abi.encode(
                EIP712_DOMAIN_TYPEHASH,
                keccak256(bytes("Decryption")),
                keccak256(bytes("1")),
                gatewayChainId,
                address(this)
            )
        );
        bytes32 structHash = keccak256(
            abi.encode(
                DECRYPTION_RESULT_TYPEHASH,
                keccak256(abi.encodePacked(handlesList)),
                keccak256(decryptedResult),
                keccak256(abi.encodePacked(extraData))
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainHash, structHash));
        address recovered = ECDSA.tryRecover(digest, sig);
        return recovered != address(0) && recovered == kmsSigner;
    }

    function eip712Domain()
        external
        view
        override
        returns (
            bytes1 fields,
            string memory name,
            string memory version,
            uint256 chainId,
            address verifyingContract,
            bytes32 salt,
            uint256[] memory extensions
        )
    {
        fields = hex"0f";
        name = "Decryption";
        version = "1";
        chainId = gatewayChainId;
        verifyingContract = address(this);
        salt = bytes32(0);
        extensions = new uint256[](0);
    }

    function getContextSignersAndThresholdFromExtraData(bytes calldata)
        external
        view
        override
        returns (address[] memory signers, uint256 threshold)
    {
        signers = new address[](1);
        signers[0] = kmsSigner;
        threshold = 1;
    }

    /// @notice Test helper to sign an EIP-712 public decryption proof accepted by `FHE.checkSignatures`.
    function signDecryptionProof(Vm vm, uint256 signerPk, bytes32 handle, uint64 cleartext)
        external
        view
        returns (bytes memory proof)
    {
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = handle;
        bytes memory decryptedResult = abi.encode(cleartext);
        bytes memory extraData = "";

        bytes32 domainHash = keccak256(
            abi.encode(
                EIP712_DOMAIN_TYPEHASH,
                keccak256(bytes("Decryption")),
                keccak256(bytes("1")),
                gatewayChainId,
                address(this)
            )
        );
        bytes32 structHash = keccak256(
            abi.encode(
                DECRYPTION_RESULT_TYPEHASH,
                keccak256(abi.encodePacked(handles)),
                keccak256(decryptedResult),
                keccak256(abi.encodePacked(extraData))
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainHash, structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerPk, digest);
        proof = abi.encodePacked(uint8(1), r, s, v, extraData);
    }
}
