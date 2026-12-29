// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint32, euint64} from "@fhevm/solidity/lib/FHE.sol";

/// @title PriceLevels
/// @notice The encrypted order book of `ConfidentialPriceLauncher`: demand and number of counted wallets at each of eight
///         price levels, and the search for the highest level that fills. PROTOTYPE, exercised by tests only.
/// @dev Deployed on its own and called with `delegatecall`, which keeps the launcher under the 24,576-byte limit. Storage,
///      `address(this)` and every ciphertext permission are the launcher's.
library PriceLevels {
    /// @notice Number of price levels. Level `COUNT - 1` accepts any price the raise can end at.
    uint8 internal constant COUNT = 8;

    struct Book {
        /// Money of the wallets that accept the level.
        euint64[COUNT] demand;
        /// Number of wallets that accept the level and sent at least the counted unit. Unused without a minimum crowd.
        euint32[COUNT] crowd;
    }

    /// @notice Pool size at level `k`: even steps from `low` (level 0) to `high` (level `COUNT - 1`).
    function poolUnitsAt(uint64 low, uint64 high, uint8 k) internal pure returns (uint64) {
        return low + uint64((uint256(high - low) * k) / (COUNT - 1));
    }

    /// @notice Start every level at an encrypted zero.
    /// @return zero The encrypted zero the launcher keeps for its own use.
    function open(Book storage book) external returns (euint64 zero) {
        zero = FHE.asEuint64(0);
        euint32 zeroCount = FHE.asEuint32(0);
        FHE.allowThis(zero);
        FHE.allowThis(zeroCount);
        for (uint256 k; k < COUNT; ++k) {
            book.demand[k] = zero;
            book.crowd[k] = zeroCount;
        }
    }

    /// @notice Add one wallet to every level it accepts. No sum can wrap: each is at most the cQuote the launcher holds.
    /// @param level The wallet's encrypted maximum level.
    /// @param credited The wallet's encrypted contribution.
    /// @param zero An encrypted zero.
    /// @param countedUnit Smallest amount that counts towards the crowd; 0 when the raise has no minimum crowd.
    function add(Book storage book, euint8 level, euint64 credited, euint64 zero, uint64 countedUnit) external {
        ebool counted;
        if (countedUnit != 0) counted = FHE.ge(credited, countedUnit);
        // Everybody accepts level 0, the lowest price the raise can end at.
        _addTo(book, 0, credited, counted, countedUnit != 0);
        for (uint8 k = 1; k < COUNT; ++k) {
            ebool accepts = FHE.ge(level, k);
            euint64 units = FHE.select(accepts, credited, zero);
            _addTo(book, k, units, countedUnit != 0 ? FHE.and(accepts, counted) : counted, countedUnit != 0);
        }
    }

    function _addTo(Book storage book, uint8 k, euint64 units, ebool counts, bool hasCrowd) private {
        euint64 sum = FHE.add(book.demand[k], units);
        book.demand[k] = sum;
        FHE.allowThis(sum);
        if (hasCrowd) {
            euint32 heads = FHE.add(book.crowd[k], FHE.asEuint32(counts));
            book.crowd[k] = heads;
            FHE.allowThis(heads);
        }
    }

    /// @notice Find the highest level whose demand fills its pool from at least `minCrowd` counted wallets, and let Zama
    ///         open that level and its demand. Both are an encrypted zero when no level fills.
    /// @dev The wallets are counted per level. Counting them once for the whole raise would let a level with one winner
    ///      pass, and its demand would be that wallet's amount.
    function pick(Book storage book, euint64 zero, uint64 low, uint64 high, uint16 minCrowd)
        external
        returns (euint8 level, euint64 units)
    {
        level = FHE.asEuint8(0);
        units = zero;
        for (uint8 k; k < COUNT; ++k) {
            ebool fills = FHE.ge(book.demand[k], poolUnitsAt(low, high, k));
            if (minCrowd != 0) fills = FHE.and(fills, FHE.ge(book.crowd[k], minCrowd));
            units = FHE.select(fills, book.demand[k], units);
            if (k != 0) level = FHE.select(fills, FHE.asEuint8(k), level);
        }
        FHE.allowThis(level);
        FHE.allowThis(units);
        FHE.makePubliclyDecryptable(level);
        FHE.makePubliclyDecryptable(units);
    }
}
