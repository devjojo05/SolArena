import { describe, expect, it } from 'vitest';
import {
  AIM_GAME_MS,
  AIM_HITS_TO_WIN,
  AIM_MIN_SHOT_MS,
  BOXES_MOVE_MS,
  COIN_FLIP_MS,
  COLORS_QUESTION_COUNT,
  GameId,
  MATH_QUESTION_MS,
  MEMORY_PAIRS,
  REACTION_DECOY_MS,
  ODD_ROUNDS,
  RPS_MAX_ROUNDS,
  TRON_COUNTDOWN_MS,
  TRON_RESULT_MS,
  TRON_TICK_HZ,
  aimTarget,
  boxSides,
  colorsAnswer,
  colorsQuestions,
  firstPlayer,
  lineBoxes,
  oddGrid,
  type BoxesData,
  type ColorsData,
  type DuelRole,
  type OddData,
  type TronData,
  type TronDir,
  MATH_QUESTION_COUNT,
  MEMORY_REVEAL_MS,
  PADDLE_FIELD_HEIGHT,
  REACTION_NO_CLICK_MS,
  RPS_ROUND_MS,
  TTT_MOVE_MS,
  C4_MOVE_MS,
  aimTargets,
  fairRandomFromHex,
  mathQuestions,
  memoryLayout,
  reactionDecoyMs,
  reactionDelayMs,
  typingSentence,
  type AimData,
  type MathData,
  type MemoryData,
  type PaddleData,
  type ReactionData,
  type RpsData,
  type TypingData,
} from '@solarena/sdk';
import { REACTION_PAUSE_MS, REACTION_WAIT_OTHER_MS } from '../src/games/duels/modules/reaction';
import { COLORS_PAUSE_MS } from '../src/games/duels/modules/colors';
import { ODD_PAUSE_MS } from '../src/games/duels/modules/oddone';
import { RPS_PAUSE_MS } from '../src/games/duels/modules/rps';
import { TYPING_COUNTDOWN_MS } from '../src/games/duels/modules/typing';
import { MATH_PAUSE_MS } from '../src/games/duels/modules/math';
import { AIM_START_MS } from '../src/games/duels/modules/aim';
import { PADDLE_MAX_MS } from '../src/games/duels/modules/paddle';
import { expectDraw, expectWinner, startDuel, type Started } from './duelHelpers';

const roleOf = (who: 'a' | 'b'): DuelRole => (who === 'a' ? 'creator' : 'opponent');

function coin(s: Started): ['a' | 'b', 'a' | 'b'] {
  expect(s.state().data).toMatchObject({ phase: 'coin', first: firstPlayer(s.r) });
  expect(s.state().deadline).toBeNull();
  s.clock.advance(COIN_FLIP_MS);
  expect(s.state().data).toMatchObject({ phase: 'play', turn: firstPlayer(s.r) });
  return firstPlayer(s.r) === 'creator' ? ['a', 'b'] : ['b', 'a'];
}

