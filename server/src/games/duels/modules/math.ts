import {
  MATH_LOCK_MS,
  MATH_QUESTION_COUNT,
  MATH_QUESTION_MS,
  mathQuestions,
  type DuelAction,
  type DuelRole,
  type MathData,
  type MathQuestion,
  type Score,
} from '@solarena/sdk';
import type { TimerHandle } from '../../../clock';
import { leader, scoreText, type DuelGameModule, type GameCtx } from '../types';

export const MATH_PAUSE_MS = 800;

export class MathGame implements DuelGameModule {
  private readonly questions: MathQuestion[];
  private index = 0;
  private asking = false;
  private score: Score = { creator: 0, opponent: 0 };
  private lockedUntil = { creator: 0, opponent: 0 };
  private last: MathData['last'];
  private qDeadline = 0;
  private timer: TimerHandle | null = null;

  constructor(private readonly ctx: GameCtx) {
    this.questions = mathQuestions(ctx.r);
  }

  start(): void {
    this.timer = this.ctx.schedule(MATH_PAUSE_MS, () => this.ask());
    this.ctx.update();
  }

  private ask(): void {
    this.asking = true;
    this.lockedUntil = { creator: 0, opponent: 0 };
    this.qDeadline = this.ctx.now() + MATH_QUESTION_MS;
    this.timer = this.ctx.schedule(MATH_QUESTION_MS, () => this.close(null));
    this.ctx.update();
  }

  action(role: DuelRole, a: DuelAction): void {
    if (a.kind !== 'math' || !this.asking) return;
    const now = this.ctx.now();
    if (now < this.lockedUntil[role]) return this.ctx.notify(role, 'Bloqué après une erreur, patiente un instant.');
    if (a.answer === this.questions[this.index]!.answer) return this.close(role);
    this.lockedUntil[role] = now + MATH_LOCK_MS;
    this.ctx.update();
  }

  private close(winner: DuelRole | null): void {
    this.timer?.cancel();
    this.asking = false;
    const q = this.questions[this.index]!;
    this.last = { question: q.text, answer: q.answer, winner };
    if (winner) this.score[winner]++;
    this.index++;
    if (this.index >= MATH_QUESTION_COUNT) return this.ctx.finish(leader(this.score), scoreText(this.score));
    this.timer = this.ctx.schedule(MATH_PAUSE_MS, () => this.ask());
    this.ctx.update();
  }

  data(): MathData {
    const d: MathData = {
      index: this.index,
      question: this.asking ? this.questions[this.index]!.text : '',
      score: { ...this.score },
      lockedUntil: { ...this.lockedUntil },
    };
    if (this.last) d.last = { ...this.last };
    return d;
  }

  deadline(): number | null {
    return this.asking ? this.qDeadline : null;
  }
}
