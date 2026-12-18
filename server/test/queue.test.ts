import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GameId, feeOf } from '@solarena/sdk';
import { MockVault } from '../src/ledger/mockVault';
import { MockChain } from '../src/ledger/mockChain';
import { MOCK_REFEREE } from '../src/ledger/mockChain';
import type { Op } from '../src/ledger/types';
import { SOL, conservation, flush, mockLedger, quiet, tempDir, wallet } from './helpers';

const settleOp = (winner: string, loser: string, amount: bigint): Op => ({
  kind: 'settle',
  winner,
  loser,
  amount: amount.toString(),
  game: GameId.Memory,
  gameId: '1',
});

describe('on-chain queue', () => {
  it('a tx that landed but whose answer was lost is counted exactly once', async () => {
    let calls = 0;
    const { chain, ledger } = await mockLedger({ fault: () => (calls++ === 0 ? 'fail-after' : undefined) });
    const a = wallet();
    const b = wallet();
    chain.state.deposit(a, SOL);
    chain.state.deposit(b, SOL);
    await ledger.poll();
    ledger.settle({ winner: a, loser: b, amount: SOL / 10n, game: GameId.Math });
    ledger.settle({ winner: b, loser: a, amount: SOL / 20n, game: GameId.Math });
    await flush(ledger);
    expect(chain.state.nextNonce).toBe(2n);
    expect(chain.state.seats.get(b)!.balance).toBe(SOL - SOL / 10n + SOL / 20n - feeOf(SOL / 20n));
    expect(conservation(chain)).toBe(0n);
  });

  it('transient failures are retried with the same nonce', async () => {
    let calls = 0;
    const { chain, ledger } = await mockLedger({ fault: () => (calls++ < 3 ? 'fail-before' : undefined) });
    const a = wallet();
    const b = wallet();
    chain.state.deposit(a, SOL);
    chain.state.deposit(b, SOL);
    await ledger.poll();
    ledger.settle({ winner: a, loser: b, amount: SOL / 10n, game: GameId.Math });
    await flush(ledger);
    expect(calls).toBe(4);
    expect(chain.state.nextNonce).toBe(1n);
  });

  it('restart: journal items below vault.next_nonce are not re-sent, the others are (exactly once)', async () => {
    const dir = tempDir();
    const vault = new MockVault(MOCK_REFEREE);
    const a = wallet();
    const b = wallet();
    vault.deposit(a, SOL);
    vault.deposit(b, SOL);
    const opA = settleOp(a, b, SOL / 10n);
    const opB = settleOp(b, a, SOL / 4n);
    vault.settle(0n, SOL / 10n, a, b);
    const journal = join(dir, 'journal-mock.jsonl');
    writeFileSync(
      journal,
      [
        { t: 'q', id: 'A', op: opA },
        { t: 's', id: 'A', nonce: '0' },
        { t: 'q', id: 'B', op: opB },
      ]
        .map((l) => JSON.stringify(l))
        .join('\n') + '\n',
    );
    const { chain, ledger } = await mockLedger({ dir, vault, keepJournal: true });
    expect(chain.recoveredApplied.map((q) => q.id)).toEqual(['A']);
    await flush(ledger);
    expect(vault.nextNonce).toBe(2n);
    expect(vault.seats.get(a)!.balance).toBe(SOL + SOL / 10n - feeOf(SOL / 10n) - SOL / 4n);
    expect(vault.seats.get(b)!.balance).toBe(SOL - SOL / 10n + SOL / 4n - feeOf(SOL / 4n));
    expect(readFileSync(journal, 'utf8')).not.toContain('"id":"A"');
  });

  it('restart: an op sent but never applied is re-sent once', async () => {
    const dir = tempDir();
    const vault = new MockVault(MOCK_REFEREE);
    const a = wallet();
    const b = wallet();
    vault.deposit(a, SOL);
    vault.deposit(b, SOL);
    const hang = () => new Promise<void>(() => {});
    const first = new MockChain(dir, { vault, latencyMs: 0, keepJournal: true, log: quiet, sleep: hang, fault: () => 'fail-before' });
    await first.start();
    first.submit(settleOp(a, b, SOL / 10n));
    first.submit({ kind: 'cash_out', player: b, amount: (SOL / 2n).toString() });
    await new Promise((r) => setTimeout(r, 20));
    expect(vault.nextNonce).toBe(0n);
    const { ledger } = await mockLedger({ dir, vault, keepJournal: true });
    expect(ledger.account(a).projected).toBe(SOL + SOL / 10n - feeOf(SOL / 10n));
    expect(ledger.account(b).projected).toBe(SOL - SOL / 10n - SOL / 2n);
    await flush(ledger);
    expect(vault.nextNonce).toBe(2n);
    expect(vault.seats.get(b)!.balance).toBe(SOL - SOL / 10n - SOL / 2n);
    expect(vault.paidOut).toBe(SOL / 2n);
    expect(ledger.account(b)).toMatchObject({ chain: SOL - SOL / 10n - SOL / 2n, projected: SOL - SOL / 10n - SOL / 2n });
  });
});

describe('journal scope', () => {
  it('entries written for another vault are kept but never replayed', async () => {
    const dir = tempDir();
    const vault = new MockVault(MOCK_REFEREE);
    const a = wallet();
    const b = wallet();
    vault.deposit(a, SOL);
    vault.deposit(b, SOL);
    const journal = join(dir, 'journal-mock.jsonl');
    const other = JSON.stringify({ t: 'q', id: 'X', op: settleOp(a, b, SOL / 10n), v: 'AutreCoffre' });
    const otherDone = [
      JSON.stringify({ t: 'q', id: 'Y', op: settleOp(a, b, SOL / 10n), v: 'AutreCoffre' }),
      JSON.stringify({ t: 'd', id: 'Y', ok: true }),
    ];
    writeFileSync(journal, [other, ...otherDone].join('\n') + '\n');
    const { ledger } = await mockLedger({ dir, vault, keepJournal: true });
    await flush(ledger);
    expect(vault.nextNonce).toBe(0n);
    expect(ledger.account(a).projected).toBe(SOL);
    const content = readFileSync(journal, 'utf8');
    expect(content).toContain('"id":"X"');
    expect(content).not.toContain('"id":"Y"');
  });
});
