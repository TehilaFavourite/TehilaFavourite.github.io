import assert from 'node:assert/strict';
import { test } from 'node:test';
import { simulate, convertToShares, convertToAssets, UINT256_MAX, MAX_OFFSET } from './erc4626.js';

// Expected values in the worked examples were calculated by hand.

test('plain vault: victim deposit equal to the donation mints zero shares', () => {
  const r = simulate({ attackerDeposit: 1n, donation: 10_000n, victimDeposit: 10_000n });

  assert.equal(r.model, 'plain');
  assert.equal(r.steps.attackerMint.rule, 'first-deposit');
  assert.equal(r.attacker.shares, 1n);
  assert.deepEqual(r.states.afterDonation, { totalAssets: 10_001n, totalSupply: 1n });

  // 10000 * 1 / 10001 = 0 remainder 10000
  assert.equal(r.steps.victimMint.rule, 'pro-rata');
  assert.equal(r.steps.victimMint.numerator, 10_000n);
  assert.equal(r.steps.victimMint.denominator, 10_001n);
  assert.equal(r.steps.victimMint.quotient, 0n);
  assert.equal(r.steps.victimMint.remainder, 10_000n);

  assert.deepEqual(r.states.afterVictimDeposit, { totalAssets: 20_001n, totalSupply: 1n });
  assert.equal(r.attacker.redeemable, 20_001n);
  assert.equal(r.attacker.net, 10_000n);
  assert.equal(r.victim.redeemable, 0n);
  assert.equal(r.victim.net, -10_000n);
  assert.equal(r.unclaimed, 0n);
});

test('plain vault: a larger victim deposit mints one share and loses the remainder', () => {
  const r = simulate({ attackerDeposit: 1n, donation: 10_000n, victimDeposit: 20_000n });

  // 20000 * 1 / 10001 = 1 remainder 9999
  assert.equal(r.steps.victimMint.quotient, 1n);
  assert.equal(r.steps.victimMint.remainder, 9_999n);
  assert.deepEqual(r.states.afterVictimDeposit, { totalAssets: 30_001n, totalSupply: 2n });

  // Each holds 1 of 2 shares: 1 * 30001 / 2 = 15000 remainder 1
  assert.equal(r.attacker.redeemable, 15_000n);
  assert.equal(r.victim.redeemable, 15_000n);
  assert.equal(r.attacker.net, 4_999n);
  assert.equal(r.victim.net, -5_000n);
  assert.equal(r.unclaimed, 1n);
});

test('plain vault: a donation half the victim deposit takes part of it', () => {
  const r = simulate({ attackerDeposit: 1n, donation: 5_000n, victimDeposit: 10_000n });

  // 10000 * 1 / 5001 = 1 remainder 4999
  assert.equal(r.victim.shares, 1n);
  assert.equal(r.steps.victimMint.remainder, 4_999n);
  assert.deepEqual(r.states.afterVictimDeposit, { totalAssets: 15_001n, totalSupply: 2n });

  // Each share redeems 1 * 15001 / 2 = 7500 remainder 1
  assert.equal(r.attacker.redeemable, 7_500n);
  assert.equal(r.victim.redeemable, 7_500n);
  assert.equal(r.attacker.net, 2_499n);
  assert.equal(r.victim.net, -2_500n);
  assert.equal(r.unclaimed, 1n);
});

test('plain vault: with no donation the victim gets a fair share', () => {
  const r = simulate({ attackerDeposit: 1_000n, donation: 0n, victimDeposit: 500n });

  assert.equal(r.victim.shares, 500n);
  assert.equal(r.steps.victimMint.remainder, 0n);
  assert.equal(r.attacker.net, 0n);
  assert.equal(r.victim.net, 0n);
  assert.equal(r.unclaimed, 0n);
});

