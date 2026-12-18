import { describe, expect, it } from 'vitest';
import {
  BOXES_COUNT,
  BOXES_LINES,
  C4_CELLS,
  COLORS_COUNT,
  COLORS_QUESTION_COUNT,
  COLORS_SWITCH_FROM,
  AIM_MAX_RADIUS,
  AIM_MIN_RADIUS,
  AIM_SHRINK_SHOTS,
  MATH_LEVEL_FROM,
  MEMORY_PAIRS,
  MEMORY_TWIN_FROM,
  ODD_INKS,
  ODD_MAX_SIZE,
  ODD_MIX_FROM,
  ODD_SMALL_FROM,
  PADDLE_BALL_SPEEDUP,
  REACTION_DECOY_FROM,
  REACTION_DECOY_MARGIN_MS,
  REACTION_DECOY_MS,
  TRON_MAX_HZ,
  TRON_SPEEDUP_TICKS,
  TRON_TICK_HZ,
  aimBaseRadius,
  colorsAnswer,
  mathEval,
  mathLevel,
  reactionDecoyMs,
  tronHz,
  tronStepMs,
  typingNormalize,
  ODD_ROUNDS,
  TRON_H,
  TRON_W,
  FairRng,
  MATH_QUESTION_COUNT,
  MEMORY_CARDS,
  PADDLE_BALL_MAX_SPEED,
  PADDLE_BALL_START_SPEED,
  PADDLE_FIELD_WIDTH,
  PADDLE_HEIGHT,
  PADDLE_LEFT_FACE,
  PADDLE_MAX_SPEED,
  PADDLE_RIGHT_FACE,
  TYPING_SENTENCES,
  aimHit,
  aimTarget,
  aimTargets,
  boxEdges,
  boxesPlay,
  colorsQuestion,
  colorsQuestions,
  emptyBoxes,
  firstPlayer,
  lineBoxes,
  oddGrid,
  ODD_FLIP_FROM,
  ODD_FLIPPABLE,
  reactionTime,
  tronCanTurn,
  tronGrid,
  tronStart,
  tronStep,
  c4Index,
  clampPaddleY,
  connect4Drop,
  connect4LandingRow,
  connect4Winner,
  connect4WinningCells,
  drop,
  emptyConnect4,
  fairStream,
  mathQuestions,
  memoryLayout,
  paddleServeBall,
  paddleServeDir,
  paddleStep,
  reactionDelayMs,
  readU16le,
  readU32le,
  rpsOutcome,
  sha256,
  tttWinner,
  tttWinningLine,
  typingProgress,
  typingSentence,
  typingSentenceIndex,
  typingTooFast,
  utf8ToBytes,
  type PaddleWorld,
} from './index';

const seeds = Array.from({ length: 200 }, (_, i) => sha256(utf8ToBytes(`seed-${i}`)));
const R = seeds[0]!;

describe('byte helpers', () => {
  it('little-endian readers', () => {
    const b = Uint8Array.of(0x01, 0x02, 0x03, 0xff);
    expect(readU16le(b, 0)).toBe(0x0201);
    expect(readU32le(b, 0)).toBe(0xff030201);
    expect(() => readU16le(b, 3)).toThrow();
    expect(() => readU32le(b, 1)).toThrow();
  });

  it('FairRng reads consecutive stream blocks', () => {
    const rng = new FairRng(R);
    const b0 = fairStream(R, 0);
    const b1 = fairStream(R, 1);
    const got = Array.from({ length: 9 }, () => rng.u32());
    expect(got.slice(0, 8)).toEqual(Array.from({ length: 8 }, (_, i) => readU32le(b0, i * 4)));
    expect(got[8]).toBe(readU32le(b1, 0));
    expect(() => new FairRng(R).int(0)).toThrow();
  });
});

