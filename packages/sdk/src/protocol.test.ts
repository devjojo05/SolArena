import { describe, expect, it } from 'vitest';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { DUEL_ACTION_KIND, DUEL_GAMES, GameId, duelRoleOf, parseClientMessage, type ClientMessage, type ServerMessage } from './index';

const pubkey = privateKeyToAccount(generatePrivateKey()).address;
const signature = `0x${'7'.repeat(130)}`;
const P = (v: unknown) => parseClientMessage(JSON.stringify(v));
const act = (action: unknown) => P({ t: 'duel_action', id: 'abc', action });

describe('parseClientMessage accepts', () => {
  const ok: ClientMessage[] = [
    { t: 'auth', address: pubkey, signature },
    { t: 'refresh' },
    { t: 'withdraw', amount: '1000000' },
    { t: 'withdraw', amount: '18446744073709551615' },
    { t: 'faucet' },
    { t: 'lobby_subscribe' },
    { t: 'duel_create', game: GameId.Reaction, stake: '1000000', clientSeed: 'abc', private: false },
    { t: 'duel_create', game: GameId.Aim, stake: '5', clientSeed: '', private: true },
    { t: 'duel_create', game: GameId.Connect4, stake: '5', clientSeed: 'x'.repeat(64), private: false },
    { t: 'duel_cancel', id: 'd-1_A' },
    { t: 'duel_join', id: 'abc', clientSeed: 'graine é 🐍' },
    { t: 'duel_watch', id: 'abc' },
    { t: 'duel_rematch', id: 'abc' },
    { t: 'duel_action', id: 'abc', action: { kind: 'click' } },
    { t: 'duel_action', id: 'abc', action: { kind: 'rps', choice: 2 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'rps', choice: 0 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'ttt', cell: 0 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'ttt', cell: 8 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'c4', col: 0 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'c4', col: 6 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'paddle', y: 0 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'paddle', y: 1 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'paddle', y: 0.4321 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'type', text: '' } },
    { t: 'duel_action', id: 'abc', action: { kind: 'type', text: "Le chat dort, l'été." } },
    { t: 'duel_action', id: 'abc', action: { kind: 'type', text: 'a'.repeat(300) } },
    { t: 'duel_action', id: 'abc', action: { kind: 'math', answer: 42 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'math', answer: -7 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'math', answer: Number.MAX_SAFE_INTEGER } },
    { t: 'duel_action', id: 'abc', action: { kind: 'flip', card: 0 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'flip', card: 23 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'aim', x: 0, y: 1, target: 0 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'aim', x: 0.5, y: 0.25, target: 14 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'aim', x: 0.5, y: 0.25, target: 999 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'click', ms: 0 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'click', ms: 245 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'color', choice: 0, q: 0 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'color', choice: 3, q: 14 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'odd', cell: 0, round: 0 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'odd', cell: 63, round: 9 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'line', line: 0 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'line', line: 39 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'dir', dir: 0 } },
    { t: 'duel_action', id: 'abc', action: { kind: 'dir', dir: 3 } },
    { t: 'snake_join', stake: '1000000' },
    { t: 'snake_input', angle: -3.14, boost: true },
    { t: 'snake_input', angle: 0, boost: false },
    { t: 'snake_leave' },
    { t: 'snake_spectate' },
  ];
  for (const m of ok) it(JSON.stringify(m).slice(0, 90), () => expect(P(m)).toEqual(m));

  it('every duel game has an action kind', () => {
    expect(DUEL_GAMES.map((g) => DUEL_ACTION_KIND[g])).toEqual(['click', 'rps', 'ttt', 'c4', 'paddle', 'type', 'math', 'flip', 'aim', 'color', 'odd', 'line', 'dir']);
  });

  it('private defaults to false and unknown fields are stripped', () => {
    expect(P({ t: 'duel_create', game: 2, stake: '1', clientSeed: 'a' })).toEqual({ t: 'duel_create', game: 2, stake: '1', clientSeed: 'a', private: false });
    expect(P({ t: 'refresh', extra: 1 })).toEqual({ t: 'refresh' });
    expect(P({ t: 'duel_action', id: 'a', action: { kind: 'click', x: 1 }, y: 2 })).toEqual({ t: 'duel_action', id: 'a', action: { kind: 'click' } });
    expect(act({ kind: 'click', ms: -1 })).toEqual({ t: 'duel_action', id: 'abc', action: { kind: 'click' } });
    expect(act({ kind: 'click', ms: 12.5 })).toEqual({ t: 'duel_action', id: 'abc', action: { kind: 'click' } });
    expect(act({ kind: 'click', ms: '200' })).toEqual({ t: 'duel_action', id: 'abc', action: { kind: 'click' } });
    expect(P({ t: 'duel_watch', id: 'a', clientSeed: 'x' })).toEqual({ t: 'duel_watch', id: 'a' });
  });
});