test('plain vault: with no attacker deposit the donation goes to the first depositor', () => {
  const r = simulate({ attackerDeposit: 0n, donation: 10_000n, victimDeposit: 500n });

  assert.equal(r.attacker.shares, 0n);
  assert.equal(r.steps.victimMint.rule, 'first-deposit');
  assert.equal(r.victim.shares, 500n);
  assert.equal(r.victim.redeemable, 10_500n);
  assert.equal(r.attacker.redeemable, 0n);
  assert.equal(r.attacker.net, -10_000n);
});

test('virtual shares, offset 0: the same attack costs the attacker', () => {
  const r = simulate({ attackerDeposit: 1n, donation: 10_000n, victimDeposit: 10_000n, offset: 0 });

  assert.equal(r.model, 'virtual');
  assert.equal(r.virtualShares, 1n);
  assert.equal(r.virtualAssets, 1n);

  // Attacker: 1 * (0 + 1) / (0 + 1) = 1
  assert.equal(r.attacker.shares, 1n);

  // Victim: 10000 * (1 + 1) / (10001 + 1) = 20000 / 10002 = 1 remainder 9998
  assert.equal(r.steps.victimMint.numerator, 20_000n);
  assert.equal(r.steps.victimMint.denominator, 10_002n);
  assert.equal(r.steps.victimMint.quotient, 1n);
  assert.equal(r.steps.victimMint.remainder, 9_998n);
  assert.deepEqual(r.states.afterVictimDeposit, { totalAssets: 20_001n, totalSupply: 2n });

  // Each redeems 1 * (20001 + 1) / (2 + 1) = 6667 remainder 1
  assert.equal(r.attacker.redeemable, 6_667n);
  assert.equal(r.victim.redeemable, 6_667n);
  assert.equal(r.attacker.net, -3_334n);
  assert.equal(r.victim.net, -3_333n);
  assert.equal(r.unclaimed, 6_667n);
});

test('virtual shares, offset 3: the victim loses almost nothing', () => {
  const r = simulate({ attackerDeposit: 1n, donation: 10_000n, victimDeposit: 10_000n, offset: 3 });

  assert.equal(r.virtualShares, 1_000n);

  // Attacker: 1 * (0 + 1000) / (0 + 1) = 1000
  assert.equal(r.attacker.shares, 1_000n);

  // Victim: 10000 * (1000 + 1000) / (10001 + 1) = 20000000 / 10002 = 1999 remainder 6002
  assert.equal(r.steps.victimMint.numerator, 20_000_000n);
  assert.equal(r.steps.victimMint.denominator, 10_002n);
  assert.equal(r.steps.victimMint.quotient, 1_999n);
  assert.equal(r.steps.victimMint.remainder, 6_002n);
  assert.deepEqual(r.states.afterVictimDeposit, { totalAssets: 20_001n, totalSupply: 2_999n });

  // Attacker: 1000 * 20002 / 3999 = 5001 remainder 3001
  assert.equal(r.attacker.redeemable, 5_001n);
  assert.equal(r.steps.attackerRedeem.remainder, 3_001n);
  // Victim: 1999 * 20002 / 3999 = 9998 remainder 1996
  assert.equal(r.victim.redeemable, 9_998n);
  assert.equal(r.steps.victimRedeem.remainder, 1_996n);

  assert.equal(r.attacker.net, -5_000n);
  assert.equal(r.victim.net, -2n);
});

test('18-decimal amounts stay exact beyond the range of a JavaScript number', () => {
  const e18 = 10n ** 18n;

  // 1e18 * 1 / (1e18 + 1) = 0
  const zero = simulate({ attackerDeposit: 1n, donation: e18, victimDeposit: e18 });
  assert.equal(zero.victim.shares, 0n);
  assert.equal(zero.attacker.redeemable, 2n * e18 + 1n);

  // (2e18 + 1) * 1 / (1e18 + 1) = 1 remainder 1e18
  const one = simulate({ attackerDeposit: 1n, donation: e18, victimDeposit: 2n * e18 + 1n });
  assert.equal(one.victim.shares, 1n);
  assert.equal(one.steps.victimMint.remainder, e18);
});

