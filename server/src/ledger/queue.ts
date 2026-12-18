import { EventEmitter } from 'node:events';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { SendError, type Op, type OpSender, type QueuedOp, type TxEvent } from './types';

type JournalLine = { t: 'q'; id: string; op: Op; v?: string } | { t: 's'; id: string; nonce: string } | { t: 'd'; id: string; ok: boolean };

export interface TxQueueOptions {
  baseBackoffMs?: number;
  maxBackoffMs?: number;
  log?: (m: string) => void;
  sleep?: (ms: number) => Promise<void>;
  scope?: string;
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class TxQueue extends EventEmitter {
  private queue: QueuedOp[] = [];
  private nextNonce: bigint | null = null;
  private running = false;
  private loop: Promise<void> | null = null;
  private wake: (() => void) | null = null;
  private readonly baseBackoff: number;
  private readonly maxBackoff: number;
  private readonly log: (m: string) => void;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly scope: string | undefined;
  private foreign: string[] = [];
  ready = false;

  constructor(
    private readonly sender: OpSender,
    private readonly journalPath: string,
    opts: TxQueueOptions = {},
  ) {
    super();
    this.baseBackoff = opts.baseBackoffMs ?? 500;
    this.maxBackoff = opts.maxBackoffMs ?? 30_000;
    this.log = opts.log ?? ((m) => console.log(m));
    this.sleep = opts.sleep ?? realSleep;
    this.scope = opts.scope;
  }

  async recover(): Promise<{ applied: QueuedOp[]; pending: QueuedOp[] }> {
    const entries = new Map<string, QueuedOp & { done?: boolean }>();
    const foreign = new Map<string, { lines: string[]; done: boolean }>();
    if (existsSync(this.journalPath)) {
      for (const line of readFileSync(this.journalPath, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        let j: JournalLine;
        try {
          j = JSON.parse(line) as JournalLine;
        } catch {
          continue;
        }
        const f = foreign.get(j.id);
        if (f || (j.t === 'q' && j.v !== undefined && j.v !== this.scope)) {
          const entry = f ?? { lines: [], done: false };
          entry.lines.push(line);
          if (j.t === 'd') entry.done = true;
          foreign.set(j.id, entry);
          continue;
        }
        if (j.t === 'q') entries.set(j.id, { id: j.id, op: j.op });
        else if (j.t === 's') {
          const e = entries.get(j.id);
          if (e) e.nonce = j.nonce;
        } else {
          const e = entries.get(j.id);
          if (e) e.done = true;
        }
      }
    }
    const next = await this.retryForever(() => this.sender.fetchNextNonce(), 'lecture du nonce du coffre');
    this.nextNonce = next;
    const applied: QueuedOp[] = [];
    const pending: QueuedOp[] = [];
    for (const e of entries.values()) {
      if (e.done) continue;
      if (e.nonce !== undefined && BigInt(e.nonce) < next) applied.push({ id: e.id, op: e.op, nonce: e.nonce });
      else pending.push({ id: e.id, op: e.op });
    }
    for (const q of this.queue) if (!entries.has(q.id)) pending.push(q);
    this.foreign = [...foreign.values()].filter((f) => !f.done).flatMap((f) => f.lines);
    if (this.foreign.length) this.log(`Journal : opérations d'un autre coffre conservées sans être rejouées.`);
    this.queue = pending;
    this.compact();
    if (applied.length || pending.length)
      this.log(`Journal : ${applied.length} opération(s) déjà appliquée(s), ${pending.length} à renvoyer (nonce du coffre = ${next}).`);
    this.ready = true;
    return { applied, pending };
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.loop = this.run();
  }

  async stop(timeoutMs = 10_000): Promise<void> {
    this.running = false;
    this.wake?.();
    if (this.loop) await Promise.race([this.loop, realSleep(timeoutMs)]);
  }

  enqueue(op: Op): QueuedOp {
    const q: QueuedOp = { id: randomBytes(8).toString('hex'), op };
    this.write({ t: 'q', id: q.id, op, v: this.scope });
    this.queue.push(q);
    this.emitTx({ id: q.id, op, status: 'queued' });
    this.wake?.();
    return q;
  }

  pending(): QueuedOp[] {
    return this.queue.slice();
  }

  trackedNonce(): bigint | null {
    return this.nextNonce;
  }

  private emitTx(e: TxEvent): void {
    this.emit('tx', e);
  }

  private write(line: JournalLine): void {
    mkdirSync(dirname(this.journalPath), { recursive: true });
    appendFileSync(this.journalPath, JSON.stringify(line) + '\n');
  }

  private compact(): void {
    mkdirSync(dirname(this.journalPath), { recursive: true });
    const tmp = this.journalPath + '.tmp';
    const lines = [...this.foreign, ...this.queue.map((q) => JSON.stringify({ t: 'q', id: q.id, op: q.op, v: this.scope }))];
    writeFileSync(tmp, lines.map((l) => l + '\n').join(''));
    renameSync(tmp, this.journalPath);
  }

  private async retryForever<T>(fn: () => Promise<T>, what: string): Promise<T> {
    let delay = this.baseBackoff;
    for (;;) {
      try {
        return await fn();
      } catch (e) {
        this.log(`Échec (${what}) : ${(e as Error).message} ; nouvel essai dans ${delay} ms`);
        await this.sleep(delay);
        delay = Math.min(this.maxBackoff, delay * 2);
      }
    }
  }

  private async run(): Promise<void> {
    while (this.running) {
      const head = this.queue[0];
      if (!head) {
        await new Promise<void>((r) => (this.wake = r));
        this.wake = null;
        continue;
      }
      await this.process(head);
    }
  }

  private finish(q: QueuedOp, ok: boolean, signature?: string, error?: string): void {
    this.write({ t: 'd', id: q.id, ok });
    if (this.queue[0] === q) this.queue.shift();
    this.emitTx({ id: q.id, op: q.op, status: ok ? 'confirmed' : 'failed', signature, error });
  }

  private async process(q: QueuedOp): Promise<void> {
    if (this.nextNonce === null) this.nextNonce = await this.retryForever(() => this.sender.fetchNextNonce(), 'lecture du nonce');
    if (q.nonce === undefined) {
      q.nonce = this.nextNonce.toString();
      this.write({ t: 's', id: q.id, nonce: q.nonce });
    }
    const nonce = BigInt(q.nonce);
    let delay = this.baseBackoff;
    let lastSig: string | undefined;
    for (;;) {
      try {
        const sig = await this.sender.send(q.op, nonce, (s) => {
          lastSig = s;
          this.emitTx({ id: q.id, op: q.op, status: 'sent', signature: s });
        });
        this.nextNonce = nonce + 1n;
        this.finish(q, true, sig);
        return;
      } catch (e) {
        const err = e instanceof SendError ? e : new SendError((e as Error).message ?? String(e), false);
        lastSig = err.signature ?? lastSig;
        let next: bigint;
        try {
          if (err.permanent) await this.sender.settled?.(nonce);
          next = await this.sender.fetchNextNonce();
        } catch (e2) {
          this.log(`Nonce illisible après un échec : ${(e2 as Error).message}`);
          await this.sleep(delay);
          delay = Math.min(this.maxBackoff, delay * 2);
          continue;
        }
        if (next > nonce) {
          this.nextNonce = next;
          this.finish(q, true, lastSig);
          return;
        }
        if (next < nonce) {
          this.log(`Le coffre indique le nonce ${next} alors que ${nonce} est attendu (RPC en retard ?) : nouvel essai dans ${delay} ms`);
          await this.sleep(delay);
          delay = Math.min(this.maxBackoff, delay * 2);
          if (!this.running) return;
          continue;
        }
        if (err.permanent) {
          this.log(`Opération abandonnée (${q.op.kind}, nonce ${nonce}) : ${err.code ?? err.message}`);
          this.nextNonce = next;
          this.finish(q, false, lastSig, err.code ?? err.message);
          return;
        }
        this.log(`Envoi échoué (${q.op.kind}, nonce ${nonce}) : ${err.message} ; nouvel essai dans ${delay} ms`);
        await this.sleep(delay);
        delay = Math.min(this.maxBackoff, delay * 2);
        if (!this.running) return;
      }
    }
  }
}
