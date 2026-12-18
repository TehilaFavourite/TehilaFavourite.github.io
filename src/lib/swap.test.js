import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getAmountOut, quote, formatRatio, UINT112_MAX } from './swap.js';

// Expected values in the three preset cases were calculated by hand.

test('small trade: 1,000 into a 1,000,000 / 1,000,000 pool at 30 bps', () => {
  const r = quote({ amountIn: 1_000n, reserveIn: 1_000_000n, reserveOut: 1_000_000n, feeBps: 30n });

  // amountInWithFee = 1000 * 9970
  assert.equal(r.feeMultiplier, 9_970n);
  assert.equal(r.amountInWithFee, 9_970_000n);
  // numerator = 9,970,000 * 1,000,000
  assert.equal(r.numerator, 9_970_000_000_000n);
  // denominator = 1,000,000 * 10,000 + 9,970,000
  assert.equal(r.denominator, 10_009_970_000n);
  // 996 * 10,009,970,000 = 9,969,930,120,000, leaving 69,880,000
  assert.equal(r.amountOut, 996n);
  assert.equal(r.remainder, 69_880_000n);

  assert.equal(r.reserveInAfter, 1_001_000n);
  assert.equal(r.reserveOutAfter, 999_004n);
  assert.equal(r.kBefore, 1_000_000_000_000n);
  assert.equal(r.kAfter, 1_000_003_004_000n);

  assert.equal(formatRatio(r.spotPrice, 6), '1.000000');
  assert.equal(formatRatio(r.effectivePrice, 6), '0.996000');
  // (1000 * 1,000,000 - 996 * 1,000,000) / (1000 * 1,000,000) = 0.004
  assert.deepEqual(r.priceImpact, { num: 4_000_000n, den: 1_000_000_000n });
  assert.equal(formatRatio(r.priceImpact, 6), '0.004000');
});

test('large trade: 500,000 into a 1,000,000 / 1,000,000 pool at 30 bps', () => {
  const r = quote({ amountIn: 500_000n, reserveIn: 1_000_000n, reserveOut: 1_000_000n, feeBps: 30n });

  assert.equal(r.amountInWithFee, 4_985_000_000n);
  assert.equal(r.numerator, 4_985_000_000_000_000n);
  assert.equal(r.denominator, 14_985_000_000n);
  // 332,665 * 14,985,000,000 = 4,984,985,025,000,000, leaving 14,975,000,000
  assert.equal(r.amountOut, 332_665n);
  assert.equal(r.remainder, 14_975_000_000n);

  assert.equal(r.reserveInAfter, 1_500_000n);
  assert.equal(r.reserveOutAfter, 667_335n);
  assert.equal(r.kAfter, 1_001_002_500_000n);

  assert.equal(formatRatio(r.effectivePrice, 5), '0.66533');
  // 1 - 332,665 / 500,000 = 0.33467
  assert.equal(formatRatio(r.priceImpact, 5), '0.33467');
});

test('zero-fee trade: 1,000 into a 1,000,000 / 1,000,000 pool', () => {
  const r = quote({ amountIn: 1_000n, reserveIn: 1_000_000n, reserveOut: 1_000_000n, feeBps: 0n });

  assert.equal(r.feeMultiplier, 10_000n);
  assert.equal(r.amountInWithFee, 10_000_000n);
  assert.equal(r.numerator, 10_000_000_000_000n);
  assert.equal(r.denominator, 10_010_000_000n);
  // 999 * 10,010,000,000 = 9,999,990,000,000, leaving 10,000,000
  assert.equal(r.amountOut, 999n);
  assert.equal(r.remainder, 10_000_000n);

  // With no fee, k still rises by the rounding: 1,001,000 * 999,001
  assert.equal(r.kAfter, 1_000_000_001_000n);
  assert.equal(formatRatio(r.priceImpact, 6), '0.001000');
});

test('18-decimal amounts: an exact case worked by hand', () => {
  const e18 = 10n ** 18n;
  // No fee, input equal to the reserve: out = reserveOut / 2 exactly.
  const r = quote({ amountIn: e18, reserveIn: e18, reserveOut: e18, feeBps: 0n });

  assert.equal(r.amountOut, 5n * 10n ** 17n);
  assert.equal(r.remainder, 0n);
  assert.equal(r.kBefore, 10n ** 36n);
  assert.equal(r.kAfter, 10n ** 36n);
  assert.equal(formatRatio(r.priceImpact, 4), '0.5000');
});