describe('reaction', () => {
  it('delay from stream(R, round), in [2000, 6000)', () => {
    for (let round = 0; round < 9; round++) {
      const s = fairStream(R, round);
      expect(reactionDelayMs(R, round)).toBe(2000 + (readU16le(s) % 4000));
    }
    for (const r of seeds) {
      const d = reactionDelayMs(r, 0);
      expect(Number.isInteger(d)).toBe(true);
      expect(d).toBeGreaterThanOrEqual(2000);
      expect(d).toBeLessThan(6000);
    }
    expect(new Set(Array.from({ length: 9 }, (_, i) => reactionDelayMs(R, i))).size).toBeGreaterThan(1);
  });

  it('traps: never in the first round, about 2 rounds out of 3 after, always well before GO', () => {
    let traps = 0;
    let rounds = 0;
    for (const r of seeds) {
      expect(reactionDecoyMs(r, 0)).toBeNull();
      for (let round = REACTION_DECOY_FROM; round < 9; round++) {
        rounds++;
        const at = reactionDecoyMs(r, round);
        if (at === null) continue;
        traps++;
        expect(Number.isInteger(at)).toBe(true);
        expect(at).toBeGreaterThanOrEqual(REACTION_DECOY_MARGIN_MS);
        expect(at + REACTION_DECOY_MS + REACTION_DECOY_MARGIN_MS).toBeLessThanOrEqual(reactionDelayMs(r, round));
      }
    }
    expect(traps / rounds).toBeGreaterThan(0.55);
    expect(traps / rounds).toBeLessThan(0.78);
    expect(reactionDecoyMs(R, 3)).toBe(reactionDecoyMs(Uint8Array.from(R), 3));
  });
});

describe('rps', () => {
  it('full table (0 rock, 1 paper, 2 scissors)', () => {
    const table = [
      [0, 2, 1],
      [1, 0, 2],
      [2, 1, 0],
    ];
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) expect(rpsOutcome(a, b)).toBe(table[a]![b]);
    expect(() => rpsOutcome(3, 0)).toThrow();
    expect(() => rpsOutcome(0, -1)).toThrow();
    expect(() => rpsOutcome(0.5, 1)).toThrow();
  });
});

describe('tic-tac-toe', () => {
  it('winner table', () => {
    expect(tttWinner([0, 0, 0, 0, 0, 0, 0, 0, 0])).toBe(0);
    expect(tttWinner([1, 1, 1, 2, 2, 0, 0, 0, 0])).toBe(1);
    expect(tttWinner([1, 1, 0, 2, 2, 2, 1, 0, 0])).toBe(2);
    expect(tttWinner([2, 1, 0, 2, 1, 0, 2, 0, 1])).toBe(2);
    expect(tttWinner([1, 2, 0, 2, 1, 0, 0, 0, 1])).toBe(1);
    expect(tttWinner([2, 2, 1, 0, 1, 0, 1, 0, 0])).toBe(1);
    expect(tttWinner([1, 2, 1, 1, 2, 2, 2, 1, 1])).toBe(3);
    expect(tttWinner([1, 2, 1, 1, 2, 2, 2, 1, 0])).toBe(0);
    expect(tttWinner([1, 1, 1, 2, 2, 1, 2, 1, 2])).toBe(1);
    expect(tttWinner(Uint8Array.of(0, 2, 0, 0, 2, 0, 1, 2, 1))).toBe(2);
    expect(tttWinningLine([0, 0, 2, 0, 2, 0, 2, 1, 1])).toEqual([2, 4, 6]);
    expect(tttWinningLine([0, 0, 0, 0, 0, 0, 0, 0, 0])).toBeNull();
    expect(() => tttWinner([0, 0, 0])).toThrow();
  });
});

function c4(moves: number[]): number[] {
  let board = emptyConnect4();
  moves.forEach((col, i) => {
    const r = connect4Drop(board, col, i % 2 === 0 ? 1 : 2);
    if (!r) throw new Error(`illegal move ${col}`);
    board = r.board;
  });
  return board;
}

