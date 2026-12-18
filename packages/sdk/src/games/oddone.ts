import { FairRng, fairStream, readU16le } from '../crypto';

export const ODD_ROUNDS = 10;
export const ODD_ROUND_MS = 15_000;
export const ODD_LOCK_MS = 1000;
export const ODD_SYMBOLS = 8;
export const ODD_INKS = 8;
export const ODD_MAX_SIZE = 8;
export const ODD_MIX_FROM = 3;
export const ODD_FLIP_FROM = 4;
export const ODD_SMALL_FROM = 6;
export const ODD_SMALL_SCALE = 0.7;
export const ODD_FLIPPABLE: readonly number[] = [0, 1, 4, 7];

export interface OddGrid {
  size: number;
  base: number;
  odd: number;
  cell: number;
  ink: number;
  flip: boolean;
  small: boolean;
  inks?: number[];
}

export function oddSize(round: number): number {
  return round < 2 ? 5 : round < 5 ? 6 : round < 8 ? 7 : ODD_MAX_SIZE;
}

export function oddGrid(r: Uint8Array, round: number): OddGrid {
  const s = fairStream(r, round);
  const size = oddSize(round);
  const base = s[0]! % ODD_SYMBOLS;
  const small = round >= ODD_SMALL_FROM && s[6]! % 3 === 0;
  const flip = !small && round >= ODD_FLIP_FROM && ODD_FLIPPABLE.includes(base) && s[5]! % 2 === 0;
  const odd = flip || small ? base : (base + 1 + (s[1]! % (ODD_SYMBOLS - 1))) % ODD_SYMBOLS;
  const grid: OddGrid = { size, base, odd, cell: readU16le(s, 2) % (size * size), ink: s[4]! % ODD_INKS, flip, small };
  if (round >= ODD_MIX_FROM) {
    const rng = new FairRng(r, 0x1000 + round * 16);
    grid.inks = Array.from({ length: size * size }, () => rng.int(ODD_INKS));
  }
  return grid;
}