test('18-decimal amounts stay exact beyond the range of a JavaScript number', () => {
  const e18 = 10n ** 18n;
  // These two quotients were cross-checked with a separate big-integer
  // calculation. The identity below is the part that can be verified by hand.
  const a = getAmountOut({ amountIn: e18, reserveIn: e18, reserveOut: e18, feeBps: 30n });
  assert.equal(a.amountOut, 499_248_873_309_964_947n);
  assert.equal(a.remainder, 8_410n * e18);

  const b = getAmountOut({ amountIn: 1_000n * e18, reserveIn: 1_000_000n * e18, reserveOut: 2_000_000n * e18, feeBps: 30n });
  assert.equal(b.amountOut, 1_992_013_962_079_806_432_986n);

  for (const r of [a, b]) {
    assert.equal(r.numerator, r.amountOut * r.denominator + r.remainder);
    assert.ok(r.remainder >= 0n && r.remainder < r.denominator);
  }
});

test('at 30 bps the result equals the 997 / 1000 form Uniswap V2 uses', () => {
  for (const reserveIn of [1n, 999n, 1_000_000n, 10n ** 21n]) {
    for (const reserveOut of [1n, 1_234n, 5_000_000n, 3n * 10n ** 20n]) {
      for (const amountIn of [1n, 7n, 1_000n, 10n ** 18n + 1n]) {
        const r = getAmountOut({ amountIn, reserveIn, reserveOut, feeBps: 30n });
        const withFee = amountIn * 997n;
        const numerator = withFee * reserveOut;
        const denominator = reserveIn * 1000n + withFee;
        assert.equal(r.amountOut, numerator / denominator);
        assert.equal(r.remainder, (numerator % denominator) * 10n);
      }
    }
  }
});

test('k never decreases, and the pool is never drained', () => {
  for (const feeBps of [0n, 1n, 30n, 100n, 9_999n]) {
    for (let reserveIn = 1n; reserveIn <= 40n; reserveIn += 3n) {
      for (let reserveOut = 1n; reserveOut <= 40n; reserveOut += 3n) {
        for (let amountIn = 1n; amountIn <= 120n; amountIn += 1n) {
          const r = quote({ amountIn, reserveIn, reserveOut, feeBps });
          assert.ok(r.kAfter >= r.kBefore);
          assert.ok(r.amountOut < reserveOut);
          assert.ok(r.priceImpact.num > 0n);
          assert.equal(r.numerator, r.amountOut * r.denominator + r.remainder);
        }
      }
    }
  }
});

test('a higher fee never gives a larger output', () => {
  const base = { amountIn: 12_345n, reserveIn: 1_000_000n, reserveOut: 2_000_000n };
  let last = getAmountOut({ ...base, feeBps: 0n }).amountOut;
  for (let feeBps = 1n; feeBps <= 9_999n; feeBps += 7n) {
    const out = getAmountOut({ ...base, feeBps }).amountOut;
    assert.ok(out <= last);
    last = out;
  }
});

test('formatRatio cuts off extra digits and does not round', () => {
  assert.equal(formatRatio({ num: 1n, den: 3n }, 4), '0.3333');
  assert.equal(formatRatio({ num: 2n, den: 3n }, 4), '0.6666');
  assert.equal(formatRatio({ num: 1n, den: 8n }, 2), '0.12');
  assert.equal(formatRatio({ num: 5n, den: 2n }, 0), '2');
  assert.equal(formatRatio({ num: 5n, den: 2n }, 3), '2.500');
});

test('rejects inputs a pair could not hold', () => {
  const ok = { amountIn: 1n, reserveIn: 1n, reserveOut: 1n, feeBps: 30n };

  assert.throws(() => getAmountOut({ ...ok, amountIn: 0n }), RangeError);
  assert.throws(() => getAmountOut({ ...ok, reserveIn: 0n }), RangeError);
  assert.throws(() => getAmountOut({ ...ok, reserveOut: 0n }), RangeError);
  assert.throws(() => getAmountOut({ ...ok, feeBps: -1n }), RangeError);
  assert.throws(() => getAmountOut({ ...ok, feeBps: 10_000n }), RangeError);
  assert.throws(() => getAmountOut({ ...ok, amountIn: 1 }), TypeError);
  assert.throws(() => getAmountOut({ ...ok, reserveOut: UINT112_MAX + 1n }), RangeError);
  // reserveIn + amountIn would overflow the pair's uint112 reserve.
  assert.throws(() => getAmountOut({ ...ok, reserveIn: UINT112_MAX, amountIn: 1n }), RangeError);
});
