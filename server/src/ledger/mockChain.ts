import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { bytesToHex, getAddress, keccak256, toBytes } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { UNITS_PER_AVAX } from '@solarena/sdk';
import { BaseChain } from './baseChain';
import { MockVault, ProgramError } from './mockVault';
import { SendError, type Op, type OpSender, type SeatSnapshot } from './types';
import type { TxQueueOptions } from './queue';

export type MockFault = 'fail-before' | 'fail-after' | undefined;

export interface MockChainOptions extends TxQueueOptions {
  latencyMs?: number;
  vault?: MockVault;
  journalName?: string;
  fault?: (op: Op, nonce: bigint) => MockFault;
  vaultId?: bigint;
  keepJournal?: boolean;
}

export const MOCK_REFEREE = privateKeyToAccount(keccak256(toBytes('solarena-mock-referee'))).address;

export function mockVaultAddress(id = 1n): string {
  return getAddress(bytesToHex(toBytes(keccak256(toBytes(`solarena-mock-vault:${id}`))).slice(12)));
}

let sigCounter = 0;
const fakeSig = () => `mock-${Date.now().toString(36)}-${(sigCounter++).toString(36)}`;
const wait = (ms: number) => (ms > 0 ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve());

class MockSender implements OpSender {
  constructor(
    private readonly vault: MockVault,
    private readonly latency: number,
    private readonly fault?: (op: Op, nonce: bigint) => MockFault,
  ) {}

  async fetchNextNonce(): Promise<bigint> {
    return this.vault.nextNonce;
  }

  async send(op: Op, nonce: bigint, onSent: (s: string) => void): Promise<string> {
    const sig = fakeSig();
    onSent(sig);
    await wait(this.latency);
    const f = this.fault?.(op, nonce);
    if (f === 'fail-before') throw new SendError('délai dépassé (simulé)', false, undefined, sig);
    try {
      if (op.kind === 'settle') this.vault.settle(nonce, BigInt(op.amount), op.winner, op.loser);
      else this.vault.cashOut(nonce, op.player, BigInt(op.amount));
    } catch (e) {
      if (e instanceof ProgramError) throw new SendError(e.code, e.code !== 'BadNonce', e.code, sig);
      throw e;
    }
    if (f === 'fail-after') throw new SendError('réponse perdue (simulée)', false, undefined, sig);
    return sig;
  }
}

export class MockChain extends BaseChain {
  readonly mode = 'mock' as const;
  readonly network = 'mock';
  readonly chainId = 0;
  readonly vault: string;
  readonly referee: string;
  readonly state: MockVault;
  private readonly keepJournal: boolean;
  private readonly journalPath: string;

  constructor(dataDir: string, opts: MockChainOptions = {}) {
    const vault = opts.vault ?? new MockVault(MOCK_REFEREE);
    super(new MockSender(vault, opts.latencyMs ?? 250, opts.fault), dataDir, opts.journalName ?? 'journal-mock.jsonl', { scope: 'mock', ...opts });
    this.state = vault;
    this.keepJournal = opts.keepJournal ?? false;
    this.journalPath = join(dataDir, opts.journalName ?? 'journal-mock.jsonl');
    this.referee = MOCK_REFEREE;
    this.vault = mockVaultAddress(opts.vaultId ?? 1n);
  }

  async start(): Promise<void> {
    if (!this.keepJournal) rmSync(this.journalPath, { force: true });
    await this.startQueue();
  }

  async fetchSeats(): Promise<SeatSnapshot[]> {
    return [...this.state.seats.values()].map((s) => ({
      player: s.player,
      balance: s.balance,
      won: s.won,
      lost: s.lost,
      games: s.games,
      exitRequestedAt: s.exitRequestedAt,
    }));
  }

  async faucet(player: string): Promise<void> {
    this.state.deposit(player, UNITS_PER_AVAX);
  }
}
