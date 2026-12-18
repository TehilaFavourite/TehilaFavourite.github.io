// Arithmetic for a constant-product swap, as in a Uniswap V2 pair.
//
// Every amount is a BigInt in the token's smallest unit, so division floors
// exactly as it does for uint256 in Solidity. Nothing here touches the DOM.
//
// getAmountOut mirrors Uniswap V2 periphery,
// contracts/libraries/UniswapV2Library.sol, function getAmountOut:
//
//   amountInWithFee = amountIn * 997
//   numerator       = amountInWithFee * reserveOut
//   denominator     = reserveIn * 1000 + amountInWithFee
//   amountOut       = numerator / denominator
//
// Here the fee is a parameter in basis points, so 997 and 1000 become
// (10000 - feeBps) and 10000. At 30 basis points that is 9970 and 10000:
// the numerator and denominator are both ten times Uniswap's, so amountOut
// is identical and the remainder is ten times Uniswap's.
// Uniswap V2 periphery version or commit checked against:

export const BPS = 10_000n;
// A pair stores each reserve as a uint112.
export const UINT112_MAX = (1n << 112n) - 1n;

/**
 * @param {string} name
 * @param {unknown} value
 * @param {bigint} min
 * @param {bigint} max
 * @param {string} range
 */
function requireRange(name, value, min, max, range) {
  if (typeof value !== 'bigint') throw new TypeError(`${name} must be a BigInt`);
  if (value < min || value > max) throw new RangeError(`${name} must be ${range}`);
}

/**
 * Output amount for an exact input, rounded down, with each part of the division kept.
 * numerator === amountOut * denominator + remainder.
 *
 * @param {object} input
 * @param {bigint} input.amountIn
 * @param {bigint} input.reserveIn
 * @param {bigint} input.reserveOut
 * @param {bigint} [input.feeBps] swap fee in basis points, 30 by default
 */
export function getAmountOut({ amountIn, reserveIn, reserveOut, feeBps = 30n }) {
  requireRange('amountIn', amountIn, 1n, UINT112_MAX, 'between 1 and 2^112 - 1');
  requireRange('reserveIn', reserveIn, 1n, UINT112_MAX, 'between 1 and 2^112 - 1');
  requireRange('reserveOut', reserveOut, 1n, UINT112_MAX, 'between 1 and 2^112 - 1');
  requireRange('feeBps', feeBps, 0n, BPS - 1n, 'between 0 and 9999');
  // After the swap the pair holds reserveIn + amountIn, which must still fit in a uint112.
  if (reserveIn + amountIn > UINT112_MAX) throw new RangeError('reserveIn + amountIn must fit in a uint112');

  const feeMultiplier = BPS - feeBps;
  const amountInWithFee = amountIn * feeMultiplier;
  const numerator = amountInWithFee * reserveOut;
  const denominator = reserveIn * BPS + amountInWithFee;
  return {
    feeMultiplier,
    amountInWithFee,
    numerator,
    denominator,
    amountOut: numerator / denominator,
    remainder: numerator % denominator,
  };
}

/**
 * The swap plus the figures derived from it. Prices are exact fractions,
 * { num, den }, in output tokens per input token. Use formatRatio to print them.
 *
 * @param {Parameters<typeof getAmountOut>[0]} input
 */
export function quote(input) {
  const division = getAmountOut(input);
  const { amountIn, reserveIn, reserveOut } = input;
  const { amountOut } = division;

  // The whole input, fee included, stays in the pair.
  const reserveInAfter = reserveIn + amountIn;
  const reserveOutAfter = reserveOut - amountOut;

  return {
    ...division,
    reserveInAfter,
    reserveOutAfter,
    kBefore: reserveIn * reserveOut,
    kAfter: reserveInAfter * reserveOutAfter,
    // Price before the trade: reserveOut / reserveIn.
    spotPrice: { num: reserveOut, den: reserveIn },
    // Price actually received: amountOut / amountIn.
    effectivePrice: { num: amountOut, den: amountIn },
    // 1 - effective / spot, as one fraction:
    // (amountIn * reserveOut - amountOut * reserveIn) / (amountIn * reserveOut).
    // It includes the fee.
    priceImpact: {
      num: amountIn * reserveOut - amountOut * reserveIn,
      den: amountIn * reserveOut,
    },
  };
}

/**
 * A non-negative fraction as a decimal string, cut off (not rounded) after `places` digits.
 * @param {{ num: bigint, den: bigint }} ratio
 * @param {number} places
 */
export function formatRatio({ num, den }, places) {
  const scale = 10n ** BigInt(places);
  const scaled = (num * scale) / den;
  const whole = scaled / scale;
  if (places === 0) return whole.toString();
  return `${whole}.${(scaled % scale).toString().padStart(places, '0')}`;
}
