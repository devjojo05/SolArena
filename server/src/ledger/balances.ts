import { EventEmitter } from 'node:events';
import { feeOf, type GameId } from '@solarena/sdk';
import { opDeltas, opPlayers, type ChainAdapter, type Op, type QueuedOp, type SeatSnapshot, type TxEvent } from './types';

export interface PlayerState {
  chain: bigint;
  won: bigint;
  lost: bigint;
  games: number;
  exitRequestedAt: number;
  pending: bigint;
  locks: Map<string, bigint>;
  seq: number;
  known: boolean;
}

export interface AccountView {
  chain: bigint;
  projected: bigint;
  locked: bigint;
  available: bigint;
  exiting: boolean;
  stats: { won: bigint; lost: bigint; games: number };
}

export interface LedgerOptions {
  pollMs?: number;
  log?: (m: string) => void;
}

export class Ledger extends EventEmitter {
  private players = new Map<string, PlayerState>();
  private tracked = new Map<string, Op>();
  private seq = 0;
  private pollTimer: NodeJS.Timeout | null = null;
  private polling: Promise<void> | null = null;
  private readonly pollMs: number;
  private readonly log: (m: string) => void;
  private gameCounter = 0;

  constructor(
    readonly chain: ChainAdapter,
    opts: LedgerOptions = {},
  ) {
    super();
    this.pollMs = opts.pollMs ?? 3000;
    this.log = opts.log ?? ((m) => console.log(m));
    chain.on('tx', (e: TxEvent) => this.onTx(e));
    chain.on('recovered', ({ pending }: { pending: QueuedOp[] }) => {
      for (const q of pending) this.track(q.id, q.op);
      void this.poll();
    });
  }

  async start(): Promise<void> {
    await this.chain.start();
    await this.poll();
    if (this.pollMs > 0) {
      this.pollTimer = setInterval(() => void this.poll(), this.pollMs);
      this.pollTimer.unref();
    }
  }

  async stop(): Promise<void> {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
    await this.chain.stop();
  }

  private state(player: string): PlayerState {
    let p = this.players.get(player);
    if (!p) {
      p = { chain: 0n, won: 0n, lost: 0n, games: 0, exitRequestedAt: 0, pending: 0n, locks: new Map(), seq: 0, known: false };
      this.players.set(player, p);
    }
    return p;
  }

  private changed(player: string): void {
    this.emit('account', player);
  }

  account(player: string): AccountView {
    const p = this.state(player);
    const projected = p.chain + p.pending;
    const locked = this.lockedOf(p);
    return {
      chain: p.chain,
      projected,
      locked,
      available: projected - locked,
      exiting: p.exitRequestedAt !== 0,
      stats: { won: p.won, lost: p.lost, games: p.games },
    };
  }

  private lockedOf(p: PlayerState): bigint {
    let s = 0n;
    for (const v of p.locks.values()) s += v;
    return s;
  }

  available(player: string): bigint {
    return this.account(player).available;
  }

  isExiting(player: string): boolean {
    return this.state(player).exitRequestedAt !== 0;
  }

  lockOf(player: string, key: string): bigint {
    return this.state(player).locks.get(key) ?? 0n;
  }

  lock(player: string, key: string, amount: bigint): string | null {
    if (amount <= 0n) return 'Montant invalide.';
    const p = this.state(player);
    if (p.exitRequestedAt !== 0) return 'Sortie en cours : tu ne peux plus jouer avec ce solde.';
    if (p.locks.has(key)) return 'Mise déjà engagée.';
    if (this.account(player).available < amount) return 'Solde disponible insuffisant.';
    p.locks.set(key, amount);
    this.changed(player);
    return null;
  }

  setLock(player: string, key: string, amount: bigint): void {
    const p = this.state(player);
    if (amount <= 0n) p.locks.delete(key);
    else p.locks.set(key, amount);
    this.changed(player);
  }

  unlock(player: string, key: string): bigint {
    const p = this.state(player);
    const v = p.locks.get(key) ?? 0n;
    if (p.locks.delete(key)) this.changed(player);
    return v;
  }

  nextGameId(): bigint {
    this.gameCounter = (this.gameCounter + 1) % 1000;
    return BigInt(Date.now()) * 1000n + BigInt(this.gameCounter);
  }

