import {
  RPS_MAX_ROUNDS,
  RPS_ROUNDS_TO_WIN,
  RPS_ROUND_MS,
  rpsOutcome,
  type DuelAction,
  type DuelRole,
  type RpsChoice,
  type RpsData,
  type Score,
} from '@solarena/sdk';
import type { TimerHandle } from '../../../clock';
import { leader, scoreText, type DuelGameModule, type GameCtx } from '../types';

export const RPS_PAUSE_MS = 2600;

export class RpsGame implements DuelGameModule {
  private round = 0;
  private score: Score = { creator: 0, opponent: 0 };
  private picks: { creator: RpsChoice | null; opponent: RpsChoice | null } = { creator: null, opponent: null };
  private lastChoices: RpsData['lastChoices'];
  private lastWinner: DuelRole | null | undefined;
  private picking = false;
  private roundDeadline = 0;
  private timer: TimerHandle | null = null;

  constructor(private readonly ctx: GameCtx) {}

  start(): void {
    this.beginRound();
  }

  private beginRound(): void {
    this.picks = { creator: null, opponent: null };
    this.lastChoices = undefined;
    this.picking = true;
    this.roundDeadline = this.ctx.now() + RPS_ROUND_MS;
    this.timer = this.ctx.schedule(RPS_ROUND_MS, () => this.resolve());
    this.ctx.update();
  }

  action(role: DuelRole, a: DuelAction): void {
    if (a.kind !== 'rps' || !this.picking || this.picks[role] !== null) return;
    this.picks[role] = a.choice;
    if (this.picks.creator !== null && this.picks.opponent !== null) this.resolve();
    else this.ctx.update();
  }

  private resolve(): void {
    this.timer?.cancel();
    this.timer = null;
    this.picking = false;
    const { creator: c, opponent: o } = this.picks;
    let winner: DuelRole | null;
    if (c === null && o === null) winner = null;
    else if (c === null) winner = 'opponent';
    else if (o === null) winner = 'creator';
    else {
      const out = rpsOutcome(c, o);
      winner = out === 0 ? null : out === 1 ? 'creator' : 'opponent';
    }
    this.lastChoices = { creator: c, opponent: o };
    this.lastWinner = winner;
    if (winner) this.score[winner]++;
    this.round++;
    if (winner && this.score[winner] >= RPS_ROUNDS_TO_WIN) return this.ctx.finish(winner, scoreText(this.score));
    if (this.round >= RPS_MAX_ROUNDS) return this.ctx.finish(leader(this.score), `${scoreText(this.score)} après ${RPS_MAX_ROUNDS} manches`);
    this.timer = this.ctx.schedule(RPS_PAUSE_MS, () => this.beginRound());
    this.ctx.update();
  }

  data(): RpsData {
    const d: RpsData = {
      round: this.round,
      score: { ...this.score },
      phase: this.picking ? 'pick' : 'reveal',
      played: { creator: this.picks.creator !== null, opponent: this.picks.opponent !== null },
    };
    if (this.lastChoices) d.lastChoices = { ...this.lastChoices };
    if (this.lastWinner !== undefined) d.lastWinner = this.lastWinner;
    return d;
  }

  deadline(): number | null {
    return this.picking ? this.roundDeadline : null;
  }
}