describe('connect 4', () => {
  it('gravity and full columns', () => {
    const b = emptyConnect4();
    expect(b).toHaveLength(C4_CELLS);
    expect(connect4LandingRow(b, 3)).toBe(5);
    const r = drop(b, 3, 1)!;
    expect(r.row).toBe(5);
    expect(r.board[c4Index(5, 3)]).toBe(1);
    expect(b[c4Index(5, 3)]).toBe(0);
    const full = c4([0, 0, 0, 0, 0, 0]);
    expect(connect4LandingRow(full, 0)).toBe(-1);
    expect(connect4Drop(full, 0, 1)).toBeNull();
    expect(connect4Drop(b, 7, 1)).toBeNull();
    expect(connect4Drop(b, -1, 1)).toBeNull();
    expect(connect4Drop(b, 1.5, 1)).toBeNull();
    expect(() => connect4Winner([0])).toThrow();
  });

  it('horizontal, vertical and both diagonals', () => {
    expect(connect4Winner(c4([0, 0, 1, 1, 2, 2]))).toBe(0);
    expect(connect4Winner(c4([0, 0, 1, 1, 2, 2, 3]))).toBe(1);
    expect(connect4WinningCells(c4([0, 0, 1, 1, 2, 2, 3]))).toEqual([c4Index(5, 0), c4Index(5, 1), c4Index(5, 2), c4Index(5, 3)]);
    expect(connect4Winner(c4([6, 0, 5, 0, 4, 0, 6, 0]))).toBe(2);
    expect(connect4Winner(c4([0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]))).toBe(1);
    expect(connect4Winner(c4([6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3]))).toBe(1);
    const b = emptyConnect4();
    for (const [row, col] of [
      [0, 3],
      [1, 4],
      [2, 5],
      [3, 6],
    ] as const)
      b[c4Index(row, col)] = 2;
    expect(connect4Winner(b)).toBe(2);
    const anti = emptyConnect4();
    for (const [row, col] of [
      [2, 3],
      [3, 2],
      [4, 1],
      [5, 0],
    ] as const)
      anti[c4Index(row, col)] = 1;
    expect(connect4Winner(anti)).toBe(1);
    const three = emptyConnect4();
    three[c4Index(5, 4)] = 1;
    three[c4Index(5, 5)] = 1;
    three[c4Index(5, 6)] = 1;
    three[c4Index(4, 0)] = 1;
    expect(connect4Winner(three)).toBe(0);
  });

  it('full board without line is a draw', () => {
    const b = new Array<number>(C4_CELLS);
    for (let row = 0; row < 6; row++) for (let col = 0; col < 7; col++) b[c4Index(row, col)] = ((Math.floor(col / 2) + row) % 2) + 1;
    expect(connect4WinningCells(b)).toBeNull();
    expect(connect4Winner(b)).toBe(3);
  });
});