describe('Duel de réflexes', () => {
  it('the fastest time wins the round, both times are kept; first to 3', async () => {
    const s = await startDuel(GameId.Reaction);
    expect((s.state().data as ReactionData).phase).toBe('waiting');
    s.act('b', { kind: 'click' });
    let data = s.state().data as ReactionData;
    expect(data).toMatchObject({ lastWinner: 'creator', lastReason: 'false_start', score: { creator: 1, opponent: 0 } });
    expect(data.times).toBeUndefined();
    for (let round = 1; round <= 2; round++) {
      s.clock.advance(REACTION_PAUSE_MS);
      s.clock.advance(reactionDelayMs(s.r, round) - 1);
      expect((s.state().data as ReactionData).phase).toBe('waiting');
      s.clock.advance(1);
      expect((s.state().data as ReactionData).phase).toBe('go');
      s.clock.advance(400);
      s.act('b', { kind: 'click', ms: 330 });
      expect((s.state().data as ReactionData).phase).toBe('go');
      s.clock.advance(20);
      s.act('a', { kind: 'click', ms: 250 });
      data = s.state().data as ReactionData;
      if (round === 1) expect(data).toMatchObject({ phase: 'result', lastWinner: 'creator', lastReason: 'click', times: { creator: 250, opponent: 330 } });
    }
    await expectWinner(s, 'a');
  });

  it('claimed times are capped by the server; under 100 ms loses; a lone click wins after 1 s', async () => {
    const s = await startDuel(GameId.Reaction);
    s.clock.advance(reactionDelayMs(s.r, 0) + 150);
    s.act('a', { kind: 'click', ms: 5000 });
    s.clock.advance(REACTION_WAIT_OTHER_MS - 1);
    expect((s.state().data as ReactionData).phase).toBe('go');
    s.clock.advance(1);
    expect(s.state().data).toMatchObject({ phase: 'result', lastWinner: 'creator', lastReason: 'click', times: { creator: 150, opponent: null } });
    s.clock.advance(REACTION_PAUSE_MS + reactionDelayMs(s.r, 1) + 300);
    s.act('b', { kind: 'click', ms: 60 });
    expect(s.state().data).toMatchObject({ lastWinner: 'creator', lastReason: 'too_fast', score: { creator: 2, opponent: 0 } });
    s.clock.advance(REACTION_PAUSE_MS + reactionDelayMs(s.r, 2) + 300);
    s.act('a', { kind: 'click', ms: 200 });
    s.act('b', { kind: 'click', ms: 200 });
    expect(s.state().data).toMatchObject({ lastWinner: null, lastReason: 'tie', score: { creator: 2, opponent: 0 } });
  });

  it('blue trap: shown for 450 ms well before GO; clicking it gives the round to the other player', async () => {
    const withTrap = async () => {
      for (let i = 0; i < 50; i++) {
        const s = await startDuel(GameId.Reaction);
        if (reactionDecoyMs(s.r, 1) !== null) return s;
      }
      throw new Error('aucun piège tiré');
    };
    const firstRound = (s: Started) => {
      expect(reactionDecoyMs(s.r, 0)).toBeNull();
      s.clock.advance(reactionDelayMs(s.r, 0) + 200);
      s.act('a', { kind: 'click', ms: 200 });
      s.clock.advance(REACTION_WAIT_OTHER_MS + REACTION_PAUSE_MS);
      return reactionDecoyMs(s.r, 1)!;
    };
    const s = await withTrap();
    const trap = firstRound(s);
    s.clock.advance(trap - 1);
    expect(s.state().data).toMatchObject({ round: 1, phase: 'waiting' });
    s.clock.advance(1);
    expect(s.state().data).toMatchObject({ round: 1, phase: 'fake' });
    s.clock.advance(REACTION_DECOY_MS);
    expect(s.state().data).toMatchObject({ round: 1, phase: 'waiting' });
    s.clock.advance(reactionDelayMs(s.r, 1) - trap - REACTION_DECOY_MS);
    expect(s.state().data).toMatchObject({ round: 1, phase: 'go' });

    const t = await withTrap();
    const trap2 = firstRound(t);
    t.clock.advance(trap2 + 100);
    expect(t.state().data).toMatchObject({ phase: 'fake' });
    t.act('b', { kind: 'click' });
    expect(t.state().data).toMatchObject({ phase: 'result', lastWinner: 'creator', lastReason: 'decoy', score: { creator: 2, opponent: 0 } });
  });

  it('nobody clicks: rounds are replayed up to 9, then equal score = draw', async () => {
    const s = await startDuel(GameId.Reaction);
    for (let round = 0; round < 9; round++) s.clock.advance(reactionDelayMs(s.r, round) + REACTION_NO_CLICK_MS + REACTION_PAUSE_MS);
    expect((s.state().data as ReactionData).round).toBe(9);
    await expectDraw(s);
  });
});

