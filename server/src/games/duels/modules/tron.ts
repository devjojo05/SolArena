import {
  TRON_COUNTDOWN_MS,
  TRON_H,
  TRON_MAX_ROUNDS,
  TRON_MAX_ROUND_TICKS,
  TRON_QUEUE,
  TRON_RESULT_MS,
  TRON_ROUNDS_TO_WIN,
  TRON_W,
  tronCanTurn,
  tronCell,
  tronStart,
  tronStepMs,
  tronStep,
  type DuelAction,
  type DuelRole,
  type PerRole,
  type Score,
  type TronCycle,
  type TronData,
  type TronDir,
} from '@solarena/sdk';
import { leader, roleNum, scoreText, type DuelGameModule, type GameCtx } from '../types';

const ROLES = ['creator', 'opponent'] as const;

export class TronGame implements DuelGameModule {
  private round = 0;
  private score: Score = { creator: 0, opponent: 0 };
  private phase: TronData['phase'] = 'countdown';
  private readonly grid = new Uint8Array(TRON_W * TRON_H);
  private cycles: PerRole<TronCycle> = { creator: tronStart('creator'), opponent: tronStart('opponent') };
  private paths: PerRole<[number, number][]> = { creator: [], opponent: [] };
  private queue: PerRole<TronDir[]> = { creator: [], opponent: [] };
  private crashed: PerRole<boolean> | undefined;
  private lastWinner: DuelRole | null | undefined;
  private tick = 0;
  private simTime = 0;
  private phaseEnd = 0;
  private done = false;

  constructor(private readonly ctx: GameCtx) {}

  start(): void {
    this.resetRound();
    this.loop();
  }

  private resetRound(): void {
    this.grid.fill(0);
    for (const role of ROLES) {
      const c = tronStart(role);
      this.cycles[role] = c;
      this.grid[tronCell(c.x, c.y)] = roleNum(role);
      this.paths[role] = [[c.x, c.y]];
      this.queue[role] = [];
    }
    this.crashed = undefined;
    this.tick = 0;
    this.phase = 'countdown';
    this.phaseEnd = this.ctx.now() + TRON_COUNTDOWN_MS;
    this.ctx.update();
  }

  private loop(): void {
    this.ctx.schedule(Math.floor(this.stepMs()), () => {
      if (this.done) return;
      const now = this.ctx.now();
      if (this.phase === 'countdown') {
        if (now >= this.phaseEnd) {
          this.phase = 'run';
          this.simTime = now;
          this.ctx.update();
        }
      } else if (this.phase === 'run') {
        let steps = 0;
        while (this.simTime + this.stepMs() <= now && steps < 5 && this.phase === 'run') {
          this.step();
          steps++;
        }
        if (this.done) return;
        if (this.phase === 'run' && this.simTime + this.stepMs() * 5 < now) this.simTime = now;
        if (steps > 0 && this.phase === 'run') this.ctx.update();
      } else if (now >= this.phaseEnd) this.resetRound();
      this.loop();
    });
  }

  private stepMs(): number {
    return tronStepMs(this.tick);
  }

  private step(): void {
    this.simTime += this.stepMs();
    this.tick++;
    for (const role of ROLES) {
      const q = this.queue[role];
      while (q.length) {
        const d = q.shift()!;
        if (tronCanTurn(this.cycles[role].dir, d)) {
          this.cycles[role] = { ...this.cycles[role], dir: d };
          break;
        }
      }
    }
    const res = tronStep(this.grid, this.cycles.creator, this.cycles.opponent);
    this.cycles = { creator: res.a, opponent: res.b };
    if (!res.crashA) this.extend('creator');
    if (!res.crashB) this.extend('opponent');
    if (res.crashA || res.crashB) {
      const winner: DuelRole | null = res.crashA && res.crashB ? null : res.crashA ? 'opponent' : 'creator';
      return this.endRound(winner, { creator: res.crashA, opponent: res.crashB });
    }
    if (this.tick >= TRON_MAX_ROUND_TICKS) this.endRound(null, { creator: false, opponent: false });
  }

  private extend(role: DuelRole): void {
    const p = this.paths[role];
    const c = this.cycles[role];
    const n = p.length;
    if (n >= 2) {
      const [ax, ay] = p[n - 2]!;
      const [bx, by] = p[n - 1]!;
      if (Math.sign(bx - ax) === Math.sign(c.x - bx) && Math.sign(by - ay) === Math.sign(c.y - by)) {
        p[n - 1] = [c.x, c.y];
        return;
      }
    }
    p.push([c.x, c.y]);
  }

  private endRound(winner: DuelRole | null, crashed: PerRole<boolean>): void {
    this.phase = 'result';
    this.crashed = crashed;
    this.lastWinner = winner;
    if (winner) this.score[winner]++;
    this.round++;
    if (winner && this.score[winner] >= TRON_ROUNDS_TO_WIN) return this.end(winner, scoreText(this.score));
    if (this.round >= TRON_MAX_ROUNDS) return this.end(leader(this.score), `${scoreText(this.score)} après ${TRON_MAX_ROUNDS} manches`);
    this.phaseEnd = this.ctx.now() + TRON_RESULT_MS;
    this.ctx.update();
  }

  private end(winner: DuelRole | null, detail: string): void {
    this.done = true;
    this.ctx.finish(winner, detail);
  }

  action(role: DuelRole, a: DuelAction): void {
    if (a.kind !== 'dir' || this.phase === 'result') return;
    const q = this.queue[role];
    if (q[q.length - 1] === a.dir) return;
    if (q.length >= TRON_QUEUE) q[q.length - 1] = a.dir;
    else q.push(a.dir);
  }

  data(): TronData {
    const d: TronData = {
      round: this.round,
      score: { ...this.score },
      phase: this.phase,
      tick: this.tick,
      paths: { creator: this.paths.creator.map((v) => [v[0], v[1]]), opponent: this.paths.opponent.map((v) => [v[0], v[1]]) },
      dirs: { creator: this.cycles.creator.dir, opponent: this.cycles.opponent.dir },
    };
    if (this.crashed) d.crashed = { ...this.crashed };
    if (this.lastWinner !== undefined) d.lastWinner = this.lastWinner;
    return d;
  }

  deadline(): number | null {
    return this.phase === 'countdown' ? this.phaseEnd : null;
  }
}