  settle(p: { winner: string; loser: string; amount: bigint; game: GameId; gameId?: bigint }): { fee: bigint; winnerGets: bigint; id: string } {
    if (p.amount <= 0n || p.winner === p.loser) throw new Error('règlement invalide');
    const op: Op = {
      kind: 'settle',
      winner: p.winner,
      loser: p.loser,
      amount: p.amount.toString(),
      game: p.game,
      gameId: (p.gameId ?? this.nextGameId()).toString(),
    };
    const q = this.chain.submit(op);
    this.track(q.id, op);
    const fee = feeOf(p.amount);
    return { fee, winnerGets: p.amount - fee, id: q.id };
  }

  withdraw(player: string, amount: bigint): string | null {
    if (amount <= 0n) return 'Montant invalide.';
    if (this.account(player).available < amount) return 'Solde disponible insuffisant.';
    const op: Op = { kind: 'cash_out', player, amount: amount.toString() };
    const q = this.chain.submit(op);
    this.track(q.id, op);
    return null;
  }

  private track(id: string, op: Op): void {
    if (this.tracked.has(id)) return;
    this.tracked.set(id, op);
    for (const [player, d] of opDeltas(op)) {
      this.state(player).pending += d;
      this.changed(player);
    }
  }

  private onTx(e: TxEvent): void {
    const op = this.tracked.get(e.id);
    if (op && (e.status === 'confirmed' || e.status === 'failed')) {
      this.tracked.delete(e.id);
      const s = ++this.seq;
      for (const [player, d] of opDeltas(op)) {
        const p = this.state(player);
        p.pending -= d;
        if (e.status === 'confirmed') {
          p.chain += d;
          p.seq = s;
        }
        this.changed(player);
      }
      if (e.status === 'confirmed' && op.kind === 'settle') {
        const amount = BigInt(op.amount);
        const w = this.state(op.winner);
        const l = this.state(op.loser);
        w.won += amount - feeOf(amount);
        l.lost += amount;
        w.games++;
        l.games++;
      }
      if (e.status === 'failed') {
        this.log(`Transaction abandonnée (${op.kind}) : ${e.error ?? '?'} ; resynchronisation des soldes.`);
        void this.poll();
      }
    }
    this.emit('tx', opPlayers(e.op), e);
  }

  poll(): Promise<void> {
    if (this.polling) return this.polling;
    this.polling = this.doPoll().finally(() => (this.polling = null));
    return this.polling;
  }

  private async doPoll(): Promise<void> {
    const startSeq = this.seq;
    let seats: SeatSnapshot[];
    try {
      seats = await this.chain.fetchSeats();
    } catch (e) {
      this.log(`Lecture des places impossible : ${(e as Error).message}`);
      return;
    }
    this.applySeats(seats, startSeq);
  }

  applySeats(seats: SeatSnapshot[], startSeq = this.seq): void {
    const seen = new Set<string>();
    for (const s of seats) {
      seen.add(s.player);
      const p = this.state(s.player);
      if (p.seq > startSeq) continue;
      const wasExiting = p.exitRequestedAt !== 0;
      const differs =
        !p.known || p.chain !== s.balance || p.won !== s.won || p.lost !== s.lost || p.games !== s.games || p.exitRequestedAt !== s.exitRequestedAt;
      p.known = true;
      p.chain = s.balance;
      p.won = s.won;
      p.lost = s.lost;
      p.games = s.games;
      p.exitRequestedAt = s.exitRequestedAt;
      if (differs) this.changed(s.player);
      if (!wasExiting && s.exitRequestedAt !== 0) {
        this.log(`Sortie demandée par ${s.player}.`);
        this.emit('exiting', s.player);
      }
    }
    for (const [player, p] of this.players) {
      if (seen.has(player) || p.seq > startSeq || !p.known) continue;
      p.known = false;
      p.chain = 0n;
      p.exitRequestedAt = 0;
      this.changed(player);
    }
  }

  totals(): { chain: bigint; pending: bigint; locked: bigint } {
    let chain = 0n;
    let pending = 0n;
    let locked = 0n;
    for (const p of this.players.values()) {
      chain += p.chain;
      pending += p.pending;
      locked += this.lockedOf(p);
    }
    return { chain, pending, locked };
  }

  pendingCount(): number {
    return this.tracked.size;
  }
}
