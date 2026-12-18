import { BOXES_COUNT, BOXES_MOVE_MS, boxesPlay, emptyBoxes, type BoxesData, type DuelAction, type DuelRole, type Score } from '@solarena/sdk';
import type { TimerHandle } from '../../../clock';
import { leader, other, roleNum, scoreText, type DuelGameModule, type GameCtx } from '../types';
import { CoinToss } from './coin';

export class BoxesGame implements DuelGameModule {
  private lines: number[];
  private boxes: number[];
  private readonly coin: CoinToss;
  private turn: DuelRole;
  private score: Score = { creator: 0, opponent: 0 };
  private lastLine: number | undefined;
  private moveDeadline = 0;
  private timer: TimerHandle | null = null;

  constructor(private readonly ctx: GameCtx) {
    const e = emptyBoxes();
    this.lines = e.lines;
    this.boxes = e.boxes;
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
    this.moveDeadline = this.ctx.now() + BOXES_MOVE_MS;
    this.timer = this.ctx.schedule(BOXES_MOVE_MS, () => this.ctx.finish(other(this.turn), 'Temps écoulé'));
  }

  action(role: DuelRole, a: DuelAction): void {
    if (a.kind !== 'line' || !this.coin.playing) return;
    if (role !== this.turn) return this.ctx.notify(role, "Ce n'est pas ton tour.");
    const res = boxesPlay(this.lines, this.boxes, a.line, roleNum(role));
    if (!res) return this.ctx.notify(role, 'Trait déjà tracé.');
    this.lines = res.lines;
    this.boxes = res.boxes;
    this.lastLine = a.line;
    this.score[role] += res.closed.length;
    if (this.score.creator + this.score.opponent >= BOXES_COUNT) {
      this.timer?.cancel();
      return this.ctx.finish(leader(this.score), `${scoreText(this.score)} cases`);
    }
    if (res.closed.length === 0) this.turn = other(role);
    this.armTimer();
    this.ctx.update();
  }

  data(): BoxesData {
    const d: BoxesData = { lines: this.lines.slice(), boxes: this.boxes.slice(), turn: this.turn, score: { ...this.score }, ...this.coin.view() };
    if (this.lastLine !== undefined) d.lastLine = this.lastLine;
    return d;
  }

  deadline(): number | null {
    return this.coin.playing ? this.moveDeadline : null;
  }
}
