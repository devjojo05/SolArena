import { EventEmitter } from 'node:events';
import { join } from 'node:path';
import { TxQueue, type TxQueueOptions } from './queue';
import type { ChainAdapter, Op, OpSender, QueuedOp, SeatSnapshot, TxEvent } from './types';

export abstract class BaseChain extends EventEmitter implements ChainAdapter {
  abstract readonly mode: 'evm' | 'mock';
  abstract readonly network: string;
  abstract readonly chainId: number;
  abstract readonly vault: string;
  abstract readonly referee: string;
  protected queue: TxQueue;
  recoveredApplied: QueuedOp[] = [];

  constructor(sender: OpSender, dataDir: string, journalName: string, opts: TxQueueOptions = {}) {
    super();
    this.queue = new TxQueue(sender, join(dataDir, journalName), opts);
    this.queue.on('tx', (e: TxEvent) => this.emit('tx', e));
  }

  protected async startQueue(): Promise<void> {
    const { applied, pending } = await this.queue.recover();
    this.recoveredApplied = applied;
    this.emit('recovered', { applied, pending });
    this.queue.start();
  }

  abstract start(): Promise<void>;
  abstract fetchSeats(): Promise<SeatSnapshot[]>;

  async stop(): Promise<void> {
    await this.queue.stop();
  }

  submit(op: Op): QueuedOp {
    return this.queue.enqueue(op);
  }

  pendingOps(): QueuedOp[] {
    return this.queue.pending();
  }
}
