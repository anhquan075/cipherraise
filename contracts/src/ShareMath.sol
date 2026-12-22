// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, euint128} from "@fhevm/solidity/lib/FHE.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";

/// @title ShareMath
/// @notice Unit conversions and encrypted 128-bit pro-rata arithmetic for CipherRaise share and
///         tax-dividend distribution.
library ShareMath {
    error ZeroRate();
    error ZeroTotal();

    /// @notice Convert 6-decimal confidential quote units to underlying quote token wei.
    /// @param units6 Plaintext 6-decimal unit count.
    /// @param rate Wrapper conversion rate (`10**(decimals - 6)` or `1`).
    /// @return Quote amount in underlying wei.
    function quoteToWei(uint64 units6, uint256 rate) internal pure returns (uint256) {
        if (rate == 0) revert ZeroRate();
        return uint256(units6) * rate;
    }

    /// @notice Convert raw 18-decimal reserved tokens to 6-decimal confidential wrapper units.
    /// @param rawTokens Raw ERC-20 token amount held for distribution.
    /// @param tokenRate Share wrapper conversion rate (`10**(decimals - 6)` or `1`).
    /// @return Confidential wrapper unit count fitting in `uint64`.
    function tokenToUnits(uint256 rawTokens, uint256 tokenRate) internal pure returns (uint64) {
        if (tokenRate == 0) revert ZeroRate();
        return SafeCast.toUint64(rawTokens / tokenRate);
    }

    /// @notice Smallest credited amount that makes a wallet count towards the minimum crowd: a quarter of an equal
    ///         split of `minRaise`, at least 1 and never more than one wallet may contribute.
    /// @param minRaise Minimum raise in 6-decimal units.
    /// @param walletCap Per-wallet limit in 6-decimal units, non-zero.
    /// @param minContributors Minimum crowd, non-zero.
    /// @return unit Counting threshold in 6-decimal units.
    function countedUnit(uint64 minRaise, uint64 walletCap, uint16 minContributors)
        internal
        pure
        returns (uint64 unit)
    {
        unit = minRaise / (uint64(minContributors) * 4);
        if (unit == 0) unit = 1;
        if (unit > walletCap) unit = walletCap;
    }

    /// @notice Compute `floor(contribution * reservedUnits / revealedTotal)` over ciphertexts without uint64 overflow.
    /// @dev Uses 128-bit intermediate multiplication (`uint64 * uint64 < 2^128`) before dividing by plaintext `revealedTotal`.
    /// @param contribution Contributor's encrypted 6-decimal quote contribution.
    /// @param reservedUnits Total wrapped confidential share units held by the launcher.
    /// @param revealedTotal Final decrypted total raised (6-decimal units, must be non-zero).
    /// @return share Contributor's encrypted share in `cTOKEN` units.
    function computeShare(euint64 contribution, uint64 reservedUnits, uint64 revealedTotal)
        internal
        returns (euint64 share)
    {
        if (revealedTotal == 0) revert ZeroTotal();
        if (!FHE.isInitialized(contribution)) {
            return FHE.asEuint64(0);
        }
        euint128 numerator = FHE.mul(FHE.asEuint128(contribution), uint128(reservedUnits));
        share = FHE.asEuint64(FHE.div(numerator, uint128(revealedTotal)));
    }
}
