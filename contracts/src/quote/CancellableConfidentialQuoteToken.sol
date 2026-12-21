// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {ERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";

/// @title CancellableConfidentialQuoteToken
/// @notice ERC-7984 wrapper with timeout-gated `cancelUnwrap` so an originating launcher can recover
///         burnt `cQuote` balances if Zama KMS never completes the second decryption proof for an unwrap.
/// @dev Leaves `ConfidentialQuoteToken.sol` unchanged for Run 10 / Run 8 provenance.
///      Mutual exclusion between `cancelUnwrap` and `finalizeUnwrap`:
///      - `finalizeUnwrap` checks `!_cancelledUnwrap[id]` and deletes `_unwrapRequests[id]` via `super`.
///      - `cancelUnwrap` checks `unwrapRequester(id) != address(0)` and `!_cancelledUnwrap[id]`, then
///        marks `_cancelledUnwrap[id] = true` before restoring the burnt ciphertext handle to `_unwrapOrigin[id]`.
///      Honest caveat: eliminates unwrap stalls on CipherRaise's own wrappers only, not immutable
///      third-party ERC-7984 tokens such as Zama's `cUSDT`.
contract CancellableConfidentialQuoteToken is ERC7984ERC20Wrapper {
    uint64 public constant UNWRAP_TIMEOUT = 24 hours;

    mapping(bytes32 unwrapRequestId => bool) private _cancelledUnwrap;
    mapping(bytes32 unwrapRequestId => address) private _unwrapOrigin;
    mapping(bytes32 unwrapRequestId => uint64) private _unwrapRequestedAt;

    event UnwrapCancelled(address indexed origin, bytes32 indexed unwrapRequestId, euint64 amount);

    error UnwrapAlreadyCancelled(bytes32 unwrapRequestId);
    error UnauthorizedCancel(address caller, address origin);
    error UnwrapNotTimedOut(uint64 requestedAt, uint64 timeout);

    constructor(
        string memory name_,
        string memory symbol_,
        string memory contractUri_,
        IERC20 underlying_,
        CoprocessorConfig memory fheConfig_
    ) ERC7984(name_, symbol_, contractUri_) ERC7984ERC20Wrapper(underlying_) {
        FHE.setCoprocessor(fheConfig_);
    }

    function unwrapCancelled(bytes32 unwrapRequestId) external view returns (bool) {
        return _cancelledUnwrap[unwrapRequestId];
    }

    function unwrapOrigin(bytes32 unwrapRequestId) external view returns (address) {
        return _unwrapOrigin[unwrapRequestId];
    }

    function unwrapRequestedAt(bytes32 unwrapRequestId) external view returns (uint64) {
        return _unwrapRequestedAt[unwrapRequestId];
    }

    /// @inheritdoc ERC7984ERC20Wrapper
    function finalizeUnwrap(
        bytes32 unwrapRequestId,
        uint64 unwrapAmountCleartext,
        bytes calldata decryptionProof
    ) public virtual override {
        if (_cancelledUnwrap[unwrapRequestId]) revert UnwrapAlreadyCancelled(unwrapRequestId);
        super.finalizeUnwrap(unwrapRequestId, unwrapAmountCleartext, decryptionProof);
    }

    /// @notice Cancel a stalled unwrap request after `UNWRAP_TIMEOUT`, restoring the burnt `euint64`
    ///         balance back to the originating `from` address so refunds can proceed in `cQuote`.
    function cancelUnwrap(bytes32 unwrapRequestId) external {
        if (unwrapRequester(unwrapRequestId) == address(0)) revert InvalidUnwrapRequest(unwrapRequestId);
        if (_cancelledUnwrap[unwrapRequestId]) revert UnwrapAlreadyCancelled(unwrapRequestId);

        address origin = _unwrapOrigin[unwrapRequestId];
        if (msg.sender != origin) revert UnauthorizedCancel(msg.sender, origin);

        uint64 requestedAt = _unwrapRequestedAt[unwrapRequestId];
        if (block.timestamp < requestedAt + UNWRAP_TIMEOUT) {
            revert UnwrapNotTimedOut(requestedAt, UNWRAP_TIMEOUT);
        }

        _cancelledUnwrap[unwrapRequestId] = true;
        euint64 amount = unwrapAmount(unwrapRequestId);
        _mint(origin, amount);

        emit UnwrapCancelled(origin, unwrapRequestId, amount);
    }

    /// @inheritdoc ERC7984ERC20Wrapper
    function _unwrap(address from, address to, euint64 amount) internal virtual override returns (bytes32) {
        bytes32 unwrapRequestId = super._unwrap(from, to, amount);
        _unwrapOrigin[unwrapRequestId] = from;
        _unwrapRequestedAt[unwrapRequestId] = uint64(block.timestamp);
        return unwrapRequestId;
    }
}
