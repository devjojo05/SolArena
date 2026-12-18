import {
  AIM_GAME_MS,
  AIM_HITS_TO_WIN,
  AIM_LOOKAHEAD,
  AIM_MAX_SHOTS,
  AIM_MIN_SHOT_MS,
  aimHit,
  aimTarget,
  aimTargets,
  type AimData,
  type DuelAction,
  type DuelRole,
  type PerRole,
  type Score,
} from '@solarena/sdk';
import type { TimerHandle } from '../../../clock';
import { leader, scoreText, type DuelGameModule, type GameCtx } from '../types';

export const AIM_START_MS = 2000;

export class AimGame implements DuelGameModule {
  private started = false;
  private startAt = 0;
  private index: PerRole<number> = { creator: 0, opponent: 0 };
  private score: Score = { creator: 0, opponent: 0 };
  private misses: Score = { creator: 0, opponent: 0 };
  private lastShot: PerRole<number> = { creator: -Infinity, opponent: -Infinity };
  private timer: TimerHandle | null = null;

  constructor(private readonly ctx: GameCtx) {}

  start(): void {
    this.startAt = this.ctx.now() + AIM_START_MS;
    this.timer = this.ctx.schedule(AIM_START_MS, () => {
      this.started = true;
      this.startAt = this.ctx.now();
      this.timer = this.ctx.schedule(AIM_GAME_MS, () => this.ctx.finish(leader(this.score), `${scoreText(this.score)} (temps écoulé)`));
      this.ctx.update();
    });
    this.ctx.update();
  }

  action(role: DuelRole, a: DuelAction): void {
    if (a.kind !== 'aim' || !this.started) return;
    const i = this.index[role];
    if (a.target !== i || i >= AIM_MAX_SHOTS - AIM_LOOKAHEAD) return;
    const now = this.ctx.now();
    if (now - this.lastShot[role] < AIM_MIN_SHOT_MS) return;
    this.lastShot[role] = now;
    if (aimHit(aimTarget(this.ctx.r, i), a.x, a.y)) this.score[role]++;
    else this.misses[role]++;
    this.index[role] = i + 1;
    if (this.score[role] >= AIM_HITS_TO_WIN) {
      this.timer?.cancel();
      return this.ctx.finish(role, scoreText(this.score));
    }
    this.ctx.update();
  }

  data(): AimData {
    const d: AimData = { started: this.started, score: { ...this.score }, misses: { ...this.misses }, index: { ...this.index } };
    if (this.started)
      d.targets = {
        creator: aimTargets(this.ctx.r, this.index.creator, AIM_LOOKAHEAD),
        opponent: aimTargets(this.ctx.r, this.index.opponent, AIM_LOOKAHEAD),
      };
    return d;
  }

  deadline(): number | null {
    return this.started ? this.startAt + AIM_GAME_MS : this.startAt;
  }
}