describe('Pierre-Feuille-Ciseaux', () => {
  it('first to 3 points, both cards revealed after each round, draws replayed', async () => {
    const s = await startDuel(GameId.Rps);
    expect((s.state().data as RpsData).phase).toBe('pick');
    s.act('a', { kind: 'rps', choice: 0 });
    expect((s.state().data as RpsData).played).toEqual({ creator: true, opponent: false });
    expect(JSON.stringify(s.state())).not.toContain('"choice"');
    expect((s.state().data as RpsData).lastChoices).toBeUndefined();
    s.act('b', { kind: 'rps', choice: 0 });
    expect(s.state().data).toMatchObject({ phase: 'reveal', score: { creator: 0, opponent: 0 }, lastChoices: { creator: 0, opponent: 0 }, lastWinner: null });
    for (let i = 0; i < 3; i++) {
      s.clock.advance(RPS_PAUSE_MS);
      expect(s.state().data).toMatchObject({ phase: 'pick' });
      expect((s.state().data as RpsData).lastChoices).toBeUndefined();
      s.act('a', { kind: 'rps', choice: 1 });
      s.act('b', { kind: 'rps', choice: 0 });
      if (i < 2) expect(s.state().data).toMatchObject({ phase: 'reveal', lastChoices: { creator: 1, opponent: 0 }, lastWinner: 'creator' });
    }
    expect(s.state().data).toMatchObject({ score: { creator: 3, opponent: 0 }, lastChoices: { creator: 1, opponent: 0 } });
    await expectWinner(s, 'a');
  });

  it('no pick loses the round; both no pick until the round limit = draw', async () => {
    const s = await startDuel(GameId.Rps);
    s.act('b', { kind: 'rps', choice: 2 });
    s.clock.advance(RPS_ROUND_MS);
    expect((s.state().data as RpsData).score).toEqual({ creator: 0, opponent: 1 });
    const t = await startDuel(GameId.Rps);
    for (let i = 0; i < RPS_MAX_ROUNDS; i++) t.clock.advance(RPS_ROUND_MS + RPS_PAUSE_MS);
    await expectDraw(t);
  });
});

describe('Morpion', () => {
  it('a coin toss decides who starts; three in a row wins', async () => {
    const s = await startDuel(GameId.TicTacToe);
    s.act('a', { kind: 'ttt', cell: 4 });
    s.act('b', { kind: 'ttt', cell: 4 });
    expect((s.state().data as { board: number[] }).board.every((v) => v === 0)).toBe(true);
    const [p1, p2] = coin(s);
    s.act(p2, { kind: 'ttt', cell: 4 });
    expect(s.state().data).toMatchObject({ turn: roleOf(p1) });
    for (const [w, c] of [[p1, 0], [p2, 3], [p1, 1], [p2, 4], [p1, 2]] as const) s.act(w, { kind: 'ttt', cell: c });
    await expectWinner(s, p1);
  });

  it('full board is a draw', async () => {
    const s = await startDuel(GameId.TicTacToe);
    const [p1, p2] = coin(s);
    const moves = [0, 1, 2, 4, 3, 5, 7, 6, 8];
    moves.forEach((c, i) => s.act(i % 2 === 0 ? p1 : p2, { kind: 'ttt', cell: c }));
    await expectDraw(s);
  });

  it('20 s timeout loses', async () => {
    const s = await startDuel(GameId.TicTacToe);
    const [p1] = coin(s);
    s.act(p1, { kind: 'ttt', cell: 4 });
    expect(s.state().deadline).toBe(s.clock.now() + TTT_MOVE_MS);
    s.clock.advance(TTT_MOVE_MS);
    await expectWinner(s, p1);
  });

  it('both players start about half of the time', async () => {
    const firsts = new Set<string>();
    for (let i = 0; i < 24 && firsts.size < 2; i++) firsts.add(firstPlayer((await startDuel(GameId.TicTacToe)).r));
    expect(firsts.size).toBe(2);
  });
});

const C4_DRAW = [0, 0, 3, 3, 6, 3, 1, 3, 3, 4, 0, 6, 0, 2, 2, 0, 0, 3, 2, 1, 2, 2, 2, 1, 1, 1, 1, 4, 5, 4, 6, 6, 4, 4, 6, 4, 5, 5, 5, 5, 5, 6];

