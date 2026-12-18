import { expect } from 'vitest';
import { COIN_FLIP_MS, fairRandom, feeOf, firstPlayer, type DuelAction, type DuelGame } from '@solarena/sdk';
import { SOL, duelSetup, flush } from './helpers';

export async function startDuel(game: DuelGame) {
  const env = await duelSetup();
  const { duels, a, b, stake } = env;
  const d = duels.create(a, game, stake, 'graine-a', false);
  duels.join(b, d.id, 'graine-b');
  const r = fairRandom(d.serverSeed, 'graine-a', 'graine-b');
  const state = () => duels.stateOf(d);
  const act = (who: 'a' | 'b', action: DuelAction) => duels.action(who === 'a' ? a : b, d.id, action);
  return { ...env, d, r, state, act };
}

export type Started = Awaited<ReturnType<typeof startDuel>>;

export async function expectWinner(s: Started, who: 'a' | 'b'): Promise<void> {
  expect(s.d.status).toBe('finished');
  const winner = who === 'a' ? s.a : s.b;
  const loser = who === 'a' ? s.b : s.a;
  expect(s.d.result!.winner).toBe(winner);
  expect(s.d.result!.amount).toBe(s.stake.toString());
  expect(s.d.result!.fee).toBe(feeOf(s.stake).toString());
  await flush(s.ledger);
  expect(s.chain.state.seats.get(winner)!.balance).toBe(SOL + s.stake - feeOf(s.stake));
  expect(s.chain.state.seats.get(loser)!.balance).toBe(SOL - s.stake);
  expect(s.ledger.account(winner)).toMatchObject({ locked: 0n, projected: SOL + (s.stake * 98n) / 100n });
  expect(s.ledger.account(loser)).toMatchObject({ locked: 0n, projected: SOL - s.stake });
}

export async function expectDraw(s: Started): Promise<void> {
  expect(s.d.status).toBe('finished');
  expect(s.d.result!.winner).toBeNull();
  expect(s.d.result!.amount).toBe('0');
  await flush(s.ledger);
  expect(s.chain.state.nextNonce).toBe(0n);
  for (const p of [s.a, s.b]) expect(s.ledger.account(p)).toMatchObject({ locked: 0n, available: SOL });
}

export function playTicTacToe(s: Started): 'a' | 'b' {
  s.clock.advance(COIN_FLIP_MS);
  const [p1, p2] = firstPlayer(s.r) === 'creator' ? (['a', 'b'] as const) : (['b', 'a'] as const);
  for (const [w, c] of [[p1, 0], [p2, 3], [p1, 1], [p2, 4], [p1, 2]] as const) s.act(w, { kind: 'ttt', cell: c });
  return p1;
}
