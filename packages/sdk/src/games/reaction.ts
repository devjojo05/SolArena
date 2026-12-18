import { fairStream, readU16le } from '../crypto';

export const REACTION_ROUNDS_TO_WIN = 3;
export const REACTION_BEST_OF = 5;
export const REACTION_MAX_ROUNDS = 9;
export const REACTION_MIN_DELAY_MS = 2000;
export const REACTION_DELAY_RANGE_MS = 4000;
export const REACTION_NO_CLICK_MS = 3000;
export const REACTION_HUMAN_MS = 100;
export const REACTION_DECOY_FROM = 1;
export const REACTION_DECOY_MS = 450;
export const REACTION_DECOY_MARGIN_MS = 600;

export function reactionDelayMs(r: Uint8Array, round: number): number {
  return REACTION_MIN_DELAY_MS + (readU16le(fairStream(r, round), 0) % REACTION_DELAY_RANGE_MS);
}

export function reactionDecoyMs(r: Uint8Array, round: number): number | null {
  if (round < REACTION_DECOY_FROM) return null;
  const s = fairStream(r, round);
  if (s[2]! % 3 === 0) return null;
  const span = reactionDelayMs(r, round) - REACTION_DECOY_MS - 2 * REACTION_DECOY_MARGIN_MS;
  return REACTION_DECOY_MARGIN_MS + (readU16le(s, 3) % (span + 1));
}

export function reactionTime(claimedMs: number | undefined, serverMs: number): number {
  const server = Math.max(0, Math.round(serverMs));
  if (claimedMs === undefined || !Number.isFinite(claimedMs)) return server;
  return Math.max(0, Math.min(Math.round(claimedMs), server));
}
