import type { DuelGame } from '@solarena/sdk';

export type HistoryEntry =
  | { kind: 'duel'; ts: number; id: string; game: DuelGame; stake: string; outcome: 'win' | 'loss' | 'draw'; amount: string; fee: string; opponent: string | null }
  | { kind: 'snake'; ts: number; outcome: 'dead' | 'left'; amount: string; killer?: string }
  | { kind: 'deposit'; ts: number; amount: string; signature: string }
  | { kind: 'withdraw'; ts: number; amount: string; signature?: string }
  | { kind: 'exit'; ts: number; signature: string; step: string };

const key = (pubkey: string) => `solarena.history.${pubkey}`;

export function loadHistory(pubkey: string | null): HistoryEntry[] {
  if (!pubkey) return [];
  try {
    const v = JSON.parse(localStorage.getItem(key(pubkey)) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function addHistory(pubkey: string, e: HistoryEntry): HistoryEntry[] {
  const list = loadHistory(pubkey);
  if (e.kind === 'duel' && list.some((x) => x.kind === 'duel' && x.id === e.id)) return list;
  const next = [e, ...list].slice(0, 300);
  try {
    localStorage.setItem(key(pubkey), JSON.stringify(next));
  } catch {}
  return next;
}
