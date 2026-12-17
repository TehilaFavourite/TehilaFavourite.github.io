// Arithmetic for the ERC-4626 inflation attack.
//
// Every amount is a BigInt in the token's smallest unit, so division floors
// exactly as it does for uint256 in Solidity. Nothing here touches the DOM.
//
// Sequence modelled:
//   1. The attacker deposits into an empty vault.
//   2. The attacker transfers tokens straight to the vault (a donation).
//      The vault's assets grow and no shares are minted.
//   3. The victim deposits.
//   4. Each party's whole share balance is priced at the state after step 3.

export const UINT256_MAX = (1n << 256n) - 1n;
export const MAX_OFFSET = 36;

/**
 * One floored division, with its parts kept so the working can be shown.
 * numerator = x * y, quotient = numerator / denominator rounded down,
 * and numerator === quotient * denominator + remainder.
 * @param {bigint} x
 * @param {bigint} y
 * @param {bigint} denominator
 */
function mulDivDown(x, y, denominator) {
  const numerator = x * y;
  return {
    x,
    y,
    numerator,
    denominator,
    quotient: numerator / denominator,
    remainder: numerator % denominator,
  };
}

/**
 * @param {string} name
 * @param {unknown} value
 */
function requireUint256(name, value) {
  if (typeof value !== 'bigint') throw new TypeError(`${name} must be a BigInt`);
  if (value < 0n || value > UINT256_MAX) throw new RangeError(`${name} must be between 0 and 2^256 - 1`);
}

// The virtual-offset branches of convertToShares and convertToAssets mirror
// OpenZeppelin Contracts, contracts/token/ERC20/extensions/ERC4626.sol:
// _convertToShares, _convertToAssets and _decimalsOffset, with rounding down
// as deposit and redeem use it.
// OpenZeppelin Contracts version checked against:

/**
 * Shares minted for a deposit of `assets`, rounded down.
 *
 * Plain vault:    assets * totalSupply / totalAssets, or 1:1 while the vault has no shares.
 * Virtual offset: assets * (totalSupply + 10^offset) / (totalAssets + 1)
 *
 * @param {bigint} assets
 * @param {{ totalAssets: bigint, totalSupply: bigint }} state
 * @param {bigint | null} virtualShares 10^offset, or null for a plain vault
 */
export function convertToShares(assets, state, virtualShares) {
  if (virtualShares !== null) {
    return { rule: 'virtual', ...mulDivDown(assets, state.totalSupply + virtualShares, state.totalAssets + 1n) };
  }
  if (state.totalSupply === 0n) return { rule: 'first-deposit', ...mulDivDown(assets, 1n, 1n) };
  return { rule: 'pro-rata', ...mulDivDown(assets, state.totalSupply, state.totalAssets) };
}

/**
 * Assets paid out for redeeming `shares`, rounded down.
 *
 * Plain vault:    shares * totalAssets / totalSupply
 * Virtual offset: shares * (totalAssets + 1) / (totalSupply + 10^offset)
 *
 * @param {bigint} shares
 * @param {{ totalAssets: bigint, totalSupply: bigint }} state
 * @param {bigint | null} virtualShares 10^offset, or null for a plain vault
 */
export function convertToAssets(shares, state, virtualShares) {
  if (virtualShares !== null) {
    return { rule: 'virtual', ...mulDivDown(shares, state.totalAssets + 1n, state.totalSupply + virtualShares) };
  }
  if (state.totalSupply === 0n) return { rule: 'no-shares', ...mulDivDown(0n, 1n, 1n) };
  return { rule: 'pro-rata', ...mulDivDown(shares, state.totalAssets, state.totalSupply) };
}

/**
 * Runs the four steps and returns every intermediate value.
 *
 * @param {object} input
 * @param {bigint} input.attackerDeposit assets the attacker deposits first
 * @param {bigint} input.donation assets the attacker transfers straight to the vault
 * @param {bigint} input.victimDeposit assets the victim deposits
 * @param {number | null} [input.offset] decimals offset for virtual shares, or null for a plain vault
 */
export function simulate({ attackerDeposit, donation, victimDeposit, offset = null }) {
  requireUint256('attackerDeposit', attackerDeposit);
  requireUint256('donation', donation);
  requireUint256('victimDeposit', victimDeposit);
  if (offset !== null && (!Number.isInteger(offset) || offset < 0 || offset > MAX_OFFSET)) {
    throw new RangeError(`offset must be a whole number from 0 to ${MAX_OFFSET}, or null`);
  }
  const virtualShares = offset === null ? null : 10n ** BigInt(offset);

  // 1. Attacker deposits into the empty vault.
  const empty = { totalAssets: 0n, totalSupply: 0n };
  const attackerMint = convertToShares(attackerDeposit, empty, virtualShares);
  const afterAttackerDeposit = { totalAssets: attackerDeposit, totalSupply: attackerMint.quotient };

  // 2. Donation: assets go up, share supply does not move.
  const afterDonation = {
    totalAssets: afterAttackerDeposit.totalAssets + donation,
    totalSupply: afterAttackerDeposit.totalSupply,
  };

  // 3. Victim deposits at the inflated share price.
  const victimMint = convertToShares(victimDeposit, afterDonation, virtualShares);
  const afterVictimDeposit = {
    totalAssets: afterDonation.totalAssets + victimDeposit,
    totalSupply: afterDonation.totalSupply + victimMint.quotient,
  };
  requireUint256('total assets in the vault', afterVictimDeposit.totalAssets);
  requireUint256('total share supply', afterVictimDeposit.totalSupply);

  // 4. Price each party's whole balance at the same state.
  const attackerRedeem = convertToAssets(attackerMint.quotient, afterVictimDeposit, virtualShares);
  const victimRedeem = convertToAssets(victimMint.quotient, afterVictimDeposit, virtualShares);

  const attackerPaid = attackerDeposit + donation;
  return {
    model: virtualShares === null ? 'plain' : 'virtual',
    virtualShares: virtualShares ?? 0n,
    virtualAssets: virtualShares === null ? 0n : 1n,
    steps: { attackerMint, victimMint, attackerRedeem, victimRedeem },
    states: { afterAttackerDeposit, afterDonation, afterVictimDeposit },
    attacker: {
      shares: attackerMint.quotient,
      paid: attackerPaid,
      redeemable: attackerRedeem.quotient,
      net: attackerRedeem.quotient - attackerPaid,
    },
    victim: {
      shares: victimMint.quotient,
      paid: victimDeposit,
      redeemable: victimRedeem.quotient,
      net: victimRedeem.quotient - victimDeposit,
    },
    // Assets neither party can redeem at this state: rounding dust, plus the
    // part of the vault that belongs to the virtual shares.
    unclaimed: afterVictimDeposit.totalAssets - attackerRedeem.quotient - victimRedeem.quotient,
  };
}
