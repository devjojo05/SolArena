import {
  REACTION_DECOY_MS,
  REACTION_HUMAN_MS,
  REACTION_MAX_ROUNDS,
  REACTION_NO_CLICK_MS,
  REACTION_ROUNDS_TO_WIN,
  reactionDecoyMs,
  reactionDelayMs,
  reactionTime,
  type DuelAction,
  type DuelRole,
  type PerRole,
  type ReactionData,
  type Score,
} from '@solarena/sdk';
import type { TimerHandle } from '../../../clock';
import { leader, other, scoreText, type DuelGameModule, type GameCtx } from '../types';

export const REACTION_PAUSE_MS = 2200;
export const REACTION_WAIT_OTHER_MS = 1000;

export class ReactionGame implements DuelGameModule {
  private round = 0;
  private score: Score = { creator: 0, opponent: 0 };
  private phase: ReactionData['phase'] = 'waiting';
  private goAt = 0;
  private clicks: PerRole<number | null> = { creator: null, opponent: null };
  private times: PerRole<number | null> | undefined;
  private lastWinner: DuelRole | null | undefined;
  private lastReason: ReactionData['lastReason'];
  private timer: TimerHandle | null = null;

  constructor(private readonly ctx: GameCtx) {}

  start(): void {
    this.beginRound();
  }

  private beginRound(): void {
    this.phase = 'waiting';
    this.clicks = { creator: null, opponent: null };
    const delay = reactionDelayMs(this.ctx.r, this.round);
    const decoy = reactionDecoyMs(this.ctx.r, this.round);
    this.goAt = this.ctx.now() + delay;
    this.timer = decoy === null ? this.ctx.schedule(delay, () => this.go()) : this.ctx.schedule(decoy, () => this.fake(delay - decoy));
    this.ctx.update();
  }

  private fake(untilGo: number): void {
    this.phase = 'fake';
    this.timer = this.ctx.schedule(REACTION_DECOY_MS, () => {
      this.phase = 'waiting';
      this.timer = this.ctx.schedule(untilGo - REACTION_DECOY_MS, () => this.go());
      this.ctx.update();
    });
    this.ctx.update();
  }

  private go(): void {
    this.phase = 'go';
    this.goAt = this.ctx.now();
    this.timer = this.ctx.schedule(REACTION_NO_CLICK_MS, () => this.resolve());
    this.ctx.update();
  }

  action(role: DuelRole, a: DuelAction): void {
    if (a.kind !== 'click') return;
    if (this.phase === 'waiting') return this.endRound(other(role), 'false_start', null);
    if (this.phase === 'fake') return this.endRound(other(role), 'decoy', null);
    if (this.phase !== 'go' || this.clicks[role] !== null) return;
    const ms = reactionTime(a.ms, this.ctx.now() - this.goAt);
    this.clicks[role] = ms;
    if (ms < REACTION_HUMAN_MS) return this.endRound(other(role), 'too_fast', { ...this.clicks });
    if (this.clicks[other(role)] !== null) return this.resolve();
    this.timer?.cancel();
    this.timer = this.ctx.schedule(REACTION_WAIT_OTHER_MS, () => this.resolve());
  }

  private resolve(): void {
    const { creator: c, opponent: o } = this.clicks;
    const times = { ...this.clicks };
    if (c === null && o === null) return this.endRound(null, 'timeout', times);
    if (c === null) return this.endRound('opponent', 'click', times);
    if (o === null) return this.endRound('creator', 'click', times);
    if (c === o) return this.endRound(null, 'tie', times);
    this.endRound(c < o ? 'creator' : 'opponent', 'click', times);
  }

  private endRound(winner: DuelRole | null, reason: NonNullable<ReactionData['lastReason']>, times: PerRole<number | null> | null): void {
    this.timer?.cancel();
    this.timer = null;
    this.lastWinner = winner;
    this.lastReason = reason;
    this.times = times ?? undefined;
    if (winner) this.score[winner]++;
    this.round++;
    this.phase = 'result';
    if (winner && this.score[winner] >= REACTION_ROUNDS_TO_WIN) return this.ctx.finish(winner, scoreText(this.score));
    if (this.round >= REACTION_MAX_ROUNDS) return this.ctx.finish(leader(this.score), `${scoreText(this.score)} après ${REACTION_MAX_ROUNDS} manches`);
    this.timer = this.ctx.schedule(REACTION_PAUSE_MS, () => this.beginRound());
    this.ctx.update();
  }

  data(): ReactionData {
    const d: ReactionData = { round: this.round, score: { ...this.score }, phase: this.phase };
    if (this.times) d.times = { ...this.times };
    if (this.lastWinner !== undefined) d.lastWinner = this.lastWinner;
    if (this.lastReason) d.lastReason = this.lastReason;
    return d;
  }

  deadline(): number | null {
    return this.phase === 'go' ? this.goAt + REACTION_NO_CLICK_MS : null;
  }
}