describe('Aligne 4', () => {
  it('four in a column wins', async () => {
    const s = await startDuel(GameId.Connect4);
    const [p1, p2] = coin(s);
    for (let i = 0; i < 3; i++) {
      s.act(p1, { kind: 'c4', col: 3 });
      s.act(p2, { kind: 'c4', col: 4 });
    }
    s.act(p1, { kind: 'c4', col: 3 });
    await expectWinner(s, p1);
  });

  it('full board is a draw', async () => {
    const s = await startDuel(GameId.Connect4);
    const [p1, p2] = coin(s);
    C4_DRAW.forEach((c, i) => s.act(i % 2 === 0 ? p1 : p2, { kind: 'c4', col: c }));
    await expectDraw(s);
  });

  it('30 s timeout loses', async () => {
    const s = await startDuel(GameId.Connect4);
    const [, p2] = coin(s);
    s.clock.advance(C4_MOVE_MS);
    await expectWinner(s, p2);
  });
});

describe('Raquettes', () => {
  const play = (s: Awaited<ReturnType<typeof startDuel>>, track: { a: boolean; b: boolean }, maxMs: number) => {
    for (let t = 0; t < maxMs && s.d.status === 'playing'; t += 16) {
      const d = s.state().data as PaddleData;
      if (track.a) s.act('a', { kind: 'paddle', y: d.ball.y / PADDLE_FIELD_HEIGHT });
      else s.act('a', { kind: 'paddle', y: 0 });
      if (track.b) s.act('b', { kind: 'paddle', y: d.ball.y / PADDLE_FIELD_HEIGHT });
      else s.act('b', { kind: 'paddle', y: 0 });
      s.clock.advance(16);
    }
  };

  it('first to 5 points wins', async () => {
    const s = await startDuel(GameId.Paddle);
    play(s, { a: false, b: true }, 600_000);
    expect((s.state().data as PaddleData).score).toEqual({ creator: 0, opponent: 5 });
    await expectWinner(s, 'b');
  });

  it('nobody scores within the time limit = draw', async () => {
    const s = await startDuel(GameId.Paddle);
    play(s, { a: true, b: true }, PADDLE_MAX_MS + 2000);
    expect((s.state().data as PaddleData).score).toEqual({ creator: 0, opponent: 0 });
    await expectDraw(s);
  });

  it('a disconnected player forfeits after 30 s', async () => {
    const s = await startDuel(GameId.Paddle);
    s.duels.playerDisconnected(s.a);
    play(s, { a: true, b: true }, 31_000);
    expect(s.d.result?.detail).toMatch(/déconnexion/);
    expect((s.state().data as PaddleData).score).toEqual({ creator: 0, opponent: 0 });
    await expectWinner(s, 'b');
  });
});

describe('Frappe éclair', () => {
  it('the first exact sentence wins; impossible speed is rejected', async () => {
    const s = await startDuel(GameId.Typing);
    const sentence = typingSentence(s.r);
    expect((s.state().data as TypingData).sentence).toBe(sentence);
    const errors: string[] = [];
    s.duels.on('notify', (_p: string, m: string) => errors.push(m));
    s.clock.advance(TYPING_COUNTDOWN_MS);
    s.act('b', { kind: 'type', text: sentence });
    expect(errors.at(-1)).toMatch(/impossible/);
    expect(s.d.status).toBe('playing');
    for (let i = 1; i <= sentence.length; i++) {
      s.clock.advance(60);
      s.act('a', { kind: 'type', text: sentence.slice(0, i) });
    }
    await expectWinner(s, 'a');
  });

  it('after 90 s the one further ahead wins, equal = draw', async () => {
    const s = await startDuel(GameId.Typing);
    const sentence = typingSentence(s.r);
    s.clock.advance(TYPING_COUNTDOWN_MS + 5000);
    s.act('b', { kind: 'type', text: sentence.slice(0, 10) });
    s.act('a', { kind: 'type', text: sentence.slice(0, 5) + 'zz' });
    expect((s.state().data as TypingData).progress).toEqual({ creator: 5, opponent: 10 });
    s.clock.advance(90_000);
    await expectWinner(s, 'b');
    const t = await startDuel(GameId.Typing);
    t.clock.advance(TYPING_COUNTDOWN_MS + 90_000);
    await expectDraw(t);
  });
});

