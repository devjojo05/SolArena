import type { DuelAction, DuelDataMap, DuelGame, DuelRole } from '@solarena/sdk';
import type { TimerHandle } from '../../clock';

export interface GameCtx {
  readonly r: Uint8Array;
  now(): number;
  schedule(ms: number, fn: () => void): TimerHandle;
  finish(winner: DuelRole | null, detail: string): void;
  update(): void;
  notify(role: DuelRole, message: string): void;
}

export interface DuelGameModule<G extends DuelGame = DuelGame> {
  start(): void;
  action(role: DuelRole, action: DuelAction): void;
  data(): DuelDataMap[G];
  deadline(): number | null;
}

export type ModuleFactory = (ctx: GameCtx) => DuelGameModule;

export const other = (r: DuelRole): DuelRole => (r === 'creator' ? 'opponent' : 'creator');
export const roleNum = (r: DuelRole): 1 | 2 => (r === 'creator' ? 1 : 2);

export function leader(score: { creator: number; opponent: number }): DuelRole | null {
  if (score.creator > score.opponent) return 'creator';
  if (score.opponent > score.creator) return 'opponent';
  return null;
}

export const scoreText = (s: { creator: number; opponent: number }) => `${s.creator} – ${s.opponent}`;

export class UserError extends Error {}
