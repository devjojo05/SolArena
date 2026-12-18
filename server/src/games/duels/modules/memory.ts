import {
  MEMORY_CARDS,
  MEMORY_FLIP_MS,
  MEMORY_MAX_TIMEOUTS,
  MEMORY_PAIRS,
  MEMORY_REVEAL_MS,
  memoryLayout,
  type DuelAction,
  type DuelRole,
  type MemoryData,
  type Score,
} from '@solarena/sdk';
import type { TimerHandle } from '../../../clock';
import { leader, other, roleNum, scoreText, type DuelGameModule, type GameCtx } from '../types';
import { CoinToss } from './coin';

export class MemoryGame implements DuelGameModule {
  private readonly layout: number[];
  private readonly coin: CoinToss;
  private matchedBy: (0 | 1 | 2)[] = new Array<0 | 1 | 2>(MEMORY_CARDS).fill(0);
  private flipped: number[] = [];
  private turn: DuelRole;
  private score: Score = { creator: 0, opponent: 0 };
  private timeouts: Score = { creator: 0, opponent: 0 };
  private revealing = false;
  private flipDeadline = 0;
  private timer: TimerHandle | null = null;

  constructor(private readonly ctx: GameCtx) {
    this.layout = memoryLayout(ctx.r);
    this.coin = new CoinToss(ctx);
    this.turn = this.coin.first;
  }

  start(): void {
    this.coin.start(() => {
      this.armTimer();
      this.ctx.update();
    });
  }

  private armTimer(): void {
    this.timer?.cancel();
    this.flipDeadline = this.ctx.now() + MEMORY_FLIP_MS;
    this.timer = this.ctx.schedule(MEMORY_FLIP_MS, () => this.timeout());
  }

  private timeout(): void {
    const role = this.turn;
    this.timeouts[role]++;
    if (this.timeouts[role] >= MEMORY_MAX_TIMEOUTS) return this.ctx.finish(other(role), `${MEMORY_MAX_TIMEOUTS} temps dépassés d'affilée`);
    this.flipped = [];
    this.turn = other(role);
    this.armTimer();
    this.ctx.update();
  }

  action(role: DuelRole, a: DuelAction): void {
    if (a.kind !== 'flip' || !this.coin.playing) return;
    if (role !== this.turn || this.revealing) return this.ctx.notify(role, "Ce n'est pas ton tour.");
    if (this.matchedBy[a.card] !== 0 || this.flipped.includes(a.card)) return this.ctx.notify(role, 'Carte déjà retournée.');
    this.timeouts[role] = 0;
    this.flipped.push(a.card);
    if (this.flipped.length < 2) {
      this.armTimer();
      return this.ctx.update();
    }
    const [x, y] = this.flipped as [number, number];
    if (this.layout[x] === this.layout[y]) {
      this.matchedBy[x] = this.matchedBy[y] = roleNum(role);
      this.score[role]++;
      this.flipped = [];
      if (this.score.creator + this.score.opponent >= MEMORY_PAIRS) {
        this.timer?.cancel();
        return this.ctx.finish(leader(this.score), `${scoreText(this.score)} paires`);
      }
      this.armTimer();
      return this.ctx.update();
    }
    this.timer?.cancel();
    this.revealing = true;
    this.timer = this.ctx.schedule(MEMORY_REVEAL_MS, () => {
      this.revealing = false;
      this.flipped = [];
      this.turn = other(role);
      this.armTimer();
      this.ctx.update();
    });
    this.ctx.update();
  }

  data(): MemoryData {
    return {
      cards: this.layout.map((v, i) => (this.matchedBy[i] !== 0 || this.flipped.includes(i) ? v : null)),
      matchedBy: this.matchedBy.slice(),
      turn: this.turn,
      score: { ...this.score },
      flipped: this.flipped.slice(),
      timeouts: { ...this.timeouts },
      ...this.coin.view(),
    };
  }

  deadline(): number | null {
    return this.revealing || !this.coin.playing ? null : this.flipDeadline;
  }
}