describe('paddle', () => {
  it('serve direction from stream(R, point)', () => {
    for (let point = 0; point < 9; point++) {
      const s = fairStream(R, point);
      const d = paddleServeDir(R, point);
      expect(d.dirX).toBe(s[0]! & 1 ? 1 : -1);
      expect(d.dy).toBe(((readU16le(s, 1) % 1001) - 500) / 1000);
      const ball = paddleServeBall(R, point);
      expect(Math.hypot(ball.vx, ball.vy)).toBeCloseTo(PADDLE_BALL_START_SPEED, 9);
      expect(Math.sign(ball.vx)).toBe(d.dirX);
      expect(ball.x).toBe(PADDLE_FIELD_WIDTH / 2);
    }
    const dirs = new Set(seeds.map((r) => paddleServeDir(r, 0).dirX));
    expect(dirs).toEqual(new Set([1, -1]));
    for (const r of seeds) expect(Math.abs(paddleServeDir(r, 3).dy)).toBeLessThanOrEqual(0.5);
  });

  it('paddles move toward targets at bounded speed and stay in the field', () => {
    expect(clampPaddleY(-1)).toBe(PADDLE_HEIGHT / 2);
    expect(clampPaddleY(2)).toBe(1 - PADDLE_HEIGHT / 2);
    expect(clampPaddleY(Number.NaN)).toBe(0.5);
    const w: PaddleWorld = { ball: { x: 0.8, y: 0.5, vx: 0, vy: 0 }, paddles: { creator: 0.5, opponent: 0.5 } };
    const r = paddleStep(w, 1 / 60, { creator: 1, opponent: 0.5 });
    expect(r.paddles.creator).toBeCloseTo(0.5 + PADDLE_MAX_SPEED / 60, 9);
    expect(r.paddles.opponent).toBe(0.5);
  });

  it('bounces on walls and paddles, speeds up, scores on miss', () => {
    const dt = 1 / 60;
    const wall = paddleStep({ ball: { x: 0.8, y: 0.02, vx: 0, vy: -1 }, paddles: { creator: 0.5, opponent: 0.5 } }, dt, { creator: 0.5, opponent: 0.5 });
    expect(wall.ball.vy).toBeGreaterThan(0);
    expect(wall.ball.y).toBeGreaterThanOrEqual(0.015);

    const hitL = paddleStep(
      { ball: { x: PADDLE_LEFT_FACE + 0.02, y: 0.5, vx: -1.2, vy: 0 }, paddles: { creator: 0.5, opponent: 0.5 } },
      dt,
      { creator: 0.5, opponent: 0.5 },
    );
    expect(hitL.hit).toBe(1);
    expect(hitL.ball.vx).toBeGreaterThan(0);
    expect(Math.hypot(hitL.ball.vx, hitL.ball.vy)).toBeCloseTo(1.2 * PADDLE_BALL_SPEEDUP, 9);

    const hitR = paddleStep(
      { ball: { x: PADDLE_RIGHT_FACE - 0.02, y: 0.6, vx: PADDLE_BALL_MAX_SPEED, vy: 0 }, paddles: { creator: 0.5, opponent: 0.55 } },
      dt,
      { creator: 0.5, opponent: 0.55 },
    );
    expect(hitR.hit).toBe(2);
    expect(hitR.ball.vx).toBeLessThan(0);
    expect(hitR.ball.vy).toBeGreaterThan(0);
    expect(Math.hypot(hitR.ball.vx, hitR.ball.vy)).toBeCloseTo(PADDLE_BALL_MAX_SPEED, 9);

    let world: PaddleWorld = { ball: { x: 0.8, y: 0.05, vx: -2, vy: 0 }, paddles: { creator: 0.9, opponent: 0.5 } };
    let scored = 0;
    for (let i = 0; i < 120 && !scored; i++) {
      const r = paddleStep(world, dt, { creator: 0.9, opponent: 0.5 });
      expect(r.hit).toBe(0);
      scored = r.scored;
      world = r;
    }
    expect(scored).toBe(2);
  });

  it('a long rally stays inside the field', () => {
    let world: PaddleWorld = { ball: paddleServeBall(R, 0), paddles: { creator: 0.5, opponent: 0.5 } };
    let hits = 0;
    for (let i = 0; i < 60 * 60; i++) {
      const r = paddleStep(world, 1 / 60, { creator: world.ball.y, opponent: world.ball.y });
      expect(r.scored).toBe(0);
      expect(r.ball.y).toBeGreaterThanOrEqual(0);
      expect(r.ball.y).toBeLessThanOrEqual(1);
      if (r.hit) hits++;
      world = r;
    }
    expect(hits).toBeGreaterThan(10);
  });
});

