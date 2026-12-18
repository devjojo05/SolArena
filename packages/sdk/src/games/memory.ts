import { FairRng } from '../crypto';

export const MEMORY_PAIRS = 12;
export const MEMORY_CARDS = MEMORY_PAIRS * 2;
export const MEMORY_TWIN_FROM = 8;
export const MEMORY_FLIP_MS = 15_000;
export const MEMORY_MAX_TIMEOUTS = 3;
export const MEMORY_REVEAL_MS = 1200;

export function memoryLayout(r: Uint8Array): number[] {
  const cards = Array.from({ length: MEMORY_CARDS }, (_, i) => i >> 1);
  const rng = new FairRng(r, 0);
  for (let i = MEMORY_CARDS - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const t = cards[i]!;
    cards[i] = cards[j]!;
    cards[j] = t;
  }
  return cards;
}
