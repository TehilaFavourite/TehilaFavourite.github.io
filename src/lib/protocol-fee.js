// Arithmetic for the protocol fee of a constant-product pair.
//
// Every amount is a BigInt, so division floors exactly as it does for
// uint256 in Solidity. Nothing here touches the DOM.

export const UINT256_MAX = (1n << 256n) - 1n;
// A pair stores each reserve as a uint112, so k is at most (2^112 - 1)^2.
export const K_MAX = ((1n << 112n) - 1n) ** 2n;
// Uniswap V2 hardcodes 5. A variant that was not deployed starts at 5 and lets feeToSetter change it.
export const UNISWAP_N = 5n;

/**
 * Integer square root, rounded down.
 *
 * Mirrors Uniswap V2 core, contracts/libraries/Math.sol, function sqrt
 * (the Babylonian method):
 *
 *   if (y > 3) {
 *     z = y;
 *     x = y / 2 + 1;
 *     while (x < z) { z = x; x = (y / x + x) / 2; }
 *   } else if (y != 0) {
 *     z = 1;
 *   }
 *
 * Uniswap V2 core version or commit checked against:
 *
 * @param {bigint} y
 */
export function sqrt(y) {
  if (typeof y !== 'bigint') throw new TypeError('sqrt input must be a BigInt');
  if (y < 0n || y > UINT256_MAX) throw new RangeError('sqrt input must be between 0 and 2^256 - 1');

  let z = 0n;
  if (y > 3n) {
    z = y;
    let x = y / 2n + 1n;
    while (x < z) {
      z = x;
      x = (y / x + x) / 2n;
    }
  } else if (y !== 0n) {
    z = 1n;
  }
  return z;
}

/**
 * @param {string} name
 * @param {unknown} value
 * @param {bigint} max
 * @param {string} range
 */
function requireUint(name, value, max, range) {
  if (typeof value !== 'bigint') throw new TypeError(`${name} must be a BigInt`);
  if (value < 0n || value > max) throw new RangeError(`${name} must be ${range}`);
}

/**
 * One protocol-fee mint, from kLast to the current k.
 *
 * Mirrors _mintFee in the undeployed SmartSwap variant of UniswapV2Pair.sol. Compared with
 * @uniswap/v2-core 1.0.1, contracts/UniswapV2Pair.sol, one line differs:
 * rootK.mul(5) became rootK.mul(n), with n read from the factory.
 * The contract does:
 *
 *   feeOn = feeTo != address(0)
 *   if (feeOn) {
 *     if (kLast != 0) {
 *       rootK     = sqrt(reserve0 * reserve1)
 *       rootKLast = sqrt(kLast)
 *       if (rootK > rootKLast) {
 *         numerator   = totalSupply * (rootK - rootKLast)
 *         denominator = rootK * n + rootKLast
 *         liquidity   = numerator / denominator
 *         if (liquidity > 0) _mint(feeTo, liquidity)
 *       }
 *     }
 *   } else if (kLast != 0) {
 *     kLast = 0
 *   }
 *
 * The multiplications and the addition go through SafeMath, so a result
 * above uint256 reverts the call. That is reported as status 'reverts'.
 *
 * status is one of:
 *   'minted'          liquidity > 0 was minted to feeTo
 *   'rounds-to-zero'  the division gave 0, so nothing was minted
 *   'no-growth'       rootK is not above rootKLast
 *   'no-k-last'       kLast is 0: no liquidity event has recorded k with the fee on
 *   'fee-off'         feeTo is the zero address
 *   'reverts'         a SafeMath operation overflowed
 *
 * @param {object} input
 * @param {bigint} input.kLast k recorded at the last liquidity event
 * @param {bigint} input.k reserve0 * reserve1 now
 * @param {bigint} input.totalSupply LP token supply before the mint
 * @param {bigint} [input.n] the multiplier on rootK, 5 by default
 * @param {boolean} [input.feeOn] whether feeTo is set, true by default
 */
export function mintFee({ kLast, k, totalSupply, n = UNISWAP_N, feeOn = true }) {
  requireUint('kLast', kLast, K_MAX, 'between 0 and (2^112 - 1)^2');
  requireUint('k', k, K_MAX, 'between 0 and (2^112 - 1)^2');
  requireUint('totalSupply', totalSupply, UINT256_MAX, 'between 0 and 2^256 - 1');
  requireUint('n', n, UINT256_MAX, 'between 0 and 2^256 - 1');

  const none = { minted: 0n, totalSupplyAfter: totalSupply };
  if (!feeOn) return { status: 'fee-off', ...none };
  if (kLast === 0n) return { status: 'no-k-last', ...none };

  const rootK = sqrt(k);
  const rootKLast = sqrt(kLast);
  if (rootK <= rootKLast) return { status: 'no-growth', rootK, rootKLast, ...none };

  const growth = rootK - rootKLast;
  const numerator = totalSupply * growth;
  const denominator = rootK * n + rootKLast;
  if (numerator > UINT256_MAX || rootK * n > UINT256_MAX || denominator > UINT256_MAX) {
    return { status: 'reverts', rootK, rootKLast, growth, ...none };
  }

  const minted = numerator / denominator;
  const totalSupplyAfter = totalSupply + minted;
  if (totalSupplyAfter > UINT256_MAX) return { status: 'reverts', rootK, rootKLast, growth, ...none };

  return {
    status: minted > 0n ? 'minted' : 'rounds-to-zero',
    rootK,
    rootKLast,
    growth,
    numerator,
    denominator,
    minted,
    remainder: numerator % denominator,
    totalSupplyAfter,
    // What the fee recipient now holds of the pool: minted / (totalSupply + minted).
    shareOfSupply: { num: minted, den: totalSupplyAfter },
    // The share of fee growth the formula aims for: 1 / (n + 1).
    nominalShare: { num: 1n, den: n + 1n },
  };
}
