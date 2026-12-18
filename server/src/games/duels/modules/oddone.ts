import { ODD_LOCK_MS, ODD_ROUNDS, ODD_ROUND_MS, oddGrid, type DuelAction, type DuelRole, type OddData, type OddGrid, type PerRole, type Score } from '@solarena/sdk';
import type { TimerHandle } from '../../../clock';
import { leader, scoreText, type DuelGameModule, type GameCtx } from '../types';

export const ODD_PAUSE_MS = 1100;

export class OddOneGame implements DuelGameModule {
  private round = 0;
  private grid: OddGrid | null = null;
  private score: Score = { creator: 0, opponent: 0 };
  private lockedUntil: PerRole<number> = { creator: 0, opponent: 0 };
  private misses: PerRole<number[]> = { creator: [], opponent: [] };
  private last: OddData['last'];
  private roundDeadline = 0;
  private timer: TimerHandle | null = null;

  constructor(private readonly ctx: GameCtx) {}

  start(): void {
    this.timer = this.ctx.schedule(ODD_PAUSE_MS * 2, () => this.show());
    this.ctx.update();
  }

  private show(): void {
    this.grid = oddGrid(this.ctx.r, this.round);
    this.lockedUntil = { creator: 0, opponent: 0 };
    this.misses = { creator: [], opponent: [] };
    this.roundDeadline = this.ctx.now() + ODD_ROUND_MS;
    this.timer = this.ctx.schedule(ODD_ROUND_MS, () => this.close(null));
    this.ctx.update();
  }

  action(role: DuelRole, a: DuelAction): void {
    const g = this.grid;
    if (a.kind !== 'odd' || !g || a.round !== this.round || a.cell >= g.size * g.size) return;
    const now = this.ctx.now();
    if (now < this.lockedUntil[role] || this.misses[role].includes(a.cell)) return;
    if (a.cell === g.cell) return this.close(role);
    this.lockedUntil[role] = now + ODD_LOCK_MS;
    this.misses[role].push(a.cell);
    this.ctx.update();
  }

  private close(winner: DuelRole | null): void {
    this.timer?.cancel();
    const g = this.grid!;
    this.last = { cell: g.cell, size: g.size, winner };
    this.grid = null;
    if (winner) this.score[winner]++;
    this.round++;
    if (this.round >= ODD_ROUNDS) return this.ctx.finish(leader(this.score), scoreText(this.score));
    this.timer = this.ctx.schedule(ODD_PAUSE_MS, () => this.show());
    this.ctx.update();
  }

  data(): OddData {
    const d: OddData = { round: this.round, score: { ...this.score }, lockedUntil: { ...this.lockedUntil } };
    if (this.grid) {
      d.grid = { ...this.grid };
      d.misses = { creator: this.misses.creator.slice(), opponent: this.misses.opponent.slice() };
    }
    if (this.last) d.last = { ...this.last };
    return d;
  }

  deadline(): number | null {
    return this.grid ? this.roundDeadline : null;
  }
}