describe('Calcul mental', () => {
  it('first correct answer takes the point; wrong answer locks 2 s; contents reproducible from the revealed seed', async () => {
    const s = await startDuel(GameId.Math);
    const qs = mathQuestions(s.r);
    const seen: string[] = [];
    s.clock.advance(MATH_PAUSE_MS);
    for (let i = 0; i < MATH_QUESTION_COUNT; i++) {
      const data = s.state().data as MathData;
      expect(data.index).toBe(i);
      seen.push(data.question);
      if (i === 0) {
        s.act('a', { kind: 'math', answer: qs[0]!.answer + 1 });
        s.act('a', { kind: 'math', answer: qs[0]!.answer });
        expect((s.state().data as MathData).index).toBe(0);
        s.act('b', { kind: 'math', answer: qs[0]!.answer });
      } else s.act('a', { kind: 'math', answer: qs[i]!.answer });
      s.clock.advance(MATH_PAUSE_MS);
    }
    expect((s.state().data as MathData).score).toEqual({ creator: 9, opponent: 1 });
    await expectWinner(s, 'a');
    const res = s.state().result!;
    const replay = mathQuestions(fairRandomFromHex(res.serverSeed, res.creatorSeed, res.opponentSeed)).map((q) => q.text);
    expect(replay).toEqual(seen);
  });

  it('unanswered questions are skipped; equal points = draw', async () => {
    const s = await startDuel(GameId.Math);
    s.clock.advance(MATH_PAUSE_MS);
    for (let i = 0; i < MATH_QUESTION_COUNT; i++) s.clock.advance(MATH_QUESTION_MS + MATH_PAUSE_MS);
    await expectDraw(s);
  });
});

describe('Mémoire', () => {
  const pairs = (layout: number[]) => {
    const out: [number, number][] = [];
    for (let v = 0; v < MEMORY_PAIRS; v++) {
      const idx = layout.flatMap((x, i) => (x === v ? [i] : []));
      out.push([idx[0]!, idx[1]!]);
    }
    return out;
  };

  it('layout is hidden; a pair scores and plays again; most pairs wins', async () => {
    const s = await startDuel(GameId.Memory);
    const layout = memoryLayout(s.r);
    expect((s.state().data as MemoryData).cards.every((c) => c === null)).toBe(true);
    const [p1] = coin(s);
    const [p0, ...rest] = pairs(layout);
    s.act(p1, { kind: 'flip', card: p0![0] });
    const visible = (s.state().data as MemoryData).cards.filter((c) => c !== null);
    expect(visible).toEqual([layout[p0![0]]]);
    s.act(p1, { kind: 'flip', card: p0![1] });
    expect(s.state().data).toMatchObject({ turn: roleOf(p1), score: { [roleOf(p1)]: 1 } });
    for (const [x, y] of rest) {
      s.act(p1, { kind: 'flip', card: x });
      s.act(p1, { kind: 'flip', card: y });
    }
    await expectWinner(s, p1);
  });

  it('6-6 is a draw', async () => {
    const s = await startDuel(GameId.Memory);
    const [p1, p2] = coin(s);
    const ps = pairs(memoryLayout(s.r));
    expect(ps).toHaveLength(12);
    for (const [x, y] of ps.slice(0, 6)) {
      s.act(p1, { kind: 'flip', card: x });
      s.act(p1, { kind: 'flip', card: y });
    }
    s.act(p1, { kind: 'flip', card: ps[6]![0] });
    s.act(p1, { kind: 'flip', card: ps[7]![0] });
    s.clock.advance(MEMORY_REVEAL_MS);
    expect(s.state().data).toMatchObject({ turn: roleOf(p2), score: { [roleOf(p1)]: 6 } });
    for (const [x, y] of ps.slice(6)) {
      s.act(p2, { kind: 'flip', card: x });
      s.act(p2, { kind: 'flip', card: y });
    }
    await expectDraw(s);
  });

  it('3 timeouts in a row = forfeit', async () => {
    const s = await startDuel(GameId.Memory);
    const [, p2] = coin(s);
    const ps = pairs(memoryLayout(s.r));
    for (let i = 0; i < 3; i++) {
      s.clock.advance(15_000);
      if (i === 2) break;
      s.act(p2, { kind: 'flip', card: ps[2 * i]![0] });
      s.act(p2, { kind: 'flip', card: ps[2 * i + 1]![0] });
      s.clock.advance(MEMORY_REVEAL_MS);
    }
    expect(s.d.result?.detail).toMatch(/3 temps/);
    await expectWinner(s, p2);
  });
});

