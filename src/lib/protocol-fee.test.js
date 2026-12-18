import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sqrt, mintFee, UINT256_MAX, K_MAX } from './protocol-fee.js';

test('sqrt: the values 0 to 4 follow the two short branches', () => {
  assert.equal(sqrt(0n), 0n);
  assert.equal(sqrt(1n), 1n);
  assert.equal(sqrt(2n), 1n);
  assert.equal(sqrt(3n), 1n);
  assert.equal(sqrt(4n), 2n);
});

test('sqrt: perfect squares, one below and one above', () => {
  const roots = [2n, 3n, 10n, 255n, 256n, 65_535n, 1_000_000n, 10n ** 18n, 2n ** 64n, 2n ** 100n + 12_345n, 2n ** 127n];
  for (const r of roots) {
    assert.equal(sqrt(r * r), r);
    assert.equal(sqrt(r * r - 1n), r - 1n);
    assert.equal(sqrt(r * r + 1n), r);
  }
});

test('sqrt: every value up to 100,000 is the floor of the root', () => {
  for (let y = 0n; y <= 100_000n; y++) {
    const z = sqrt(y);
    assert.ok(z * z <= y && (z + 1n) * (z + 1n) > y);
  }
});

test('sqrt: large values', () => {
  // The largest k a pair can have is (2^112 - 1)^2.
  const maxReserve = 2n ** 112n - 1n;
  assert.equal(sqrt(maxReserve * maxReserve), maxReserve);

  // 2^256 - 1 is one below (2^128)^2.
  assert.equal(sqrt(UINT256_MAX), 2n ** 128n - 1n);

  for (const y of [10n ** 36n + 7n, 3n * 10n ** 50n, 2n ** 200n + 2n ** 99n, UINT256_MAX - 12_345n]) {
    const z = sqrt(y);
    assert.ok(z * z <= y && (z + 1n) * (z + 1n) > y);
  }
});

test('sqrt: the k values from the swap presets, worked by hand', () => {
  // 1,000,000^2 = 1,000,000,000,000
  assert.equal(sqrt(1_000_000_000_000n), 1_000_000n);
  // Large trade: 1,000,501^2 = 1,001,002,251,001 and 1,000,502^2 = 1,001,004,252,004
  assert.equal(sqrt(1_001_002_500_000n), 1_000_501n);
  // Small trade: 1,000,001^2 = 1,000,002,000,001 and 1,000,002^2 = 1,000,004,000,004
  assert.equal(sqrt(1_000_003_004_000n), 1_000_001n);
});

test('sqrt: rejects values outside uint256', () => {
  assert.throws(() => sqrt(-1n), RangeError);
  assert.throws(() => sqrt(UINT256_MAX + 1n), RangeError);
  assert.throws(() => sqrt(4), TypeError);
});

// k values below come from the swap presets: a 1,000,000 / 1,000,000 pool,
// so kLast is 1,000,000,000,000, with an LP supply of 1,000,000.
const pool = { kLast: 1_000_000_000_000n, totalSupply: 1_000_000n };
const LARGE_K = 1_001_002_500_000n;
const SMALL_K = 1_000_003_004_000n;

test('mintFee: large-trade preset at n = 5 mints 83', () => {
  const r = mintFee({ ...pool, k: LARGE_K, n: 5n });

  assert.equal(r.status, 'minted');
  assert.equal(r.rootKLast, 1_000_000n);
  assert.equal(r.rootK, 1_000_501n);
  // numerator = 1,000,000 * 501
  assert.equal(r.numerator, 501_000_000n);
  // denominator = 1,000,501 * 5 + 1,000,000
  assert.equal(r.denominator, 6_002_505n);
  // 83 * 6,002,505 = 498,207,915, leaving 2,792,085
  assert.equal(r.minted, 83n);
  assert.equal(r.remainder, 2_792_085n);

  assert.equal(r.totalSupplyAfter, 1_000_083n);
  assert.deepEqual(r.shareOfSupply, { num: 83n, den: 1_000_083n });
  assert.deepEqual(r.nominalShare, { num: 1n, den: 6n });
});

test('mintFee: small-trade preset at n = 5 rounds to zero', () => {
  const r = mintFee({ ...pool, k: SMALL_K, n: 5n });

  assert.equal(r.status, 'rounds-to-zero');
  assert.equal(r.rootK, 1_000_001n);
  // numerator = 1,000,000 * 1
  assert.equal(r.numerator, 1_000_000n);
  // denominator = 1,000,001 * 5 + 1,000,000
  assert.equal(r.denominator, 6_000_005n);
  assert.equal(r.minted, 0n);
  assert.equal(r.remainder, 1_000_000n);
  assert.equal(r.totalSupplyAfter, 1_000_000n);
});

test('mintFee: n = 5 is the default', () => {
  assert.deepEqual(mintFee({ ...pool, k: LARGE_K }), mintFee({ ...pool, k: LARGE_K, n: 5n }));
});

