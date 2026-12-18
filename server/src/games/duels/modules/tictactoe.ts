import { TTT_MOVE_MS, tttWinner, type DuelAction, type DuelRole, type TicTacToeData } from '@solarena/sdk';
import type { TimerHandle } from '../../../clock';
import { other, roleNum, type DuelGameModule, type GameCtx } from '../types';
import { CoinToss } from './coin';

export class TicTacToeGame implements DuelGameModule {
  private board = new Array<number>(9).fill(0);
  private readonly coin: CoinToss;
  private turn: DuelRole;
  private lastMove: number | undefined;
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
    this.moveDeadline = this.ctx.now() + TTT_MOVE_MS;
    this.timer = this.ctx.schedule(TTT_MOVE_MS, () => this.ctx.finish(other(this.turn), 'Temps écoulé'));
  }

  action(role: DuelRole, a: DuelAction): void {
    if (a.kind !== 'ttt' || !this.coin.playing) return;
    if (role !== this.turn) return this.ctx.notify(role, "Ce n'est pas ton tour.");
    if (this.board[a.cell] !== 0) return this.ctx.notify(role, 'Case déjà prise.');
    this.board[a.cell] = roleNum(role);
    this.lastMove = a.cell;
    const w = tttWinner(this.board);
    if (w === 1 || w === 2) {
      this.timer?.cancel();
      return this.ctx.finish(w === 1 ? 'creator' : 'opponent', 'Trois alignés');
    }
    if (w === 3) {
      this.timer?.cancel();
      return this.ctx.finish(null, 'Grille pleine');
    }
    this.turn = other(role);
    this.armTimer();
    this.ctx.update();
  }

  data(): TicTacToeData {
    const d: TicTacToeData = { board: this.board.slice(), turn: this.turn, ...this.coin.view() };
    if (this.lastMove !== undefined) d.lastMove = this.lastMove;
    return d;
  }

  deadline(): number | null {
    return this.coin.playing ? this.moveDeadline : null;
  }
}