describe('Viseur', () => {
  const shoot = (s: Started, who: 'a' | 'b', hit: boolean) => {
    const i = (s.state().data as AimData).index[roleOf(who)];
    const t = aimTarget(s.r, i);
    s.act(who, { kind: 'aim', x: hit ? t.x + t.r * 0.9 : t.x > 0.5 ? 0 : 1, y: t.y, target: i });
    s.clock.advance(AIM_MIN_SHOT_MS);
  };

  it('each player gets the next target at once; misses skip it; first to 20 hits wins', async () => {
    const s = await startDuel(GameId.Aim);
    expect(s.state().data).toMatchObject({ started: false });
    expect((s.state().data as AimData).targets).toBeUndefined();
    expect(s.state().deadline).toBe(s.clock.now() + AIM_START_MS);
    s.act('a', { kind: 'aim', x: 0.5, y: 0.5, target: 0 });
    s.clock.advance(AIM_START_MS);
    let d = s.state().data as AimData;
    expect(d).toMatchObject({ started: true, index: { creator: 0, opponent: 0 }, score: { creator: 0, opponent: 0 } });
    expect(d.targets!.creator).toEqual(aimTargets(s.r, 0, 3));
    expect(d.targets!.opponent).toEqual(aimTargets(s.r, 0, 3));
    shoot(s, 'b', false);
    d = s.state().data as AimData;
    expect(d).toMatchObject({ index: { creator: 0, opponent: 1 }, misses: { creator: 0, opponent: 1 }, score: { creator: 0, opponent: 0 } });
    expect(d.targets!.opponent[0]).toEqual(aimTarget(s.r, 1));
    s.act('b', { kind: 'aim', x: 0.5, y: 0.5, target: 0 });
    expect((s.state().data as AimData).index.opponent).toBe(1);
    const t1 = aimTarget(s.r, 1);
    const t2 = aimTarget(s.r, 2);
    s.act('b', { kind: 'aim', x: t1.x, y: t1.y, target: 1 });
    s.act('b', { kind: 'aim', x: t2.x, y: t2.y, target: 2 });
    expect(s.state().data).toMatchObject({ index: { opponent: 2 }, score: { opponent: 1 } });
    s.clock.advance(AIM_MIN_SHOT_MS);
    for (let i = 0; i < AIM_HITS_TO_WIN; i++) shoot(s, 'a', true);
    expect((s.state().data as AimData).score).toEqual({ creator: AIM_HITS_TO_WIN, opponent: 1 });
    await expectWinner(s, 'a');
  });

  it('after 60 s the most hits wins; equal = draw', async () => {
    const s = await startDuel(GameId.Aim);
    s.clock.advance(AIM_START_MS);
    shoot(s, 'b', true);
    s.clock.advance(AIM_GAME_MS);
    await expectWinner(s, 'b');
    const t = await startDuel(GameId.Aim);
    t.clock.advance(AIM_START_MS + AIM_GAME_MS);
    await expectDraw(t);
  });
});

