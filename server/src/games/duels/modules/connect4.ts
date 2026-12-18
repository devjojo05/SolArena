import { C4_MOVE_MS, connect4Drop, connect4Winner, emptyConnect4, type Connect4Data, type DuelAction, type DuelRole } from '@solarena/sdk';
import type { TimerHandle } from '../../../clock';
import { other, roleNum, type DuelGameModule, type GameCtx } from '../types';
import { CoinToss } from './coin';

export class Connect4Game implements DuelGameModule {
  private board = emptyConnect4();
  private readonly coin: CoinToss;
  private turn: DuelRole;
  private lastMove: { col: number; row: number } | undefined;
  private moveDeadline = 0;
  private timer: TimerHandle | null = null;

  constructor(private readonly ctx: GameCtx) {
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
    this.moveDeadline = this.ctx.now() + C4_MOVE_MS;
    this.timer = this.ctx.schedule(C4_MOVE_MS, () => this.ctx.finish(other(this.turn), 'Temps écoulé'));
  }

  action(role: DuelRole, a: DuelAction): void {
    if (a.kind !== 'c4' || !this.coin.playing) return;
    if (role !== this.turn) return this.ctx.notify(role, "Ce n'est pas ton tour.");
    const res = connect4Drop(this.board, a.col, roleNum(role));
    if (!res) return this.ctx.notify(role, 'Colonne pleine.');
    this.board = res.board;
    this.lastMove = { col: a.col, row: res.row };
    const w = connect4Winner(this.board);
    if (w === 1 || w === 2) {
      this.timer?.cancel();
      return this.ctx.finish(w === 1 ? 'creator' : 'opponent', 'Quatre alignés');
    }
    if (w === 3) {
      this.timer?.cancel();
      return this.ctx.finish(null, 'Grille pleine');
    }
    this.turn = other(role);
    this.armTimer();
    this.ctx.update();
  }

  data(): Connect4Data {
    const d: Connect4Data = { board: this.board.slice(), turn: this.turn, ...this.coin.view() };
    if (this.lastMove) d.lastMove = { ...this.lastMove };
    return d;
  }

  deadline(): number | null {
    return this.coin.playing ? this.moveDeadline : null;
  }
}