describe('parseClientMessage rejects', () => {
  const bad: [string, unknown][] = [
    ['array', [{ t: 'refresh' }]],
    ['null', null],
    ['number', 5],
    ['no t', {}],
    ['unknown t', { t: 'hack' }],
    ['auth short address', { t: 'auth', address: '0xabc', signature }],
    ['auth address not hex', { t: 'auth', address: pubkey.slice(0, -1) + 'g', signature }],
    ['auth address without 0x', { t: 'auth', address: pubkey.slice(2), signature }],
    ['auth address as signature', { t: 'auth', address: pubkey, signature: pubkey }],
    ['auth short signature', { t: 'auth', address: pubkey, signature: signature.slice(0, -2) }],
    ['auth address as number', { t: 'auth', address: 1, signature }],
    ['auth old solana format', { t: 'auth', pubkey: '4sYNFdfzo8gYe9RDyTGUnBmkSmPxHLtybSXb14H9Crxa', signature }],
    ['withdraw zero', { t: 'withdraw', amount: '0' }],
    ['withdraw leading zero', { t: 'withdraw', amount: '01' }],
    ['withdraw negative', { t: 'withdraw', amount: '-1' }],
    ['withdraw decimal', { t: 'withdraw', amount: '1.5' }],
    ['withdraw number', { t: 'withdraw', amount: 1000 }],
    ['withdraw 21 digits', { t: 'withdraw', amount: '100000000000000000000' }],
    ['withdraw > u64', { t: 'withdraw', amount: '18446744073709551616' }],
    ['withdraw exponent', { t: 'withdraw', amount: '1e9' }],
    ['withdraw spaces', { t: 'withdraw', amount: ' 1' }],
    ['create snake game', { t: 'duel_create', game: GameId.Snake, stake: '1', clientSeed: '' }],
    ['create game 14', { t: 'duel_create', game: 14, stake: '1', clientSeed: '' }],
    ['create game string', { t: 'duel_create', game: '1', stake: '1', clientSeed: '' }],
    ['create game float', { t: 'duel_create', game: 1.5, stake: '1', clientSeed: '' }],
    ['create stake zero', { t: 'duel_create', game: 1, stake: '0', clientSeed: '' }],
    ['create private string', { t: 'duel_create', game: 1, stake: '1', clientSeed: '', private: 'true' }],
    ['create private null', { t: 'duel_create', game: 1, stake: '1', clientSeed: '', private: null }],
    ['create seed too long', { t: 'duel_create', game: 1, stake: '1', clientSeed: 'x'.repeat(65) }],
    ['create seed missing', { t: 'duel_create', game: 1, stake: '1' }],
    ['create seed lone surrogate', { t: 'duel_create', game: 1, stake: '1', clientSeed: 'a\ud800' }],
    ['cancel empty id', { t: 'duel_cancel', id: '' }],
    ['cancel id too long', { t: 'duel_cancel', id: 'a'.repeat(65) }],
    ['cancel id weird chars', { t: 'duel_cancel', id: '../x' }],
    ['cancel id number', { t: 'duel_cancel', id: 3 }],
    ['watch missing id', { t: 'duel_watch' }],
    ['rematch bad id', { t: 'duel_rematch', id: 'a b' }],
    ['join seed number', { t: 'duel_join', id: 'a', clientSeed: 5 }],
    ['action missing', { t: 'duel_action', id: 'a' }],
    ['action bad id', { t: 'duel_action', id: '', action: { kind: 'click' } }],
    ['action array', { t: 'duel_action', id: 'a', action: [] }],
    ['action unknown kind', { t: 'duel_action', id: 'a', action: { kind: 'win' } }],
    ['removed coin flip kind', { t: 'duel_action', id: 'a', action: { kind: 'coin' } }],
  ];
  for (const [name, v] of bad) it(name, () => expect(P(v)).toBeNull());

  const badActions: [string, unknown][] = [
    ['rps 3', { kind: 'rps', choice: 3 }],
    ['rps -1', { kind: 'rps', choice: -1 }],
    ['rps float', { kind: 'rps', choice: 0.5 }],
    ['rps string', { kind: 'rps', choice: '1' }],
    ['ttt 9', { kind: 'ttt', cell: 9 }],
    ['ttt -1', { kind: 'ttt', cell: -1 }],
    ['ttt float', { kind: 'ttt', cell: 1.5 }],
    ['c4 7', { kind: 'c4', col: 7 }],
    ['c4 -1', { kind: 'c4', col: -1 }],
    ['c4 string', { kind: 'c4', col: '3' }],
    ['paddle > 1', { kind: 'paddle', y: 1.01 }],
    ['paddle < 0', { kind: 'paddle', y: -0.01 }],
    ['paddle string', { kind: 'paddle', y: '0.5' }],
    ['paddle missing', { kind: 'paddle' }],
    ['type too long', { kind: 'type', text: 'a'.repeat(301) }],
    ['type number', { kind: 'type', text: 5 }],
    ['type lone surrogate', { kind: 'type', text: 'a\udc00' }],
    ['math float', { kind: 'math', answer: 1.5 }],
    ['math string', { kind: 'math', answer: '42' }],
    ['math unsafe', { kind: 'math', answer: 2 ** 53 }],
    ['flip 24', { kind: 'flip', card: 24 }],
    ['flip -1', { kind: 'flip', card: -1 }],
    ['aim x > 1', { kind: 'aim', x: 1.5, y: 0.5, target: 0 }],
    ['aim y < 0', { kind: 'aim', x: 0.5, y: -0.1, target: 0 }],
    ['aim target 1000', { kind: 'aim', x: 0.5, y: 0.5, target: 1000 }],
    ['color 4', { kind: 'color', choice: 4, q: 0 }],
    ['color q 15', { kind: 'color', choice: 0, q: 15 }],
    ['color missing q', { kind: 'color', choice: 0 }],
    ['odd cell 64', { kind: 'odd', cell: 64, round: 0 }],
    ['odd round 10', { kind: 'odd', cell: 0, round: 10 }],
    ['odd missing round', { kind: 'odd', cell: 3 }],
    ['line 40', { kind: 'line', line: 40 }],
    ['line -1', { kind: 'line', line: -1 }],
    ['line string', { kind: 'line', line: '2' }],
    ['dir 4', { kind: 'dir', dir: 4 }],
    ['dir float', { kind: 'dir', dir: 1.5 }],
    ['dir missing', { kind: 'dir' }],
    ['aim target float', { kind: 'aim', x: 0.5, y: 0.5, target: 0.5 }],
    ['aim missing target', { kind: 'aim', x: 0.5, y: 0.5 }],
  ];
  for (const [name, a] of badActions) it(`action ${name}`, () => expect(act(a)).toBeNull());

  it('snake messages', () => {
    expect(P({ t: 'snake_join', stake: '0' })).toBeNull();
    expect(P({ t: 'snake_join' })).toBeNull();
    expect(P({ t: 'snake_input', angle: '1', boost: false })).toBeNull();
    expect(P({ t: 'snake_input', angle: null, boost: false })).toBeNull();
    expect(P({ t: 'snake_input', angle: 1, boost: 1 })).toBeNull();
  });

  it('malformed or oversized raw input', () => {
    expect(parseClientMessage('')).toBeNull();
    expect(parseClientMessage('{')).toBeNull();
    expect(parseClientMessage('{"t":"snake_input","angle":1e999,"boost":true}')).toBeNull();
    expect(parseClientMessage('{"t":"snake_input","angle":NaN,"boost":true}')).toBeNull();
    expect(parseClientMessage('{"t":"duel_action","id":"a","action":{"kind":"paddle","y":1e999}}')).toBeNull();
    expect(parseClientMessage(JSON.stringify({ t: 'refresh', pad: 'x'.repeat(5000) }))).toBeNull();
    expect(parseClientMessage(undefined as unknown as string)).toBeNull();
  });
});

