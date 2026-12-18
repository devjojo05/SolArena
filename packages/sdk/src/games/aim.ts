import { fairStream, readU16le } from '../crypto';

export const AIM_HITS_TO_WIN = 20;
export const AIM_GAME_MS = 60_000;
export const AIM_MIN_SHOT_MS = 80;
export const AIM_MAX_SHOTS = 1000;
export const AIM_LOOKAHEAD = 3;
export const AIM_SHRINK_SHOTS = 25;
const START_RM = 75;
const END_RM = 35;
const JITTER_RM = 3;
export const AIM_MIN_RADIUS = (END_RM - JITTER_RM) / 1000;
export const AIM_MAX_RADIUS = (START_RM + JITTER_RM) / 1000;

export interface AimTarget {
  x: number;
  y: number;
  r: number;
}

export function aimBaseRadius(i: number): number {
  return Math.round(START_RM - ((START_RM - END_RM) * Math.min(i, AIM_SHRINK_SHOTS)) / AIM_SHRINK_SHOTS) / 1000;
}

export function aimTarget(r: Uint8Array, i: number): AimTarget {
  const s = fairStream(r, i);
  const rm = Math.round(aimBaseRadius(i) * 1000) + (s[0]! % (2 * JITTER_RM + 1)) - JITTER_RM;
  const span = 1000 - 2 * rm + 1;
  return {
    x: (rm + (readU16le(s, 1) % span)) / 1000,
    y: (rm + (readU16le(s, 3) % span)) / 1000,
    r: rm / 1000,
  };
}

export function aimTargets(r: Uint8Array, from: number, count: number): AimTarget[] {
  return Array.from({ length: count }, (_, i) => aimTarget(r, from + i));
}

export function aimHit(t: { x: number; y: number; r: number }, x: number, y: number): boolean {
  const dx = x - t.x;
  const dy = y - t.y;
  return dx * dx + dy * dy <= t.r * t.r + 1e-12;
}
