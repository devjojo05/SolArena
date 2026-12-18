import { afterEach, describe, expect, it } from 'vitest';
import { TREASURY, type TicTacToeData } from '@solarena/sdk';
import { DuelManager } from '../src/games/duels/engine';
import { SnakeArena } from '../src/games/snake/arena';
import { GameServer } from '../src/net/server';
import { verifyAuth } from '../src/net/auth';
import { connect, newWallet, signChallenge, type WsClient } from '../scripts/client';
import { SOL, mockLedger, quiet } from './helpers';

let cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const f of cleanup.reverse()) await f();
  cleanup = [];
});

async function startServer() {
  const env = await mockLedger();
  let server: GameServer | null = null;
  const duels = new DuelManager(env.ledger, { isOnline: (p) => server?.isOnline(p) ?? false });
  const snake = new SnakeArena(env.ledger, { foodTarget: 10 });
  server = new GameServer({ ledger: env.ledger, duels, snake, log: quiet });
  const port = await server.listen(0, '127.0.0.1');
  const clients: WsClient[] = [];
  const open = async () => {
    const c = await connect(`ws://127.0.0.1:${port}`);
    clients.push(c);
    return c;
  };
  cleanup.push(async () => {
    for (const c of clients) c.close();
    duels.shutdown();
    await server!.close();
    await env.ledger.stop();
  });
  return { ...env, server, duels, port, open };
}

describe('auth', () => {
  it('verifies Ethereum signatures (personal_sign) of the challenge', async () => {
    const w = newWallet();
    const sig = await signChallenge(w, 'abc');
    expect(await verifyAuth('abc', w.pubkey, sig)).toBe(true);
    expect(await verifyAuth('abc', w.pubkey.toLowerCase(), sig)).toBe(true);
    expect(await verifyAuth('abd', w.pubkey, sig)).toBe(false);
    expect(await verifyAuth('abc', newWallet().pubkey, sig)).toBe(false);
    expect(await verifyAuth('abc', 'pas-une-cle', sig)).toBe(false);
    expect(await verifyAuth('abc', w.pubkey, '0x1234')).toBe(false);
  });

  it('hello → auth → authed + account; challenges are single-use', async () => {
    const { open, chain } = await startServer();
    const c = await open();
    const hello = await c.wait('hello');
    expect(hello).toMatchObject({ mode: 'mock', network: 'mock', treasury: TREASURY, feeBps: 200, vault: chain.vault });
    expect(hello.challenge).toMatch(/^[0-9a-f]{64}$/);
    const w = newWallet();
    const good = await signChallenge(w, hello.challenge);
    c.send({ t: 'auth', address: w.pubkey, signature: await signChallenge(newWallet(), hello.challenge) });
    expect((await c.wait('error')).code).toBe('auth_failed');
    const hello2 = await c.wait('hello');
    expect(hello2.challenge).not.toBe(hello.challenge);
    c.send({ t: 'auth', address: w.pubkey, signature: good });
    expect((await c.wait('error')).code).toBe('auth_failed');
    const hello3 = await c.wait('hello');
    c.send({ t: 'auth', address: w.pubkey, signature: await signChallenge(w, hello3.challenge) });
    expect((await c.wait('authed')).address).toBe(w.pubkey);
    expect(await c.wait('account')).toMatchObject({ chain: '0', available: '0', exiting: false });
  });

  it('one session per wallet: the newest replaces the oldest', async () => {
    const { open } = await startServer();
    const w = newWallet();
    const c1 = await open();
    await c1.auth(w);
    const c2 = await open();
    await c2.auth(w);
    expect((await c1.wait('error')).code).toBe('replaced');
    expect((await c1.closed).code).toBe(4000);
  });

  it('protected messages need auth; invalid and oversized messages are rejected', async () => {
    const { open } = await startServer();
    const c = await open();
    await c.wait('hello');
    c.send({ t: 'duel_create', game: 3, stake: '1000000', clientSeed: 'x', private: false });
    expect((await c.wait('error')).code).toBe('auth_required');
    c.send({ t: 'duel_create', game: 0, stake: '1000000', clientSeed: 'x', private: false });
    expect((await c.wait('error')).code).toBe('bad_message');
    c.sendRaw('x'.repeat(5000));
    expect((await c.closed).code).toBe(1009);
  });

  it('GET /health answers {ok, mode, vault}', async () => {
    const { port, chain } = await startServer();
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    expect(await res.json()).toMatchObject({ ok: true, mode: 'mock', vault: chain.vault });
  });

  it('faucet, lobby broadcast, duel_state pushes to players and watchers', async () => {
    const { open } = await startServer();
    const wa = newWallet();
    const wb = newWallet();
    const a = await open();
    const b = await open();
    const watcher = await open();
    await a.auth(wa);
    await b.auth(wb);
    for (const c of [a, b]) {
      c.send({ t: 'faucet' });
      await c.wait('account', (m) => m.chain === SOL.toString());
    }
    watcher.send({ t: 'lobby_subscribe' });
    await watcher.wait('lobby');
    a.send({ t: 'duel_create', game: 3, stake: '100000000', clientSeed: 'a', private: false });
    const created = await a.wait('duel_state', (m) => m.status === 'open');
    const lobby = await watcher.wait('lobby', (m) => m.challenges.length === 1);
    expect(lobby.challenges[0]).toMatchObject({ id: created.id, game: 3, stake: '100000000', creator: wa.pubkey });
    watcher.send({ t: 'duel_watch', id: created.id });
    await watcher.wait('duel_state', (m) => m.id === created.id);
    b.send({ t: 'duel_join', id: created.id, clientSeed: 'b' });
    const started = await b.wait('duel_state', (m) => m.status === 'playing' && (m.data as TicTacToeData | null)?.phase === 'play');
    const creatorFirst = (started.data as TicTacToeData).first === 'creator';
    const [p1, p2] = creatorFirst ? [a, b] : [b, a];
    let played = 0;
    for (const [c, cell] of [[p1, 0], [p2, 3], [p1, 1], [p2, 4], [p1, 2]] as const) {
      c.send({ t: 'duel_action', id: created.id, action: { kind: 'ttt', cell } });
      played++;
      await c.wait('duel_state', (m) => m.status === 'finished' || (m.data as TicTacToeData | null)?.board.filter((x) => x !== 0).length === played);
    }
    const fin = await watcher.wait('duel_state', (m) => m.status === 'finished');
    expect(fin.result?.winner).toBe(creatorFirst ? wa.pubkey : wb.pubkey);
    await p1.wait('tx', (m) => m.op === 'settle' && m.status === 'confirmed');
    await p2.wait('account', (m) => m.chain === (SOL - 100_000_000n).toString());
  });
});
