import { BPS_DENOM, FEE_BPS, U64_MAX } from './constants';

export function feeOf(amount: bigint): bigint {
  if (amount < 0n || amount > U64_MAX) throw new Error('montant hors limites (u64)');
  return (amount * FEE_BPS) / BPS_DENOM;
}

export function winPayout(stake: bigint): { fee: bigint; winnerGets: bigint } {
  const fee = feeOf(stake);
  return { fee, winnerGets: stake - fee };
}
