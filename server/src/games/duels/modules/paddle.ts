import {
  PADDLE_FIELD_HEIGHT,
  PADDLE_FIELD_WIDTH,
  PADDLE_POINTS_TO_WIN,
  PADDLE_SEND_HZ,
  PADDLE_SERVE_DELAY_MS,
  PADDLE_TICK_HZ,
  clampPaddleY,
  paddleServeBall,
  paddleStep,
  type DuelAction,
  type DuelRole,
  type PaddleData,
  type PaddleWorld,
  type Score,
} from '@solarena/sdk';
import { leader, scoreText, type DuelGameModule, type GameCtx } from '../types';

export const PADDLE_MAX_MS = 5 * 60_000;
const STEP_MS = 1000 / PADDLE_TICK_HZ;
const STEPS_PER_SEND = Math.round(PADDLE_TICK_HZ / PADDLE_SEND_HZ);

export class PaddleGame implements DuelGameModule {
  private world: PaddleWorld = {
    ball: { x: PADDLE_FIELD_WIDTH / 2, y: PADDLE_FIELD_HEIGHT / 2, vx: 0, vy: 0 },
    paddles: { creator: PADDLE_FIELD_HEIGHT / 2, opponent: PADDLE_FIELD_HEIGHT / 2 },
  };
  private targets = { creator: PADDLE_FIELD_HEIGHT / 2, opponent: PADDLE_FIELD_HEIGHT / 2 };
  private score: Score = { creator: 0, opponent: 0 };
  private point = 0;
  private serveAt = 0;
  private served = false;
  private simTime = 0;
  private startedAt = 0;
  private stepsSinceSend = 0;
  private done = false;

  constructor(private readonly ctx: GameCtx) {}

  start(): void {
    this.simTime = this.ctx.now();
    this.startedAt = this.simTime;
    this.serveAt = this.simTime + PADDLE_SERVE_DELAY_MS;
    this.ctx.update();
    this.loop();
  }

  private loop(): void {
    this.ctx.schedule(Math.floor(STEP_MS), () => {
      if (this.done) return;
      const now = this.ctx.now();
      let steps = 0;
      while (this.simTime + STEP_MS <= now && steps < 30 && !this.done) {
        this.step();
        steps++;
      }
      if (this.simTime + STEP_MS * 30 < now) this.simTime = now;
      if (this.done) return;
      if (this.stepsSinceSend >= STEPS_PER_SEND) {
        this.stepsSinceSend = 0;
        this.ctx.update();
      }
      this.loop();
    });
  }

  private step(): void {
    this.simTime += STEP_MS;
    this.stepsSinceSend++;
    if (!this.served && this.simTime >= this.serveAt) {
      this.world = { ...this.world, ball: paddleServeBall(this.ctx.r, this.point) };
      this.served = true;
    }
    const res = paddleStep(this.world, STEP_MS / 1000, this.targets);
    this.world = { ball: res.ball, paddles: res.paddles };
    if (res.scored) {
      const who: DuelRole = res.scored === 1 ? 'creator' : 'opponent';
      this.score[who]++;
      this.point++;
      if (this.score[who] >= PADDLE_POINTS_TO_WIN) return this.end(who, scoreText(this.score));
      this.world = { ...this.world, ball: { x: PADDLE_FIELD_WIDTH / 2, y: PADDLE_FIELD_HEIGHT / 2, vx: 0, vy: 0 } };
      this.served = false;
      this.serveAt = this.simTime + PADDLE_SERVE_DELAY_MS;
      this.stepsSinceSend = STEPS_PER_SEND;
    }
    if (this.simTime - this.startedAt >= PADDLE_MAX_MS) this.end(leader(this.score), `${scoreText(this.score)} (temps maximum atteint)`);
  }

  private end(winner: DuelRole | null, detail: string): void {
    this.done = true;
    this.ctx.finish(winner, detail);
  }

  action(role: DuelRole, a: DuelAction): void {
    if (a.kind !== 'paddle') return;
    this.targets[role] = clampPaddleY(a.y * PADDLE_FIELD_HEIGHT);
  }

  data(): PaddleData {
    const b = this.world.ball;
    const d: PaddleData = {
      score: { ...this.score },
      ball: { x: round4(b.x), y: round4(b.y), vx: round4(b.vx), vy: round4(b.vy) },
      paddles: { creator: round4(this.world.paddles.creator), opponent: round4(this.world.paddles.opponent) },
    };
    if (!this.served) d.serveAt = Math.round(this.serveAt);
    return d;
  }

  deadline(): number | null {
    return null;
  }
}

const round4 = (v: number) => Math.round(v * 10_000) / 10_000;
