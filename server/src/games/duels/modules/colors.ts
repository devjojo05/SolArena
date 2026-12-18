import {
  COLORS_LOCK_MS,
  COLORS_QUESTION_COUNT,
  COLORS_QUESTION_MS,
  colorsAnswer,
  colorsQuestions,
  type ColorsData,
  type ColorsQuestion,
  type DuelAction,
  type DuelRole,
  type Score,
} from '@solarena/sdk';
import type { TimerHandle } from '../../../clock';
import { leader, scoreText, type DuelGameModule, type GameCtx } from '../types';

export const COLORS_PAUSE_MS = 900;

export class ColorsGame implements DuelGameModule {
  private readonly questions: ColorsQuestion[];
  private index = 0;
  private asking = false;
  private score: Score = { creator: 0, opponent: 0 };
  private lockedUntil = { creator: 0, opponent: 0 };
  private last: ColorsData['last'];
  private qDeadline = 0;
  private timer: TimerHandle | null = null;

  constructor(private readonly ctx: GameCtx) {
    this.questions = colorsQuestions(ctx.r);
  }

  start(): void {
    this.timer = this.ctx.schedule(COLORS_PAUSE_MS * 2, () => this.ask());
    this.ctx.update();
  }

  private ask(): void {
    this.asking = true;
    this.lockedUntil = { creator: 0, opponent: 0 };
    this.qDeadline = this.ctx.now() + COLORS_QUESTION_MS;
    this.timer = this.ctx.schedule(COLORS_QUESTION_MS, () => this.close(null));
    this.ctx.update();
  }

  action(role: DuelRole, a: DuelAction): void {
    if (a.kind !== 'color' || !this.asking || a.q !== this.index) return;
    const now = this.ctx.now();
    if (now < this.lockedUntil[role]) return;
    if (a.choice === colorsAnswer(this.questions[this.index]!)) return this.close(role);
    this.lockedUntil[role] = now + COLORS_LOCK_MS;
    this.ctx.update();
  }

  private close(winner: DuelRole | null): void {
    this.timer?.cancel();
    this.asking = false;
    const q = this.questions[this.index]!;
    this.last = { answer: colorsAnswer(q), rule: q.rule, winner };
    if (winner) this.score[winner]++;
    this.index++;
    if (this.index >= COLORS_QUESTION_COUNT) return this.ctx.finish(leader(this.score), scoreText(this.score));
    this.timer = this.ctx.schedule(COLORS_PAUSE_MS, () => this.ask());
    this.ctx.update();
  }

  data(): ColorsData {
    const d: ColorsData = { index: this.index, score: { ...this.score }, lockedUntil: { ...this.lockedUntil } };
    if (this.asking) {
      const q = this.questions[this.index]!;
      d.question = { word: q.word, ink: q.ink, order: q.order.slice(), rule: q.rule };
    }
    if (this.last) d.last = { ...this.last };
    return d;
  }

  deadline(): number | null {
    return this.asking ? this.qDeadline : null;
  }
}
