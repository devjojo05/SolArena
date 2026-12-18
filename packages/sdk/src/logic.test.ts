import { describe, expect, it } from 'vitest';
import {
  ARENA_ABI,
  ARENA_ERRORS,
  ARENA_ERROR_MESSAGES,
  DUEL_GAMES,
  GAMES,
  GAME_NAMES,
  GameId,
  U64_MAX,
  arenaErrorFromText,
  authMessage,
  bytesToHex,
  fairRandom,
  feeOf,
  gameBySlug,
  gameInfo,
  isDuelGame,
  sha256,
  utf8ToBytes,
  winPayout,
} from './index';

describe('constants', () => {
  it('game ids', () => {
    expect([
      GameId.Snake,
      GameId.Reaction,
      GameId.Rps,
      GameId.TicTacToe,
      GameId.Connect4,
      GameId.Paddle,
      GameId.Typing,
      GameId.Math,
      GameId.Memory,
      GameId.Aim,
      GameId.Colors,
      GameId.OddOne,
      GameId.Boxes,
      GameId.Tron,
    ]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect([0, 1, 5, 9, 13, 14, -1, 1.5, '1', null].map(isDuelGame)).toEqual([false, true, true, true, true, false, false, false, false, false]);
    expect(DUEL_GAMES).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  });

  it('GAMES table', () => {
    expect(GAMES.map((g) => g.id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(GAMES.map((g) => g.slug)).toEqual([
      'snake',
      'reflexes',
      'pfc',
      'morpion',
      'aligne4',
      'raquettes',
      'frappe',
      'calcul',
      'memoire',
      'viseur',
      'couleurs',
      'intrus',
      'pipopipette',
      'motos',
    ]);
    expect(GAMES.map((g) => g.name)).toEqual([
      'Snake Arena',
      'Duel de réflexes',
      'Pierre-Feuille-Ciseaux',
      'Morpion',
      'Aligne 4',
      'Raquettes',
      'Frappe éclair',
      'Calcul mental',
      'Mémoire',
      'Viseur',
      'Couleurs',
      'Intrus',
      'Pipopipette',
      'Motos',
    ]);
    expect(GAMES.filter((g) => g.realtime).map((g) => g.id)).toEqual([GameId.Snake, GameId.Paddle, GameId.Tron]);
    for (const g of GAMES) expect(g.description.length).toBeGreaterThan(10);
    expect(gameBySlug('aligne4')?.id).toBe(GameId.Connect4);
    expect(gameBySlug('pile-ou-face')).toBeUndefined();
    expect(gameInfo(GameId.Aim).slug).toBe('viseur');
    expect(() => gameInfo(14 as GameId)).toThrow();
    expect(GAME_NAMES[GameId.Memory]).toBe('Mémoire');
  });

  it('error codes in spec order', () => {
    const fromAbi = ARENA_ABI.filter((x) => x.type === 'error').map((x) => (x as { name: string }).name);
    expect([...ARENA_ERRORS].sort()).toEqual(fromAbi.sort());
    for (const e of ARENA_ERRORS) expect(ARENA_ERROR_MESSAGES[e]).toBeTruthy();
    expect(arenaErrorFromText('The contract function "settle" reverted.\n\nError: BadNonce()')).toBe('BadNonce');
    expect(arenaErrorFromText('reverted with custom error InsufficientBalance()')).toBe('InsufficientBalance');
    expect(arenaErrorFromText('NotARealBadNonceError')).toBeNull();
    expect(arenaErrorFromText('blockhash not found')).toBeNull();
  });
});

describe('fees', () => {
  it('floors and bounds', () => {
    expect(feeOf(0n)).toBe(0n);
    expect(feeOf(49n)).toBe(0n);
    expect(feeOf(50n)).toBe(1n);
    expect(feeOf(99n)).toBe(1n);
    expect(feeOf(U64_MAX)).toBe((U64_MAX * 200n) / 10_000n);
    expect(() => feeOf(-1n)).toThrow();
    expect(() => feeOf(U64_MAX + 1n)).toThrow();
    expect(winPayout(1_000_000_000n)).toEqual({ fee: 20_000_000n, winnerGets: 980_000_000n });
  });
});

describe('crypto', () => {
  it('sha256 of several parts equals sha256 of the concatenation', () => {
    const a = utf8ToBytes('abc');
    const b = utf8ToBytes('def');
    expect(sha256(a, b)).toEqual(sha256(utf8ToBytes('abcdef')));
    expect(bytesToHex(sha256(a))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256().length).toBe(32);
  });

  it('fairRandom = sha256(serverSeed || creator || opponent)', () => {
    const s = new Uint8Array(32).fill(9);
    expect(fairRandom(s, 'é', 'x')).toEqual(sha256(s, utf8ToBytes('é'), utf8ToBytes('x')));
  });

  it('authMessage', () => {
    const m = authMessage('abc123');
    expect(m.endsWith('Code : abc123')).toBe(true);
    expect(m).toContain("n'autorise aucun paiement");
  });
});
