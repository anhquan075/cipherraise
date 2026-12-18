// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, euint128} from "@fhevm/solidity/lib/FHE.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";

/// @title ShareMath
/// @notice Unit conversions and encrypted 128-bit pro-rata arithmetic for CipherRaise share and
///         tax-dividend distribution.
library ShareMath {
    uint16 internal constant MAX_RELAYER_FEE_BPS = 500;
    uint256 internal constant BPS_DENOMINATOR = 10_000;

    error ZeroRate();
    error ZeroTotal();
    error RelayerFeeTooHigh(uint16 feeBps);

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

    /// @notice Split a gross encrypted payout into `(recipientAmount, relayerAmount)` bounded by `MAX_RELAYER_FEE_BPS`.
    /// @param grossShare Gross encrypted payout before relayer fee.
    /// @param relayerFeeBps Fee in basis points (`0..500`, i.e., max 5%).
    /// @return recipientAmount Net encrypted payout sent to the user's chosen recipient.
    /// @return relayerAmount Encrypted tip paid to the gasless claim relayer.
    function splitRelayerTip(euint64 grossShare, uint16 relayerFeeBps)
        internal
        returns (euint64 recipientAmount, euint64 relayerAmount)
    {
        if (relayerFeeBps > MAX_RELAYER_FEE_BPS) revert RelayerFeeTooHigh(relayerFeeBps);
        if (relayerFeeBps == 0) {
            return (grossShare, FHE.asEuint64(0));
        }
        if (!FHE.isInitialized(grossShare)) {
            euint64 zero = FHE.asEuint64(0);
            return (zero, zero);
        }
        euint128 scaled = FHE.mul(FHE.asEuint128(grossShare), uint128(relayerFeeBps));
        relayerAmount = FHE.asEuint64(FHE.div(scaled, uint128(BPS_DENOMINATOR)));
        recipientAmount = FHE.sub(grossShare, relayerAmount);
    }
}
