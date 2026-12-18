import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { Ledger } from '../src/ledger/balances';
import { MockChain, type MockChainOptions } from '../src/ledger/mockChain';
import { FakeClock } from '../src/clock';
import { DuelManager } from '../src/games/duels/engine';

export const SOL = 1_000_000_000n;
export const quiet = () => {};

export function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'solarena-test-'));
}

export const wallet = () => privateKeyToAccount(generatePrivateKey()).address;

export async function mockLedger(opts: MockChainOptions & { dir?: string } = {}) {
  const dir = opts.dir ?? tempDir();
  const chain = new MockChain(dir, { latencyMs: 0, log: quiet, baseBackoffMs: 1, ...opts });
  const ledger = new Ledger(chain, { pollMs: 0, log: quiet });
  await ledger.start();
  return { chain, ledger, dir };
}

export async function fund(chain: MockChain, ledger: Ledger, player: string, amount: bigint): Promise<void> {
  chain.state.deposit(player, amount);
  await ledger.poll();
}

export async function flush(ledger: Ledger, timeoutMs = 3000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (ledger.pendingCount() > 0) {
    if (Date.now() > end) throw new Error('file de transactions bloquée');
    await new Promise((r) => setTimeout(r, 2));
  }
}

export async function duelSetup(stake = SOL / 10n) {
  const env = await mockLedger();
  const clock = new FakeClock();
  const duels = new DuelManager(env.ledger, { clock });
  const a = wallet();
  const b = wallet();
  await fund(env.chain, env.ledger, a, SOL);
  await fund(env.chain, env.ledger, b, SOL);
  return { ...env, clock, duels, a, b, stake };
}

export function conservation(chain: MockChain): bigint {
  let seats = 0n;
  for (const s of chain.state.seats.values()) seats += s.balance;
  return seats + chain.state.treasury + chain.state.paidOut - chain.state.deposited;
}