describe('Couleurs', () => {
  it('the color asked by the rule scores (ink, or the word once it switches); a wrong answer locks; stale answers are ignored', async () => {
    const s = await startDuel(GameId.Colors);
    const qs = colorsQuestions(s.r);
    expect((s.state().data as ColorsData).question).toBeUndefined();
    s.clock.advance(COLORS_PAUSE_MS * 2);
    for (let i = 0; i < COLORS_QUESTION_COUNT; i++) {
      const d = s.state().data as ColorsData;
      expect(d.index).toBe(i);
      expect(d.question).toEqual(qs[i]);
      if (i === 0) {
        const right = colorsAnswer(qs[0]!);
        s.act('a', { kind: 'color', choice: (right + 1) % 4, q: 0 });
        s.act('a', { kind: 'color', choice: right, q: 0 });
        expect((s.state().data as ColorsData).index).toBe(0);
        s.act('b', { kind: 'color', choice: right, q: 1 });
        expect((s.state().data as ColorsData).index).toBe(0);
        s.act('b', { kind: 'color', choice: right, q: 0 });
      } else {
        const q = qs[i]!;
        if (q.rule === 'word' && q.word !== q.ink) {
          s.act('b', { kind: 'color', choice: q.ink, q: i });
          expect((s.state().data as ColorsData).index).toBe(i);
        }
        s.act('a', { kind: 'color', choice: colorsAnswer(q), q: i });
        expect((s.state().data as ColorsData).last).toEqual({ answer: colorsAnswer(q), rule: q.rule, winner: 'creator' });
      }
      s.clock.advance(COLORS_PAUSE_MS);
    }
    expect((s.state().data as ColorsData).score).toEqual({ creator: COLORS_QUESTION_COUNT - 1, opponent: 1 });
    await expectWinner(s, 'a');
  });
});

describe('Intrus', () => {
  it('the first click on the odd symbol scores; a wrong click locks; 5-5 = draw', async () => {
    const s = await startDuel(GameId.OddOne);
    s.clock.advance(ODD_PAUSE_MS * 2);
    for (let round = 0; round < ODD_ROUNDS; round++) {
      const g = oddGrid(s.r, round);
      expect((s.state().data as OddData).grid).toEqual(g);
      if (round === 0) {
        const wrong = (g.cell + 1) % (g.size * g.size);
        s.act('a', { kind: 'odd', cell: wrong, round });
        expect((s.state().data as OddData).misses?.creator).toEqual([wrong]);
        s.act('a', { kind: 'odd', cell: g.cell, round });
        expect((s.state().data as OddData).round).toBe(0);
      }
      s.act(round % 2 === 0 ? 'b' : 'a', { kind: 'odd', cell: g.cell, round });
      expect((s.state().data as OddData).last).toEqual({ cell: g.cell, size: g.size, winner: round % 2 === 0 ? 'opponent' : 'creator' });
      s.clock.advance(ODD_PAUSE_MS);
    }
    await expectDraw(s);
  });
});

describe('Pipopipette', () => {
  it('closing a box scores and plays again; the most boxes wins', async () => {
    const s = await startDuel(GameId.Boxes);
    const [p1, p2] = coin(s);
    s.act(p1, { kind: 'line', line: 0 });
    s.act(p2, { kind: 'line', line: 4 });
    s.act(p1, { kind: 'line', line: 20 });
    s.act(p1, { kind: 'line', line: 21 });
    s.act(p2, { kind: 'line', line: 21 });
    expect(s.state().data).toMatchObject({ turn: roleOf(p2), score: { [roleOf(p2)]: 1, [roleOf(p1)]: 0 }, lastLine: 21 });
    expect((s.state().data as BoxesData).boxes[0]).toBe(roleOf(p2) === 'creator' ? 1 : 2);
    while (s.d.status === 'playing') {
      const d = s.state().data as BoxesData;
      const free = d.lines.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
      const closing = free.find((l) => lineBoxes(l).some((b) => boxSides(d.lines, b) === 3));
      s.act(d.turn === 'creator' ? 'a' : 'b', { kind: 'line', line: closing ?? free[0]! });
    }
    const final = s.state().data as BoxesData;
    expect(final.score.creator + final.score.opponent).toBe(16);
    if (final.score.creator === final.score.opponent) await expectDraw(s);
    else await expectWinner(s, final.score.creator > final.score.opponent ? 'a' : 'b');
  });

  it('25 s timeout loses', async () => {
    const s = await startDuel(GameId.Boxes);
    const [, p2] = coin(s);
    s.clock.advance(BOXES_MOVE_MS);
    await expectWinner(s, p2);
  });
});

