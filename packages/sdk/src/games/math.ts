import { fairStream, readU16le } from '../crypto';

export const MATH_QUESTION_COUNT = 10;
export const MATH_QUESTION_MS = 15_000;
export const MATH_LOCK_MS = 2000;
export const MATH_LEVEL_FROM = [0, 3, 7] as const;

export interface MathQuestion {
  text: string;
  answer: number;
}

export function mathLevel(i: number): 0 | 1 | 2 {
  return i >= MATH_LEVEL_FROM[2] ? 2 : i >= MATH_LEVEL_FROM[1] ? 1 : 0;
}

const between = (v: number, lo: number, hi: number) => lo + (v % (hi - lo + 1));

export function mathQuestion(r: Uint8Array, i: number): MathQuestion {
  const s = fairStream(r, i);
  const n = (k: number) => readU16le(s, 1 + 2 * k);
  const level = mathLevel(i);
  if (level === 0) {
    switch (s[0]! % 3) {
      case 0: {
        const a = between(n(0), 25, 99);
        const b = between(n(1), 25, 99);
        return { text: `${a} + ${b}`, answer: a + b };
      }
      case 1: {
        const a = between(n(0), 101, 199);
        const b = between(n(1), 12, 99);
        return { text: `${a} − ${b}`, answer: a - b };
      }
      default: {
        const a = between(n(0), 3, 9);
        const b = between(n(1), 12, 19);
        return { text: `${a} × ${b}`, answer: a * b };
      }
    }
  }
  if (level === 1) {
    switch (s[0]! % 4) {
      case 0: {
        const a = between(n(0), 13, 29);
        const b = between(n(1), 3, 9);
        return { text: `${a} × ${b}`, answer: a * b };
      }
      case 1: {
        const b = between(n(0), 3, 12);
        const q = between(n(1), 7, 19);
        return { text: `${b * q} ÷ ${b}`, answer: q };
      }
      case 2: {
        const a = between(n(0), 21, 99);
        const b = between(n(1), 21, 99);
        const c = between(n(2), 11, Math.min(99, a + b - 1));
        return { text: `${a} + ${b} − ${c}`, answer: a + b - c };
      }
      default: {
        const a = between(n(0), 3, 9);
        const b = between(n(1), 6, 12);
        const c = between(n(2), 11, 99);
        return { text: `${a} × ${b} + ${c}`, answer: a * b + c };
      }
    }
  }
  switch (s[0]! % 4) {
    case 0: {
      const a = between(n(0), 12, 29);
      const b = between(n(1), 12, 29);
      return { text: `${a} × ${b}`, answer: a * b };
    }
    case 1: {
      const a = between(n(0), 11, 39);
      const b = between(n(1), 11, 39);
      const c = between(n(2), 3, 9);
      return { text: `(${a} + ${b}) × ${c}`, answer: (a + b) * c };
    }
    case 2: {
      const b = between(n(0), 6, 12);
      const c = between(n(1), 6, 12);
      const a = b * c + between(n(2), 3, 60);
      return { text: `${a} − ${b} × ${c}`, answer: a - b * c };
    }
    default: {
      const a = between(n(0), 6, 12);
      const b = between(n(1), 6, 12);
      const c = between(n(2), 2, 9);
      const d = between(n(3), 2, Math.min(9, Math.floor((a * b - 1) / c)));
      return { text: `${a} × ${b} − ${c} × ${d}`, answer: a * b - c * d };
    }
  }
}

export function mathQuestions(r: Uint8Array): MathQuestion[] {
  return Array.from({ length: MATH_QUESTION_COUNT }, (_, i) => mathQuestion(r, i));
}

export function mathEval(text: string): number | null {
  const tokens: string[] = text.match(/\d+|[-+−×x*÷/()]/g) ?? [];
  if (!tokens.length || tokens.join('') !== text.replace(/\s+/g, '')) return null;
  let pos = 0;
  const isMul = (t: string | undefined) => t === '×' || t === 'x' || t === '*' || t === '÷' || t === '/';
  const isAdd = (t: string | undefined) => t === '+' || t === '-' || t === '−';
  const factor = (): number | null => {
    const t = tokens[pos++];
    if (t === '(') {
      const v = sum();
      return tokens[pos++] === ')' ? v : null;
    }
    return t !== undefined && /^\d+$/.test(t) ? Number(t) : null;
  };
  const product = (): number | null => {
    let v = factor();
    while (v !== null && isMul(tokens[pos])) {
      const op = tokens[pos++];
      const w = factor();
      if (w === null) return null;
      if (op === '÷' || op === '/') {
        if (w === 0 || v % w !== 0) return null;
        v /= w;
      } else v *= w;
    }
    return v;
  };
  const sum = (): number | null => {
    let v = product();
    while (v !== null && isAdd(tokens[pos])) {
      const op = tokens[pos++];
      const w = product();
      if (w === null) return null;
      v = op === '+' ? v + w : v - w;
    }
    return v;
  };
  const v = sum();
  return v !== null && pos === tokens.length ? v : null;
}
