import type { EventEmitter } from 'node:events';
import type { GameId, TxStatus } from '@solarena/sdk';
import { feeOf } from '@solarena/sdk';

export type Op =
  | { kind: 'settle'; winner: string; loser: string; amount: string; game: GameId; gameId: string }
  | { kind: 'cash_out'; player: string; amount: string };

export interface QueuedOp {
  id: string;
  op: Op;
  nonce?: string;
}

export interface TxEvent {
  id: string;
  op: Op;
  status: TxStatus;
  signature?: string;
  error?: string;
}

export interface SeatSnapshot {
  player: string;
  balance: bigint;
  won: bigint;
  lost: bigint;
  games: number;
  exitRequestedAt: number;
}

export class SendError extends Error {
  constructor(
    message: string,
    readonly permanent: boolean,
    readonly code?: string,
    readonly signature?: string,
  ) {
    super(message);
  }
}

export interface OpSender {
  fetchNextNonce(): Promise<bigint>;
  send(op: Op, nonce: bigint, onSent: (signature: string) => void): Promise<string>;
  settled?(nonce: bigint): Promise<void>;
}

export interface ChainAdapter extends EventEmitter {
  readonly mode: 'evm' | 'mock';
  readonly network: string;
  readonly chainId: number;
  readonly vault: string;
  readonly referee: string;
  start(): Promise<void>;
  stop(): Promise<void>;
  submit(op: Op): QueuedOp;
  pendingOps(): QueuedOp[];
  fetchSeats(): Promise<SeatSnapshot[]>;
  faucet?(player: string): Promise<void>;
}

export function opDeltas(op: Op): [string, bigint][] {
  if (op.kind === 'cash_out') return [[op.player, -BigInt(op.amount)]];
  const amount = BigInt(op.amount);
  return [
    [op.loser, -amount],
    [op.winner, amount - feeOf(amount)],
  ];
}

export function opPlayers(op: Op): string[] {
  return op.kind === 'cash_out' ? [op.player] : [op.winner, op.loser];
}