describe('ServerMessage types', () => {
  const base = { t: 'duel_state' as const, stake: '1', creator: pubkey, opponent: pubkey, private: false, serverSeedHash: '00', deadline: 1 };
  const score = { creator: 1, opponent: 0 };
  it('duel_state data is typed per game', () => {
    const msgs: ServerMessage[] = [
      { ...base, id: 'o', game: GameId.Reaction, opponent: null, status: 'open', private: true, data: null },
      { ...base, id: 'a', game: GameId.Reaction, status: 'playing', data: { round: 2, score, phase: 'go' } },
      {
        ...base,
        id: 'b',
        game: GameId.Rps,
        status: 'finished',
        deadline: null,
        data: { round: 3, score: { creator: 2, opponent: 1 }, phase: 'reveal', played: { creator: true, opponent: true }, lastChoices: { creator: 1, opponent: 0 } },
        result: { winner: pubkey, amount: '1', fee: '0', serverSeed: '00', creatorSeed: '', opponentSeed: '', detail: 'Feuille bat Pierre' },
        rematch: { offeredBy: 'opponent' },
      },
      { ...base, id: 'c', game: GameId.TicTacToe, status: 'playing', data: { board: [0, 0, 0, 0, 0, 0, 0, 0, 0], turn: 'creator', phase: 'coin', first: 'creator' } },
      { ...base, id: 'd', game: GameId.Connect4, status: 'playing', data: { board: new Array<number>(42).fill(0), turn: 'opponent', phase: 'play', first: 'opponent', lastMove: { col: 3, row: 5 } } },
      {
        ...base,
        id: 'e',
        game: GameId.Paddle,
        status: 'playing',
        data: { score, ball: { x: 0.8, y: 0.5, vx: 1, vy: 0 }, paddles: { creator: 0.5, opponent: 0.5 } },
        away: { creator: null, opponent: 1_700_000_030_000 },
      },
      { ...base, id: 'f', game: GameId.Typing, status: 'playing', data: { sentence: 'abc', progress: { creator: 1, opponent: 2 } } },
      { ...base, id: 'g', game: GameId.Math, status: 'playing', data: { index: 0, question: '2 + 2', score, lockedUntil: { creator: 0, opponent: 5 } } },
      {
        ...base,
        id: 'h',
        game: GameId.Memory,
        status: 'playing',
        data: { cards: new Array<number | null>(24).fill(null), matchedBy: new Array<0>(24).fill(0), turn: 'creator', score, flipped: [3], phase: 'play', first: 'creator' },
      },
      {
        ...base,
        id: 'i',
        game: GameId.Aim,
        status: 'playing',
        data: { started: true, score, misses: score, index: { creator: 4, opponent: 2 }, targets: { creator: [{ x: 0.5, y: 0.5, r: 0.05 }], opponent: [] } },
      },
      { ...base, id: 'j', game: GameId.Colors, status: 'playing', data: { index: 2, question: { word: 0, ink: 1, order: [3, 2, 1, 0], rule: 'ink' }, score } },
      { ...base, id: 'k', game: GameId.OddOne, status: 'playing', data: { round: 1, grid: { size: 5, base: 0, odd: 3, cell: 7, ink: 2, flip: false, small: false }, score } },
      {
        ...base,
        id: 'l',
        game: GameId.Boxes,
        status: 'playing',
        data: { lines: new Array<number>(40).fill(0), boxes: new Array<number>(16).fill(0), turn: 'creator', score, phase: 'play', first: 'creator' },
      },
      {
        ...base,
        id: 'm',
        game: GameId.Tron,
        status: 'playing',
        data: { round: 0, score, phase: 'run', tick: 5, paths: { creator: [[8, 10], [13, 10]], opponent: [[39, 21], [34, 21]] }, dirs: { creator: 1, opponent: 3 } },
      },
      { t: 'tx', op: 'settle', status: 'confirmed', amount: '1', game: GameId.Snake, signature: 'sig' },
      { t: 'error', message: 'Solde insuffisant' },
    ];
    expect(msgs).toHaveLength(16);
  });

  it('duelRoleOf', () => {
    const other = privateKeyToAccount(generatePrivateKey()).address;
    expect(duelRoleOf({ creator: pubkey, opponent: other }, pubkey)).toBe('creator');
    expect(duelRoleOf({ creator: pubkey, opponent: other }, other)).toBe('opponent');
    expect(duelRoleOf({ creator: pubkey, opponent: null }, other)).toBeNull();
    expect(duelRoleOf({ creator: pubkey, opponent: null }, null)).toBeNull();
  });
});