describe('Motos', () => {
  const TICK = 1000 / TRON_TICK_HZ;
  const data = (s: Started) => s.state().data as TronData;
  const until = (s: Started, phase: TronData['phase']) => {
    for (let i = 0; i < 2000 && s.d.status === 'playing' && data(s).phase !== phase; i++) s.clock.advance(10);
  };

  it('countdown, then the cycle that hits a wall loses the round; U-turns are ignored; first to 3', async () => {
    const s = await startDuel(GameId.Tron);
    expect(data(s)).toMatchObject({ phase: 'countdown', round: 0, paths: { creator: [[8, 10]], opponent: [[39, 21]] } });
    expect(s.state().deadline).toBe(s.clock.now() + TRON_COUNTDOWN_MS);
    for (let round = 0; round < 3; round++) {
      until(s, 'run');
      expect(data(s).paths.opponent).toHaveLength(1);
      s.act('b', { kind: 'dir', dir: 0 });
      s.act('a', { kind: 'dir', dir: 3 });
      s.clock.advance(TICK * 30);
      if (round < 2) {
        expect(data(s)).toMatchObject({ phase: 'result', lastWinner: 'creator', crashed: { creator: false, opponent: true }, score: { creator: round + 1, opponent: 0 } });
        expect(data(s).paths.opponent).toEqual([[39, 21], [39, 0]]);
        expect(data(s).paths.creator).toEqual([[8, 10], [30, 10]]);
        until(s, 'countdown');
        expect(data(s).paths.creator).toEqual([[8, 10]]);
      }
    }
    await expectWinner(s, 'a');
  });

  it('the bikes speed up during the round: 12 steps/s at first, then faster', async () => {
    const s = await startDuel(GameId.Tron);
    until(s, 'run');
    const turnsA: Record<number, TronDir> = { 0: 2, 20: 3, 27: 0, 56: 1, 75: 2, 99: 3 };
    const turnsB: Record<number, TronDir> = { 0: 0, 20: 1, 27: 2, 56: 3, 75: 0, 99: 1 };
    const seen = new Map<number, number>();
    for (let i = 0; i < 20_000 && data(s).phase === 'run'; i++) {
      const tick = data(s).tick;
      if (!seen.has(tick)) {
        seen.set(tick, s.clock.now());
        if (turnsA[tick] !== undefined) s.act('a', { kind: 'dir', dir: turnsA[tick] });
        if (turnsB[tick] !== undefined) s.act('b', { kind: 'dir', dir: turnsB[tick] });
      }
      s.clock.advance(1);
    }
    expect(data(s)).toMatchObject({ phase: 'result', tick: 111, lastWinner: null, crashed: { creator: true, opponent: true } });
    const slow = seen.get(50)! - seen.get(10)!;
    const fast = seen.get(100)! - seen.get(50)!;
    expect(slow).toBeGreaterThan(40 * TICK - TICK);
    expect(slow).toBeLessThan(40 * TICK + TICK);
    expect(fast).toBeLessThan(50 * (1000 / 13) + TICK);
    expect(fast).toBeLessThan(50 * TICK - 200);
  });

  it('both crash on the same tick: nobody scores', async () => {
    const s = await startDuel(GameId.Tron);
    s.act('a', { kind: 'dir', dir: 2 });
    s.act('b', { kind: 'dir', dir: 0 });
    s.clock.advance(TRON_COUNTDOWN_MS + TICK * 30);
    expect(data(s)).toMatchObject({ phase: 'result', lastWinner: null, crashed: { creator: true, opponent: true }, score: { creator: 0, opponent: 0 } });
    expect(TRON_RESULT_MS).toBeGreaterThan(0);
  });
});
