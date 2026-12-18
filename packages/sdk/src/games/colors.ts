import { fairStream } from '../crypto';

export const COLORS_QUESTION_COUNT = 15;
export const COLORS_QUESTION_MS = 6000;
export const COLORS_LOCK_MS = 1500;
export const COLORS_SWITCH_FROM = 5;
export const COLOR_NAMES = ['Rouge', 'Bleu', 'Jaune', 'Vert'] as const;
export const COLORS_COUNT = COLOR_NAMES.length;

export type ColorsRule = 'ink' | 'word';

export interface ColorsQuestion {
  word: number;
  ink: number;
  order: number[];
  rule: ColorsRule;
}

export function colorsQuestion(r: Uint8Array, i: number): ColorsQuestion {
  const s = fairStream(r, i);
  const ink = s[0]! % COLORS_COUNT;
  const congruent = s[1]! % 8 === 0;
  const word = congruent ? ink : (ink + 1 + (s[2]! % (COLORS_COUNT - 1))) % COLORS_COUNT;
  const order = Array.from({ length: COLORS_COUNT }, (_, k) => k);
  for (let k = COLORS_COUNT - 1; k > 0; k--) {
    const j = s[3 + k]! % (k + 1);
    const t = order[k]!;
    order[k] = order[j]!;
    order[j] = t;
  }
  const rule: ColorsRule = i >= COLORS_SWITCH_FROM && s[8]! % 5 < 2 ? 'word' : 'ink';
  return { word, ink, order, rule };
}

export function colorsQuestions(r: Uint8Array): ColorsQuestion[] {
  return Array.from({ length: COLORS_QUESTION_COUNT }, (_, i) => colorsQuestion(r, i));
}

export function colorsAnswer(q: { word: number; ink: number; rule: ColorsRule }): number {
  return q.rule === 'word' ? q.word : q.ink;
}
