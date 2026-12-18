import { unitsToAvax, shortAddress } from '@solarena/sdk';

export function avax(l: bigint | string | null | undefined, digits = 4): string {
  if (l == null) return '—';
  const v = typeof l === 'string' ? BigInt(l || '0') : l;
  const s = unitsToAvax(v);
  const [w, f = ''] = s.split('.');
  const frac = f.slice(0, digits).replace(/0+$/, '');
  return (frac ? `${w},${frac}` : w!) ;
}

export const short = (a: string | null | undefined) => (a ? shortAddress(a, 4) : '—');

export function randomSeed(): string {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function timeAgo(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return `il y a ${Math.max(s, 0)} s`;
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  return new Date(ts).toLocaleDateString('fr-FR');
}
