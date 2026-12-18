/**
 * Flap refuses to create a launch whose pool holds too little quote. Nothing on chain in this project
 * enforces a matching minimum raise, so a raise created below the floor can close, finalise and then fail to
 * launch. This module is the app's own guard on the Create page; the contract does not check it.
 *
 * No Portal view returns the floor in quote units, so the figure is the one measured on BSC Testnet:
 * $1,500 at a 50% pool share (the launcher always seeds the pool with half the supply). The Portal then
 * scales it by the launcher factory's multiplier, which it documents as a discount in basis points
 * (10,000 is no discount).
 */

/** Measured creation floor at a 50% pool share, in the quote's 6-decimal units ($1,500 for a $1 quote). */
export const MEASURED_FLOOR_MICRO = 1_500_000_000n;

/** Safety margin the page asks for on top of the measured floor, in basis points (30%). */
export const FLOOR_MARGIN_BPS = 3_000n;

const BPS = 10_000n;

/** The smallest minimum raise the page accepts for a factory with this multiplier, in 6-decimal units. */
export function requiredMinimumRaise(multiplierBps: number): bigint {
  const capped = BigInt(Math.max(0, Math.min(multiplierBps, Number(BPS))));
  return (MEASURED_FLOOR_MICRO * capped * (BPS + FLOOR_MARGIN_BPS)) / (BPS * BPS);
}

function formatQuote(micro: bigint): string {
  const whole = micro / 1_000_000n;
  return whole.toLocaleString("en-US");
}

export type FloorCheck = { ok: true } | { ok: false; message: string };

/** Compares the form's minimum raise (6-decimal units) with the requirement and explains a refusal. */
export function checkMinimumRaise(minRaiseMicro: bigint, multiplierBps: number): FloorCheck {
  const required = requiredMinimumRaise(multiplierBps);
  if (minRaiseMicro >= required) return { ok: true };
  return {
    ok: false,
    message:
      `Flap needs a pool of about ${formatQuote(MEASURED_FLOOR_MICRO)} at launch. ` +
      `This app asks for a minimum raise of at least ${formatQuote(required)} (that floor plus 30%), so the launch cannot fail after people have contributed. ` +
      "The check is the app's own; the contract does not enforce it.",
  };
}
