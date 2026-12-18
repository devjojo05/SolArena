import { describe, expect, it } from 'vitest';
import { GameId, feeOf } from '@solarena/sdk';
import { SOL, conservation, flush, fund, mockLedger, wallet } from './helpers';

describe('balances (mock)', () => {
  it('chain / projected / locked / available', async () => {
    const { chain, ledger } = await mockLedger();
    const a = wallet();
    const b = wallet();
    await fund(chain, ledger, a, SOL);
    await fund(chain, ledger, b, SOL);
    expect(ledger.account(a)).toMatchObject({ chain: SOL, projected: SOL, locked: 0n, available: SOL, exiting: false });
    expect(ledger.lock(a, 'x', SOL / 2n)).toBeNull();
    expect(ledger.account(a).available).toBe(SOL / 2n);
    expect(ledger.lock(a, 'y', SOL)).toMatch(/insuffisant/);
    expect(ledger.withdraw(a, SOL)).toMatch(/insuffisant/);
    expect(ledger.unlock(a, 'x')).toBe(SOL / 2n);
    const amount = SOL / 4n;
    ledger.settle({ winner: a, loser: b, amount, game: GameId.TicTacToe });
    const fee = feeOf(amount);
    expect(ledger.account(a).projected).toBe(SOL + amount - fee);
    expect(ledger.account(b).projected).toBe(SOL - amount);
    expect(ledger.account(a).chain).toBe(SOL);
    await flush(ledger);
    expect(ledger.account(a)).toMatchObject({ chain: SOL + amount - fee, projected: SOL + amount - fee });
    expect(ledger.account(b).chain).toBe(SOL - amount);
    expect(ledger.account(a).stats).toEqual({ won: amount - fee, lost: 0n, games: 1 });
    expect(chain.state.treasury).toBe(fee);
    expect(conservation(chain)).toBe(0n);
  });

  it('money is conserved across many settles and withdrawals (fees included)', async () => {
    const { chain, ledger } = await mockLedger();
    const players = Array.from({ length: 6 }, wallet);
    for (const p of players) await fund(chain, ledger, p, SOL);
    let seed = 7;
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % n);
    let fees = 0n;
    for (let i = 0; i < 200; i++) {
      const w = players[rnd(6)]!;
      const l = players[rnd(6)]!;
      if (w === l) continue;
      const amount = BigInt(1 + rnd(5_000_000));
      if (ledger.available(l) < amount) continue;
      fees += ledger.settle({ winner: w, loser: l, amount, game: GameId.Math }).fee;
      if (i % 17 === 0 && ledger.available(w) > 1000n) expect(ledger.withdraw(w, 1000n)).toBeNull();
      for (const p of players) expect(ledger.account(p).available).toBeGreaterThanOrEqual(0n);
    }
    await flush(ledger);
    await ledger.poll();
    expect(chain.state.treasury).toBe(fees);
    expect(conservation(chain)).toBe(0n);
    let sum = 0n;
    for (const p of players) {
      const acc = ledger.account(p);
      expect(acc.projected).toBe(acc.chain);
      expect(acc.chain).toBe(chain.state.seats.get(p)!.balance);
      sum += acc.chain;
    }
    expect(sum).toBe(chain.state.totalBalance);
  });

  it('a settle that fails for good is dropped and balances are reconciled', async () => {
    const { chain, ledger } = await mockLedger({ latencyMs: 20 });
    const a = wallet();
    const b = wallet();
    await fund(chain, ledger, a, SOL);
    await fund(chain, ledger, b, SOL);
    const events: string[] = [];
    ledger.on('tx', (_p: string[], e: { status: string }) => events.push(e.status));
    ledger.settle({ winner: a, loser: b, amount: SOL / 2n, game: GameId.Rps });
    chain.state.requestExit(b, 1);
    chain.state.forceExit(b, 1000);
    await flush(ledger);
    await ledger.poll();
    expect(events).toContain('failed');
    expect(ledger.account(a)).toMatchObject({ chain: SOL, projected: SOL });
    expect(ledger.account(b)).toMatchObject({ chain: 0n, projected: 0n });
    expect(conservation(chain)).toBe(0n);
  });

  it('detects exit requests', async () => {
    const { chain, ledger } = await mockLedger();
    const a = wallet();
    await fund(chain, ledger, a, SOL);
    const seen: string[] = [];
    ledger.on('exiting', (p: string) => seen.push(p));
    chain.state.requestExit(a, 100);
    await ledger.poll();
    expect(seen).toEqual([a]);
    expect(ledger.account(a).exiting).toBe(true);
    expect(ledger.lock(a, 'k', 1n)).toMatch(/Sortie/);
    expect(ledger.withdraw(a, SOL)).toBeNull();
    await flush(ledger);
    await ledger.poll();
    expect(ledger.account(a)).toMatchObject({ chain: 0n, exiting: false });
  });
});
