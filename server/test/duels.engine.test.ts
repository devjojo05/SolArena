import { describe, expect, it } from 'vitest';
import { DUEL_RECONNECT_MS, GameId, verifyServerSeed } from '@solarena/sdk';
import { DuelManager } from '../src/games/duels/engine';
import { FakeClock } from '../src/clock';
import { SOL, duelSetup, flush, fund, mockLedger, wallet } from './helpers';
import { expectWinner, playTicTacToe, startDuel } from './duelHelpers';

describe('duel engine', () => {
  it('create locks, cancel unlocks, lobby lists public challenges only', async () => {
    const { duels, ledger, a, stake } = await duelSetup();
    const pub = duels.create(a, GameId.TicTacToe, stake, 's', false);
    const priv = duels.create(a, GameId.Math, stake, 's', true);
    expect(ledger.account(a).locked).toBe(stake * 2n);
    expect(duels.lobby().map((c) => c.id)).toEqual([pub.id]);
    expect(duels.lobby()[0]!.serverSeedHash).toBe(pub.serverSeedHash);
    expect(duels.stateOf(pub).data).toBeNull();
    duels.cancel(a, pub.id);
    duels.cancel(a, priv.id);
    expect(ledger.account(a).locked).toBe(0n);
    expect(duels.lobby()).toEqual([]);
  });

  it('refuses stakes above available, own challenge, double join, too small stake', async () => {
    const { duels, a, b, stake } = await duelSetup();
    expect(() => duels.create(a, GameId.Rps, 2n * SOL, 's', false)).toThrow(/insuffisant/);
    expect(() => duels.create(a, GameId.Rps, 10n, 's', false)).toThrow(/minimum/);
    const d = duels.create(a, GameId.Rps, stake, 's', false);
    expect(() => duels.join(a, d.id, 's')).toThrow(/propre/);
    duels.join(b, d.id, 's');
    expect(() => duels.join(wallet(), d.id, 's')).toThrow(/plus disponible/);
    expect(() => duels.cancel(a, d.id)).toThrow();
  });

  it('a player away for 30 s forfeits; coming back in time cancels the forfeit', async () => {
    const s = await startDuel(GameId.Typing);
    s.duels.playerDisconnected(s.a);
    expect(s.state().away?.creator).toBe(s.clock.now() + DUEL_RECONNECT_MS);
    s.clock.advance(10_000);
    s.duels.playerConnected(s.a);
    s.clock.advance(25_000);
    expect(s.d.status).toBe('playing');
    s.duels.playerDisconnected(s.b);
    s.clock.advance(DUEL_RECONNECT_MS);
    expect(s.d.result!.detail).toMatch(/déconnexion/);
    await expectWinner(s, 'a');
  });

  it('an exit request forfeits running duels and cancels open challenges', async () => {
    const s = await startDuel(GameId.Memory);
    const open = s.duels.create(s.a, GameId.Aim, s.stake, 'x', false);
    s.chain.state.requestExit(s.a, 5);
    await s.ledger.poll();
    expect(open.status).toBe('cancelled');
    expect(s.d.result!.detail).toMatch(/sortie/);
    await expectWinner(s, 'b');
  });

  it('rematch: offer then accept starts a new duel with the same stake and swapped roles', async () => {
    const s = await startDuel(GameId.TicTacToe);
    playTicTacToe(s);
    expect(s.d.status).toBe('finished');
    expect(s.duels.rematch(s.b, s.d.id)).toBeNull();
    expect(s.state().rematch).toEqual({ offeredBy: 'opponent' });
    const n = s.duels.rematch(s.a, s.d.id)!;
    expect(n.status).toBe('playing');
    expect(n.creator).toBe(s.b);
    expect(n.opponent).toBe(s.a);
    expect(n.stake).toBe(s.stake);
    expect(s.state().rematch?.nextId).toBe(n.id);
    expect(s.ledger.account(s.a).locked).toBe(s.stake);
    expect(() => s.duels.rematch(s.a, s.d.id)).toThrow(/déjà/);
  });

  it('server seed is committed before and revealed after the game', async () => {
    const s = await startDuel(GameId.TicTacToe);
    const hash = s.state().serverSeedHash;
    expect(s.state().result).toBeUndefined();
    playTicTacToe(s);
    const res = s.state().result!;
    expect(verifyServerSeed(res.serverSeed, hash)).toBe(true);
    expect(res.creatorSeed).toBe('graine-a');
    expect(res.opponentSeed).toBe('graine-b');
  });

  it('players that are offline when the duel starts get the 30 s grace', async () => {
    const env = await mockLedger();
    const clock = new FakeClock();
    const online = new Set<string>();
    const duels = new DuelManager(env.ledger, { clock, isOnline: (p) => online.has(p) });
    const a = wallet();
    const b = wallet();
    await fund(env.chain, env.ledger, a, SOL);
    await fund(env.chain, env.ledger, b, SOL);
    online.add(b);
    const d = duels.create(a, GameId.Rps, SOL / 10n, '', false);
    duels.join(b, d.id, '');
    clock.advance(DUEL_RECONNECT_MS);
    expect(d.result?.winner).toBe(b);
    await flush(env.ledger);
  });
});
