import { U64_MAX, UNITS_PER_AVAX } from './constants';

const AVAX_DECIMALS = 9;

export function unitsToAvax(units: bigint): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const whole = abs / UNITS_PER_AVAX;
  const frac = (abs % UNITS_PER_AVAX).toString().padStart(AVAX_DECIMALS, '0').replace(/0+$/, '');
  return (negative ? '-' : '') + whole.toString() + (frac ? '.' + frac : '');
}

export function avaxToUnits(s: string): bigint {
  const t = s.trim().replace(',', '.');
  const m = /^(\d*)(?:\.(\d*))?$/.exec(t);
  const whole = m?.[1] ?? '';
  const frac = m?.[2] ?? '';
  if (!m || (whole === '' && frac === '')) throw new Error(`Montant AVAX invalide : « ${s} »`);
  if (frac.length > AVAX_DECIMALS) throw new Error(`Trop de décimales (9 au maximum) : « ${s} »`);
  const units = BigInt(whole || '0') * UNITS_PER_AVAX + BigInt(frac.padEnd(AVAX_DECIMALS, '0'));
  if (units > U64_MAX) throw new Error(`Montant trop grand : « ${s} »`);
  return units;
}

export function formatAvax(units: bigint | string): string {
  return `${unitsToAvax(typeof units === 'string' ? BigInt(units) : units)} AVAX`;
}

export function isAddressString(v: unknown): v is `0x${string}` {
  return typeof v === 'string' && /^0x[0-9a-fA-F]{40}$/.test(v);
}

export function shortAddress(address: string, chars = 4): string {
  const prefix = address.startsWith('0x') ? 2 : 0;
  return address.length <= prefix + chars * 2 + 1 ? address : `${address.slice(0, prefix + chars)}…${address.slice(-chars)}`;
}
