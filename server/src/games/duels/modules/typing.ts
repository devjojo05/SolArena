import {
  TYPING_MAX_MS,
  TYPING_MIN_MS_PER_CHAR,
  typingNormalize,
  typingProgress,
  typingSentence,
  typingTooFast,
  type DuelAction,
  type DuelRole,
  type Score,
  type TypingData,
} from '@solarena/sdk';
import { leader, type DuelGameModule, type GameCtx } from '../types';

export const TYPING_COUNTDOWN_MS = 3000;
const BURST_CHARS = 8;

export class TypingGame implements DuelGameModule {
  private readonly sentence: string;
  private startedAt = 0;
  private progress: Score = { creator: 0, opponent: 0 };
  private last = { creator: { at: 0, chars: 0 }, opponent: { at: 0, chars: 0 } };

  constructor(private readonly ctx: GameCtx) {
    this.sentence = typingSentence(ctx.r);
  }

  start(): void {
    this.startedAt = this.ctx.now() + TYPING_COUNTDOWN_MS;
    this.last = { creator: { at: this.startedAt, chars: 0 }, opponent: { at: this.startedAt, chars: 0 } };
    this.ctx.schedule(TYPING_COUNTDOWN_MS + TYPING_MAX_MS, () => this.timeUp());
    this.ctx.update();
  }

  action(role: DuelRole, a: DuelAction): void {
    if (a.kind !== 'type') return;
    const now = this.ctx.now();
    if (now < this.startedAt) return this.ctx.notify(role, 'Attends le départ !');
    const p = typingProgress(this.sentence, a.text);
    const prev = this.last[role];
    const gained = p - prev.chars;
    if (gained > 0) {
      const tooFast = typingTooFast(p, now - this.startedAt) || (gained > BURST_CHARS && now - prev.at < gained * TYPING_MIN_MS_PER_CHAR);
      if (tooFast) return this.ctx.notify(role, 'Frappe impossible à cette vitesse : saisie refusée.');
    }
    this.last[role] = { at: now, chars: p };
    this.progress[role] = p;
    if (typingNormalize(a.text) === this.sentence) return this.ctx.finish(role, 'Phrase tapée en premier');
    this.ctx.update();
  }

  private timeUp(): void {
    const w = leader(this.progress);
    const n = this.sentence.length;
    this.ctx.finish(w, `Temps écoulé (${this.progress.creator}/${n} contre ${this.progress.opponent}/${n})`);
  }

  data(): TypingData {
    return { sentence: this.sentence, progress: { ...this.progress }, startedAt: this.startedAt };
  }

  deadline(): number | null {
    return this.startedAt + TYPING_MAX_MS;
  }
}