test('mintFee: other values of n on the large-trade preset', () => {
  // n = 1: denominator = 1,000,501 + 1,000,000 = 2,000,501
  // 250 * 2,000,501 = 500,125,250, leaving 874,750
  const one = mintFee({ ...pool, k: LARGE_K, n: 1n });
  assert.equal(one.denominator, 2_000_501n);
  assert.equal(one.minted, 250n);
  assert.equal(one.remainder, 874_750n);
  assert.deepEqual(one.nominalShare, { num: 1n, den: 2n });

  // n = 0: denominator = rootKLast = 1,000,000, so 501,000,000 / 1,000,000 = 501 exactly
  const zero = mintFee({ ...pool, k: LARGE_K, n: 0n });
  assert.equal(zero.denominator, 1_000_000n);
  assert.equal(zero.minted, 501n);
  assert.equal(zero.remainder, 0n);
  assert.deepEqual(zero.nominalShare, { num: 1n, den: 1n });
});

test('mintFee: the conditions under which nothing is minted', () => {
  // feeTo is the zero address.
  assert.deepEqual(mintFee({ ...pool, k: LARGE_K, feeOn: false }), { status: 'fee-off', minted: 0n, totalSupplyAfter: 1_000_000n });
  // kLast is 0.
  assert.equal(mintFee({ ...pool, kLast: 0n, k: LARGE_K }).status, 'no-k-last');
  // k has not grown, or has grown by less than one whole unit of the root.
  assert.equal(mintFee({ ...pool, k: pool.kLast }).status, 'no-growth');
  assert.equal(mintFee({ ...pool, k: pool.kLast - 1n }).status, 'no-growth');
  // 1,000,001^2 - 1 still has a root of 1,000,000.
  assert.equal(mintFee({ ...pool, k: 1_000_002_000_000n }).status, 'no-growth');
  assert.equal(mintFee({ ...pool, k: 1_000_002_000_001n }).status, 'rounds-to-zero');
  // Growth with no LP supply gives a zero numerator.
  assert.equal(mintFee({ kLast: pool.kLast, totalSupply: 0n, k: LARGE_K }).status, 'rounds-to-zero');

  for (const r of [mintFee({ ...pool, kLast: 0n, k: LARGE_K }), mintFee({ ...pool, k: pool.kLast }), mintFee({ ...pool, k: SMALL_K })]) {
    assert.equal(r.minted, 0n);
    assert.equal(r.totalSupplyAfter, pool.totalSupply);
  }
});

test('mintFee: an n large enough to overflow rootK * n reverts', () => {
  // rootK is 1,000,501, so rootK * 2^240 is above 2^256 - 1.
  assert.equal(mintFee({ ...pool, k: LARGE_K, n: 2n ** 240n }).status, 'reverts');
  // The largest n that still fits does not revert.
  const fits = (UINT256_MAX - 1_000_000n) / 1_000_501n;
  assert.equal(mintFee({ ...pool, k: LARGE_K, n: fits }).status, 'rounds-to-zero');
  assert.equal(mintFee({ ...pool, k: LARGE_K, n: fits + 1n }).status, 'reverts');
  // totalSupply * (rootK - rootKLast) can overflow too.
  assert.equal(mintFee({ kLast: pool.kLast, k: LARGE_K, totalSupply: UINT256_MAX }).status, 'reverts');
});

test('mintFee: a larger n never mints more, and the division identity holds', () => {
  for (const k of [SMALL_K, LARGE_K, 4_000_000_000_000n, 10n ** 30n]) {
    for (const totalSupply of [1n, 1_000n, 1_000_000n, 10n ** 24n]) {
      let last;
      for (let n = 0n; n <= 60n; n++) {
        const r = mintFee({ kLast: pool.kLast, k, totalSupply, n });
        assert.equal(r.numerator, r.minted * r.denominator + r.remainder);
        assert.ok(r.remainder < r.denominator);
        if (last !== undefined) assert.ok(r.minted <= last);
        last = r.minted;
      }
    }
  }
});

test('mintFee: rejects values the pair could not hold', () => {
  assert.throws(() => mintFee({ ...pool, k: -1n }), RangeError);
  assert.throws(() => mintFee({ ...pool, k: K_MAX + 1n }), RangeError);
  assert.throws(() => mintFee({ ...pool, kLast: K_MAX + 1n, k: 1n }), RangeError);
  assert.throws(() => mintFee({ ...pool, k: LARGE_K, n: -1n }), RangeError);
  assert.throws(() => mintFee({ ...pool, k: LARGE_K, totalSupply: UINT256_MAX + 1n }), RangeError);
  assert.throws(() => mintFee({ ...pool, k: 5 }), TypeError);
  assert.equal(mintFee({ ...pool, k: K_MAX }).status, 'minted');
});