test('every division satisfies numerator = quotient * denominator + remainder', () => {
  for (const offset of [null, 0, 3, 6]) {
    for (const attackerDeposit of [0n, 1n, 7n, 1_000n]) {
      for (const donation of [0n, 1n, 999n, 10n ** 18n]) {
        for (const victimDeposit of [0n, 1n, 1_000n, 10n ** 18n + 3n]) {
          const r = simulate({ attackerDeposit, donation, victimDeposit, offset });
          for (const s of Object.values(r.steps)) {
            assert.equal(s.numerator, s.x * s.y);
            assert.equal(s.numerator, s.quotient * s.denominator + s.remainder);
            assert.ok(s.remainder >= 0n && s.remainder < s.denominator);
          }
        }
      }
    }
  }
});

test('the vault never owes more than it holds, and the victim never profits from an attack', () => {
  for (const offset of [null, 0, 1, 3, 6]) {
    for (let a = 0n; a <= 12n; a++) {
      for (let d = 0n; d <= 40n; d += 3n) {
        for (let v = 0n; v <= 60n; v += 7n) {
          const r = simulate({ attackerDeposit: a, donation: d, victimDeposit: v, offset });
          const { totalAssets } = r.states.afterVictimDeposit;

          assert.equal(r.attacker.redeemable + r.victim.redeemable + r.unclaimed, totalAssets);
          assert.ok(r.unclaimed >= 0n);

          // In a plain vault with no attacker deposit the victim is the first
          // depositor and collects the donation, so that case is excluded.
          if (offset !== null || a > 0n) assert.ok(r.victim.redeemable <= v);
        }
      }
    }
  }
});

test('virtual shares, offset 0: the attacker never profits', () => {
  for (let a = 0n; a <= 12n; a++) {
    for (let d = 0n; d <= 60n; d++) {
      for (let v = 0n; v <= 60n; v++) {
        const r = simulate({ attackerDeposit: a, donation: d, victimDeposit: v, offset: 0 });
        assert.ok(r.attacker.net <= 0n);
      }
    }
  }
});

test('convertToShares and convertToAssets apply the documented formulas', () => {
  const state = { totalAssets: 300n, totalSupply: 100n };

  assert.equal(convertToShares(10n, state, null).quotient, 3n); // 10 * 100 / 300
  assert.equal(convertToAssets(10n, state, null).quotient, 30n); // 10 * 300 / 100
  assert.equal(convertToShares(10n, state, 10n).quotient, 3n); // 10 * 110 / 301 = 3 remainder 197
  assert.equal(convertToShares(10n, state, 10n).remainder, 197n);
  assert.equal(convertToAssets(10n, state, 10n).quotient, 27n); // 10 * 301 / 110 = 27 remainder 40
  assert.equal(convertToAssets(10n, state, 10n).remainder, 40n);
});

test('rejects values Solidity could not hold', () => {
  const ok = { attackerDeposit: 1n, donation: 1n, victimDeposit: 1n };

  assert.throws(() => simulate({ ...ok, donation: -1n }), RangeError);
  assert.throws(() => simulate({ ...ok, victimDeposit: UINT256_MAX + 1n }), RangeError);
  assert.throws(() => simulate({ ...ok, attackerDeposit: 1 }), TypeError);
  assert.throws(() => simulate({ ...ok, offset: -1 }), RangeError);
  assert.throws(() => simulate({ ...ok, offset: 1.5 }), RangeError);
  assert.throws(() => simulate({ ...ok, offset: MAX_OFFSET + 1 }), RangeError);
  // The vault's balance itself would overflow uint256.
  assert.throws(() => simulate({ attackerDeposit: UINT256_MAX, donation: 1n, victimDeposit: 0n }), RangeError);
});
