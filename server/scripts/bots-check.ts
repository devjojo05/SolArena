import { DUEL_GAMES, GAME_NAMES, GameId, colorsAnswer, type DuelStateMessage } from '@solarena/sdk';
import { connect, newWallet } from './client';

const URL = process.env.BOTS_URL ?? `ws://localhost:${process.env.PORT ?? 8787}`;
const STAKE = 10_000_000n;
const GAMES: GameId[] = process.env.GAMES ? process.env.GAMES.split(',').map((g) => Number(g) as GameId) : [...DUEL_GAMES];

async function playOne(game: GameId): Promise<string> {
  const w = newWallet();
  const c = await connect(URL);
  await c.auth(w);
  c.send({ t: 'faucet' });
  await c.wait('account', (m) => BigInt(m.available) >= STAKE, 10_000);
  c.send({ t: 'duel_create', game, stake: STAKE.toString(), clientSeed: 'humain', private: false });
  const open = await c.wait('duel_state', (m) => m.status === 'open', 10_000);
  const start = Date.now();
  await c.wait('duel_state', (m) => m.id === open.id && m.status === 'playing', 20_000);
  const joinedAfter = ((Date.now() - start) / 1000).toFixed(1);
  const done = new Set<string>();
  const once = (k: string, delay: number, action: Record<string, unknown>) => {
    if (done.has(k)) return;
    done.add(k);
    setTimeout(() => c.send({ t: 'duel_action', id: open.id, action }), delay);
  };
  let typed = 0;
  for (;;) {
    const s = (await c.wait('duel_state', (m) => m.id === open.id, 150_000)) as DuelStateMessage;
    if (s.status === 'finished') {
      c.close();
      const who = s.result?.winner === null ? 'égalité' : s.result?.winner === w.pubkey ? 'humain gagne' : 'bot gagne';
      return `${GAME_NAMES[game]} : bot arrivé en ${joinedAfter} s, ${who} (${s.result?.detail})`;
    }
    const d = s.data as any;
    if (!d) continue;
    switch (s.game) {
      case GameId.Reaction:
        if (d.phase === 'go') once(`r${d.round}`, 700, { kind: 'click', ms: 650 });
        break;
      case GameId.Rps:
        if (d.phase === 'pick' && !d.played.creator) once(`p${d.round}`, 300, { kind: 'rps', choice: 0 });
        break;
      case GameId.TicTacToe:
        if (d.phase === 'play' && d.turn === 'creator') once(`t${d.board.join('')}`, 200, { kind: 'ttt', cell: d.board.indexOf(0) });
        break;
      case GameId.Connect4:
        if (d.phase === 'play' && d.turn === 'creator') once(`c${d.board.join('')}`, 200, { kind: 'c4', col: [0, 1, 2, 3, 4, 5, 6].find((col) => d.board[col] === 0) });
        break;
      case GameId.Paddle:
        once('p', 0, { kind: 'paddle', y: 0.5 });
        break;
      case GameId.Typing:
        if (d.sentence && typed < d.sentence.length) {
          typed = Math.min(d.sentence.length, typed + 1);
          once(`y${typed}`, 400, { kind: 'type', text: d.sentence.slice(0, typed) });
        }
        break;
      case GameId.Math:
        break;
      case GameId.Memory:
        if (d.phase === 'play' && d.turn === 'creator' && d.flipped.length < 2) {
          const hidden = d.cards.map((_: unknown, i: number) => i).filter((i: number) => d.matchedBy[i] === 0 && !d.flipped.includes(i));
          if (hidden.length) once(`f${s.deadline}|${d.flipped.join(',')}|${d.matchedBy.join('')}`, 300, { kind: 'flip', card: hidden[0] });
        }
        break;
      case GameId.Aim: {
        const t = d.targets?.creator[0];
        if (t) once(`a${d.index.creator}`, 1500, { kind: 'aim', x: t.x, y: t.y, target: d.index.creator });
        break;
      }
      case GameId.Colors:
        if (d.question) once(`k${d.index}`, 3000, { kind: 'color', choice: colorsAnswer(d.question), q: d.index });
        break;
      case GameId.OddOne:
        if (d.grid) once(`o${d.round}`, 4000, { kind: 'odd', cell: d.grid.cell, round: d.round });
        break;
      case GameId.Boxes:
        if (d.phase === 'play' && d.turn === 'creator') once(`b${d.lines.join('')}`, 200, { kind: 'line', line: d.lines.indexOf(0) });
        break;
      case GameId.Tron:
        break;
    }
  }
}

const results = await Promise.allSettled(GAMES.map((g) => playOne(g)));
let failed = 0;
results.forEach((r, i) => {
  if (r.status === 'fulfilled') console.log(`  ✓ ${r.value}`);
  else {
    failed++;
    console.log(`  ✗ ${GAME_NAMES[GAMES[i]!]} : ${(r.reason as Error).message}`);
  }
});
process.exit(failed ? 1 : 0);