describe('typing', () => {
  it('at least 40 distinct sentences of 80-130 characters, with digits and punctuation any French keyboard can type', () => {
    expect(TYPING_SENTENCES.length).toBeGreaterThanOrEqual(40);
    expect(new Set(TYPING_SENTENCES).size).toBe(TYPING_SENTENCES.length);
    let digits = 0;
    let marks = 0;
    for (const s of TYPING_SENTENCES) {
      expect(s.length, s).toBeGreaterThanOrEqual(80);
      expect(s.length, s).toBeLessThanOrEqual(130);
      expect(s, s).toMatch(/^[A-Z][A-Za-z0-9 .,;:!?'()\-àâçéèêëîïôûùü]+$/);
      expect(s, s).not.toMatch(/ {2}|^ | $/);
      if (/\d/.test(s)) digits++;
      if (/[;:!?()]/.test(s)) marks++;
    }
    expect(digits).toBeGreaterThan(TYPING_SENTENCES.length * 0.75);
    expect(marks).toBeGreaterThan(TYPING_SENTENCES.length * 0.75);
  });

  it('sentence from R is deterministic', () => {
    expect(typingSentence(R)).toBe(TYPING_SENTENCES[readU32le(fairStream(R, 0)) % TYPING_SENTENCES.length]);
    expect(typingSentence(R)).toBe(typingSentence(Uint8Array.from(R)));
    expect(new Set(seeds.map(typingSentenceIndex)).size).toBeGreaterThan(30);
  });

  it('progress and speed check', () => {
    expect(typingProgress('bonjour', '')).toBe(0);
    expect(typingProgress('bonjour', 'bon')).toBe(3);
    expect(typingProgress('bonjour', 'bonsoir')).toBe(3);
    expect(typingProgress('bonjour', 'bonjour')).toBe(7);
    expect(typingProgress('bonjour', 'bonjour!!')).toBe(7);
    expect(typingTooFast(10, 299)).toBe(true);
    expect(typingTooFast(10, 300)).toBe(false);
    expect(typingTooFast(0, 0)).toBe(false);
  });

  it('phone keyboards: curly apostrophes and non-breaking spaces count as the plain ones', () => {
    expect(typingNormalize('l\u2019été\u00a0: oui\u202f!')).toBe("l'été : oui !");
    expect(typingProgress("J'ai 3 ans : oui !", 'J\u2019ai 3 ans\u00a0: oui\u202f!')).toBe(18);
    expect(typingProgress("J'ai", 'J"ai')).toBe(1);
  });
});

describe('mental math', () => {
  it('10 questions in 3 levels, positive integer answers that match the written calculation', () => {
    const shapes = new Set<string>();
    for (const r of seeds) {
      const qs = mathQuestions(r);
      expect(qs).toHaveLength(MATH_QUESTION_COUNT);
      qs.forEach((q, i) => {
        expect(q.text, q.text).toMatch(/^[\d ()+−×÷]+$/);
        expect(mathEval(q.text), q.text).toBe(q.answer);
        expect(Number.isSafeInteger(q.answer)).toBe(true);
        expect(q.answer, q.text).toBeGreaterThan(0);
        expect(q.answer, q.text).toBeLessThan(1000);
        shapes.add(`${mathLevel(i)}:${q.text.replace(/\d+/g, 'n')}`);
      });
    }
    expect(shapes).toEqual(
      new Set([
        '0:n + n',
        '0:n − n',
        '0:n × n',
        '1:n × n',
        '1:n ÷ n',
        '1:n + n − n',
        '1:n × n + n',
        '2:n × n',
        '2:(n + n) × n',
        '2:n − n × n',
        '2:n × n − n × n',
      ]),
    );
    expect(MATH_LEVEL_FROM).toEqual([0, 3, 7]);
    expect([0, 2, 3, 6, 7, 9].map(mathLevel)).toEqual([0, 0, 1, 1, 2, 2]);
    expect(mathQuestions(R)).toEqual(mathQuestions(Uint8Array.from(R)));
    expect(mathQuestions(R)).not.toEqual(mathQuestions(seeds[1]!));
  });

  it('the evaluator follows operator priority and refuses anything else', () => {
    expect(mathEval('93 − 7 × 8')).toBe(37);
    expect(mathEval('(17 + 26) × 4')).toBe(172);
    expect(mathEval('156 ÷ 12')).toBe(13);
    expect(mathEval('12 × 11 − 9 × 8')).toBe(60);
    expect(mathEval('7 - 2 - 1')).toBe(4);
    expect(mathEval('7 ÷ 2')).toBeNull();
    expect(mathEval('2 +')).toBeNull();
    expect(mathEval('(1 + 2')).toBeNull();
    expect(mathEval('alert(1)')).toBeNull();
    expect(mathEval('')).toBeNull();
  });
});

describe('memory', () => {
  it('24 cards = exactly 12 pairs (4 of them twins in another color), deterministic, shuffled', () => {
    expect(MEMORY_CARDS).toBe(2 * MEMORY_PAIRS);
    expect(MEMORY_PAIRS - MEMORY_TWIN_FROM).toBe(4);
    const layouts = new Set<string>();
    for (const r of seeds) {
      const l = memoryLayout(r);
      expect(l).toHaveLength(MEMORY_CARDS);
      const counts = new Array<number>(MEMORY_PAIRS).fill(0);
      for (const v of l) {
        expect(Number.isInteger(v) && v >= 0 && v < MEMORY_PAIRS).toBe(true);
        counts[v]!++;
      }
      expect(counts).toEqual(new Array<number>(MEMORY_PAIRS).fill(2));
      layouts.add(l.join(','));
    }
    expect(layouts.size).toBe(seeds.length);
    expect(memoryLayout(R)).toEqual(memoryLayout(Uint8Array.from(R)));
  });
});

describe('aim', () => {
  it('targets inside the field, shrinking shot after shot, same sequence for everyone', () => {
    expect(aimBaseRadius(0)).toBe(0.075);
    expect(aimBaseRadius(AIM_SHRINK_SHOTS)).toBe(0.035);
    expect(aimBaseRadius(500)).toBe(0.035);
    let first = 0;
    let last = 0;
    for (const r of seeds) {
      const ts = aimTargets(r, 0, 40);
      expect(ts).toHaveLength(40);
      first += ts[0]!.r;
      last += ts[AIM_SHRINK_SHOTS]!.r;
      for (const [i, t] of ts.entries()) {
        expect(Math.abs(t.r - aimBaseRadius(i))).toBeLessThanOrEqual(0.003 + 1e-12);
        expect(t.r).toBeGreaterThanOrEqual(AIM_MIN_RADIUS - 1e-12);
        expect(t.r).toBeLessThanOrEqual(AIM_MAX_RADIUS + 1e-12);
        expect(t.x - t.r).toBeGreaterThanOrEqual(-1e-12);
        expect(t.x + t.r).toBeLessThanOrEqual(1 + 1e-12);
        expect(t.y - t.r).toBeGreaterThanOrEqual(-1e-12);
        expect(t.y + t.r).toBeLessThanOrEqual(1 + 1e-12);
      }
    }
    expect(last / first).toBeLessThan(0.5);
    expect(aimTargets(R, 5, 3)).toEqual([aimTarget(R, 5), aimTarget(R, 6), aimTarget(R, 7)]);
    expect(aimTargets(R, 0, 10)).toEqual(aimTargets(Uint8Array.from(R), 0, 10));
  });

  it('hit test', () => {
    const t = { x: 0.5, y: 0.5, r: 0.05 };
    expect(aimHit(t, 0.5, 0.5)).toBe(true);
    expect(aimHit(t, 0.55, 0.5)).toBe(true);
    expect(aimHit(t, 0.54, 0.54)).toBe(false);
    expect(aimHit(t, 0.6, 0.5)).toBe(false);
  });
});

describe('coin toss', () => {
  it('first player from a dedicated stream, both sides happen', () => {
    const firsts = seeds.map(firstPlayer);
    expect(new Set(firsts)).toEqual(new Set(['creator', 'opponent']));
    const creators = firsts.filter((f) => f === 'creator').length;
    expect(creators).toBeGreaterThan(60);
    expect(creators).toBeLessThan(140);
    expect(firstPlayer(R)).toBe((fairStream(R, 0xffff_fff0)[0]! & 1) === 0 ? 'creator' : 'opponent');
  });
});

describe('reaction time', () => {
  it('claimed time is capped by what the server measured', () => {
    expect(reactionTime(undefined, 312.4)).toBe(312);
    expect(reactionTime(250, 400)).toBe(250);
    expect(reactionTime(500, 400)).toBe(400);
    expect(reactionTime(-5, 400)).toBe(0);
    expect(reactionTime(Number.NaN, 400)).toBe(400);
  });
});

describe('colors', () => {
  it('ink, word, a shuffled order of the 4 colors, and a rule that can switch to the word from question 6', () => {
    let congruent = 0;
    let words = 0;
    let late = 0;
    for (const r of seeds) {
      const qs = colorsQuestions(r);
      expect(qs).toHaveLength(COLORS_QUESTION_COUNT);
      qs.forEach((q, i) => {
        expect(q.ink >= 0 && q.ink < COLORS_COUNT).toBe(true);
        expect(q.word >= 0 && q.word < COLORS_COUNT).toBe(true);
        expect([...q.order].sort()).toEqual([0, 1, 2, 3]);
        if (q.word === q.ink) congruent++;
        if (i < COLORS_SWITCH_FROM) expect(q.rule).toBe('ink');
        else {
          late++;
          if (q.rule === 'word') words++;
        }
        expect(colorsAnswer(q)).toBe(q.rule === 'word' ? q.word : q.ink);
      });
    }
    const share = congruent / (seeds.length * COLORS_QUESTION_COUNT);
    expect(share).toBeGreaterThan(0.07);
    expect(share).toBeLessThan(0.2);
    expect(words / late).toBeGreaterThan(0.3);
    expect(words / late).toBeLessThan(0.5);
    expect(colorsQuestion(R, 3)).toEqual(colorsQuestion(Uint8Array.from(R), 3));
  });
});

describe('odd one out', () => {
  it('grids grow to 8×8 and mix colors; the odd one is another shape, the same upside down or the same smaller', () => {
    for (const r of seeds.slice(0, 50)) {
      for (let round = 0; round < ODD_ROUNDS; round++) {
        const g = oddGrid(r, round);
        expect(g.size).toBe(round < 2 ? 5 : round < 5 ? 6 : round < 8 ? 7 : 8);
        expect(g.size).toBeLessThanOrEqual(ODD_MAX_SIZE);
        expect(g.flip && g.small).toBe(false);
        if (g.flip) {
          expect(round).toBeGreaterThanOrEqual(ODD_FLIP_FROM);
          expect(ODD_FLIPPABLE).toContain(g.base);
          expect(g.odd).toBe(g.base);
        } else if (g.small) {
          expect(round).toBeGreaterThanOrEqual(ODD_SMALL_FROM);
          expect(g.odd).toBe(g.base);
        } else {
          expect(g.odd).not.toBe(g.base);
        }
        if (round < ODD_MIX_FROM) expect(g.inks).toBeUndefined();
        else {
          expect(g.inks).toHaveLength(g.size * g.size);
          expect(g.inks!.every((k) => Number.isInteger(k) && k >= 0 && k < ODD_INKS)).toBe(true);
          expect(new Set(g.inks).size).toBeGreaterThan(4);
        }
        expect(g.cell).toBeGreaterThanOrEqual(0);
        expect(g.cell).toBeLessThan(g.size * g.size);
      }
    }
    expect(oddGrid(R, 7)).toEqual(oddGrid(Uint8Array.from(R), 7));
  });

  it('later rounds sometimes use the same symbol upside down or smaller', () => {
    let flips = 0;
    let smalls = 0;
    for (const r of seeds.slice(0, 50))
      for (let round = ODD_FLIP_FROM; round < ODD_ROUNDS; round++) {
        const g = oddGrid(r, round);
        if (g.flip) flips++;
        if (g.small) smalls++;
      }
    expect(flips).toBeGreaterThan(10);
    expect(flips).toBeLessThan(150);
    expect(smalls).toBeGreaterThan(30);
    expect(smalls).toBeLessThan(110);
  });
});

describe('dots and boxes', () => {
  it('geometry: 40 lines, 16 boxes, each line touches 1 or 2 boxes', () => {
    const counts = new Array<number>(BOXES_LINES).fill(0);
    for (let b = 0; b < BOXES_COUNT; b++) for (const e of boxEdges(b)) counts[e]!++;
    expect(counts.every((c) => c === 1 || c === 2)).toBe(true);
    for (let l = 0; l < BOXES_LINES; l++) expect(lineBoxes(l)).toHaveLength(counts[l]!);
    expect(boxEdges(0)).toEqual([0, 4, 20, 21]);
    expect(boxEdges(15)).toEqual([15, 19, 38, 39]);
  });

  it('closing a box scores it; a line can close two boxes; taken lines are refused', () => {
    let { lines, boxes } = emptyBoxes();
    for (const l of [0, 4, 20]) ({ lines, boxes } = boxesPlay(lines, boxes, l, 1)!);
    expect(boxes.every((b) => b === 0)).toBe(true);
    const r = boxesPlay(lines, boxes, 21, 2)!;
    expect(r.closed).toEqual([0]);
    expect(r.boxes[0]).toBe(2);
    expect(boxesPlay(r.lines, r.boxes, 21, 1)).toBeNull();
    expect(boxesPlay(r.lines, r.boxes, 40, 1)).toBeNull();
    let t = emptyBoxes();
    for (const l of [1, 2, 5, 6, 21, 23]) t = boxesPlay(t.lines, t.boxes, l, 1)!;
    const two = boxesPlay(t.lines, t.boxes, 22, 1)!;
    expect(two.closed.sort()).toEqual([1, 2]);
  });
});

describe('light cycles', () => {
  it('starts are point-symmetric and face each other', () => {
    const a = tronStart('creator');
    const b = tronStart('opponent');
    expect(a.x + b.x).toBe(TRON_W - 1);
    expect(a.y + b.y).toBe(TRON_H - 1);
    expect((a.dir + 2) % 4).toBe(b.dir);
  });

  it('speeds up from 12 to 20 steps per second during a round', () => {
    expect(tronHz(0)).toBe(TRON_TICK_HZ);
    expect(tronHz(TRON_SPEEDUP_TICKS - 1)).toBe(TRON_TICK_HZ);
    expect(tronHz(TRON_SPEEDUP_TICKS)).toBe(TRON_TICK_HZ + 1);
    expect(tronHz(100_000)).toBe(TRON_MAX_HZ);
    expect(tronStepMs(0)).toBeCloseTo(1000 / TRON_TICK_HZ, 9);
    expect(tronStepMs(100_000)).toBe(1000 / TRON_MAX_HZ);
  });

  it('turns: no U-turn, no same direction', () => {
    expect(tronCanTurn(1, 0)).toBe(true);
    expect(tronCanTurn(1, 2)).toBe(true);
    expect(tronCanTurn(1, 3)).toBe(false);
    expect(tronCanTurn(1, 1)).toBe(false);
  });

  it('walls, trails and head-on collisions', () => {
    const grid = new Uint8Array(TRON_W * TRON_H);
    const s = tronStep(grid, { x: 0, y: 0, dir: 0 }, { x: 5, y: 5, dir: 1 });
    expect(s.crashA).toBe(true);
    expect(s.crashB).toBe(false);
    expect(grid[5 * TRON_W + 6]).toBe(2);
    const t = tronStep(grid, { x: 6, y: 4, dir: 2 }, { x: 20, y: 20, dir: 1 });
    expect(t.crashA).toBe(true);
    const g2 = new Uint8Array(TRON_W * TRON_H);
    const h = tronStep(g2, { x: 10, y: 10, dir: 1 }, { x: 12, y: 10, dir: 3 });
    expect(h.crashA && h.crashB).toBe(true);
  });

  it('rebuilds the grid from path vertices', () => {
    const grid = tronGrid({ creator: [[1, 1], [4, 1], [4, 3]], opponent: [[10, 10]] });
    const cells = [...grid.keys()].filter((i) => grid[i] === 1).map((i) => [i % TRON_W, Math.floor(i / TRON_W)]);
    expect(cells).toEqual([[1, 1], [2, 1], [3, 1], [4, 1], [4, 2], [4, 3]]);
    expect(grid[10 * TRON_W + 10]).toBe(2);
  });
});
