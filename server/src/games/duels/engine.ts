import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import {
  DUEL_RECONNECT_MS,
  GAME_NAMES,
  bytesToHex,
  fairRandom,
  formatAvax,
  newServerSeed,
  serverSeedHash,
  type DuelAction,
  type DuelGame,
  type DuelResult,
  type DuelRole,
  type DuelStateMessage,
  type DuelStatus,
  type LobbyChallenge,
} from '@solarena/sdk';
import { systemClock, type Clock, type TimerHandle } from '../../clock';
import type { Ledger } from '../../ledger/balances';
import { MODULES } from './modules';
import { UserError, other, type DuelGameModule, type GameCtx, type ModuleFactory } from './types';

export const MIN_STAKE = 1_000_000n;
export const MAX_OPEN_PER_PLAYER = 3;
export const REMATCH_OFFER_MS = 60_000;
export const FINISHED_TTL_MS = 10 * 60_000;

export interface Duel {
  id: string;
  game: DuelGame;
  stake: bigint;
  creator: string;
  opponent: string | null;
  status: DuelStatus;
  private: boolean;
  serverSeed: Uint8Array;
  serverSeedHash: string;
  creatorSeed: string;
  opponentSeed: string;
  createdAt: number;
  gameId: bigint;
  module: DuelGameModule | null;
  result?: DuelResult;
  rematch: { offeredBy: DuelRole | null; nextId?: string };
  away: { creator: number | null; opponent: number | null };
  watchers: Set<string>;
  timers: Set<TimerHandle>;
  awayTimers: { creator?: TimerHandle; opponent?: TimerHandle };
  rematchTimer?: TimerHandle;
}

export interface DuelManagerOptions {
  clock?: Clock;
  minStake?: bigint;
  modules?: Partial<Record<DuelGame, ModuleFactory>>;
  isOnline?: (player: string) => boolean;
  log?: (m: string) => void;
}

const lockKey = (id: string) => `duel:${id}`;

export class DuelManager extends EventEmitter {
  readonly duels = new Map<string, Duel>();
  private readonly clock: Clock;
  private readonly minStake: bigint;
  private readonly modules: Record<DuelGame, ModuleFactory>;
  private readonly isOnline: (p: string) => boolean;
  private readonly log: (m: string) => void;

  constructor(
    private readonly ledger: Ledger,
    opts: DuelManagerOptions = {},
  ) {
    super();
    this.clock = opts.clock ?? systemClock;
    this.minStake = opts.minStake ?? MIN_STAKE;
    this.modules = { ...MODULES, ...opts.modules };
    this.isOnline = opts.isOnline ?? (() => true);
    this.log = opts.log ?? (() => {});
    ledger.on('exiting', (p: string) => this.onExiting(p));
  }

  get(id: string): Duel | undefined {
    return this.duels.get(id);
  }

  private newId(): string {
    let id: string;
    do id = randomBytes(9).toString('base64url');
    while (this.duels.has(id));
    return id;
  }

  private changed(d: Duel, lobby = false): void {
    this.emit('state', d);
    if (lobby) this.emit('lobby');
  }

  private makeDuel(game: DuelGame, stake: bigint, creator: string, priv: boolean, creatorSeed: string): Duel {
    const serverSeed = newServerSeed();
    return {
      id: this.newId(),
      game,
      stake,
      creator,
      opponent: null,
      status: 'open',
      private: priv,
      serverSeed,
      serverSeedHash: serverSeedHash(serverSeed),
      creatorSeed,
      opponentSeed: '',
      createdAt: this.clock.now(),
      gameId: this.ledger.nextGameId(),
      module: null,
      rematch: { offeredBy: null },
      away: { creator: null, opponent: null },
      watchers: new Set(),
      timers: new Set(),
      awayTimers: {},
    };
  }

  create(player: string, game: DuelGame, stake: bigint, clientSeed: string, priv: boolean): Duel {
    if (stake < this.minStake) throw new UserError(`Mise minimum : ${formatAvax(this.minStake)}.`);
    const open = [...this.duels.values()].filter((d) => d.creator === player && d.status === 'open').length;
    if (open >= MAX_OPEN_PER_PLAYER) throw new UserError(`Tu as déjà ${MAX_OPEN_PER_PLAYER} défis ouverts.`);
    const d = this.makeDuel(game, stake, player, priv, clientSeed);
    const err = this.ledger.lock(player, lockKey(d.id), stake);
    if (err) throw new UserError(err);
    this.duels.set(d.id, d);
    this.log(`Défi ${d.id} créé : ${GAME_NAMES[game]}, ${formatAvax(stake)}`);
    this.changed(d, !priv);
    return d;
  }

  cancel(player: string, id: string, reason = 'cancel'): Duel {
    const d = this.duels.get(id);
    if (!d) throw new UserError('Défi introuvable.');
    if (d.creator !== player) throw new UserError("Seul le créateur peut annuler ce défi.");
    if (d.status !== 'open') throw new UserError('Ce défi ne peut plus être annulé.');
    d.status = 'cancelled';
    d.awayTimers.creator?.cancel();
    this.ledger.unlock(d.creator, lockKey(d.id));
    this.log(`Défi ${d.id} annulé (${reason})`);
    this.scheduleGc(d);
    this.changed(d, !d.private);
    return d;
  }

  join(player: string, id: string, clientSeed: string): Duel {
    const d = this.duels.get(id);
    if (!d) throw new UserError('Défi introuvable.');
    if (d.status !== 'open') throw new UserError("Ce défi n'est plus disponible.");
    if (d.creator === player) throw new UserError('Tu ne peux pas accepter ton propre défi.');
    const err = this.ledger.lock(player, lockKey(d.id), d.stake);
    if (err) throw new UserError(err);
    d.opponent = player;
    d.opponentSeed = clientSeed;
    this.begin(d);
    this.emit('lobby');
    return d;
  }

  watch(id: string): Duel {
    const d = this.duels.get(id);
    if (!d) throw new UserError('Défi introuvable.');
    return d;
  }

  private begin(d: Duel): void {
    d.status = 'playing';
    d.awayTimers.creator?.cancel();
    d.away = { creator: null, opponent: null };
    const r = fairRandom(d.serverSeed, d.creatorSeed, d.opponentSeed);
    const ctx: GameCtx = {
      r,
      now: () => this.clock.now(),
      schedule: (ms, fn) => {
        const h = this.clock.setTimeout(() => {
          d.timers.delete(h);
          if (d.status === 'playing') fn();
        }, ms);
        d.timers.add(h);
        return {
          cancel: () => {
            h.cancel();
            d.timers.delete(h);
          },
        };
      },
      finish: (winner, detail) => this.finish(d, winner, detail),
      update: () => {
        if (d.status === 'playing') this.changed(d);
      },
      notify: (role, message) => {
        const p = role === 'creator' ? d.creator : d.opponent;
        if (p) this.emit('notify', p, message);
      },
    };
    d.module = this.modules[d.game](ctx);
    this.log(`Duel ${d.id} commencé : ${d.creator} contre ${d.opponent}`);
    for (const role of ['creator', 'opponent'] as const) {
      const p = role === 'creator' ? d.creator : d.opponent!;
      if (!this.isOnline(p)) this.markAway(d, role);
    }
    d.module.start();
    if (d.status === 'playing') this.changed(d);
  }

  action(player: string, id: string, action: DuelAction): void {
    const d = this.duels.get(id);
    if (!d) throw new UserError('Défi introuvable.');
    const role = this.roleOf(d, player);
    if (!role) throw new UserError("Tu ne joues pas ce duel.");
    if (d.status !== 'playing' || !d.module) return;
    d.module.action(role, action);
  }

  roleOf(d: Duel, player: string): DuelRole | null {
    if (d.creator === player) return 'creator';
    if (d.opponent === player) return 'opponent';
    return null;
  }

  private finish(d: Duel, winnerRole: DuelRole | null, detail: string): void {
    if (d.status !== 'playing') return;
    d.status = 'finished';
    for (const t of d.timers) t.cancel();
    d.timers.clear();
    d.awayTimers.creator?.cancel();
    d.awayTimers.opponent?.cancel();
    const opponent = d.opponent!;
    this.ledger.unlock(d.creator, lockKey(d.id));
    this.ledger.unlock(opponent, lockKey(d.id));
    let fee = 0n;
    let amount = 0n;
    let winner: string | null = null;
    if (winnerRole) {
      winner = winnerRole === 'creator' ? d.creator : opponent;
      const loser = winnerRole === 'creator' ? opponent : d.creator;
      amount = d.stake;
      fee = this.ledger.settle({ winner, loser, amount, game: d.game, gameId: d.gameId }).fee;
    }
    d.result = {
      winner,
      amount: amount.toString(),
      fee: fee.toString(),
      serverSeed: bytesToHex(d.serverSeed),
      creatorSeed: d.creatorSeed,
      opponentSeed: d.opponentSeed,
      detail,
    };
    this.log(`Duel ${d.id} terminé : ${winner ?? 'égalité'} (${detail})`);
    this.scheduleGc(d);
    this.changed(d);
  }

  forfeit(player: string, id: string, detail: string): void {
    const d = this.duels.get(id);
    if (!d || d.status !== 'playing') return;
    const role = this.roleOf(d, player);
    if (role) this.finish(d, other(role), detail);
  }

  rematch(player: string, id: string): Duel | null {
    const d = this.duels.get(id);
    if (!d) throw new UserError('Défi introuvable.');
    const role = this.roleOf(d, player);
    if (!role || !d.opponent) throw new UserError("Tu ne joues pas ce duel.");
    if (d.status !== 'finished') throw new UserError("La partie n'est pas terminée.");
    if (d.rematch.nextId) throw new UserError('La revanche a déjà commencé.');
    if (d.rematch.offeredBy === null || d.rematch.offeredBy === role) {
      if (this.ledger.isExiting(player)) throw new UserError('Sortie en cours : tu ne peux plus jouer avec ce solde.');
      if (this.ledger.available(player) < d.stake) throw new UserError('Solde disponible insuffisant.');
      d.rematch.offeredBy = role;
      d.rematchTimer?.cancel();
      d.rematchTimer = this.clock.setTimeout(() => {
        if (!d.rematch.nextId) {
          d.rematch.offeredBy = null;
          this.changed(d);
        }
      }, REMATCH_OFFER_MS);
      this.changed(d);
      return null;
    }
    const n = this.makeDuel(d.game, d.stake, d.opponent, d.private, d.opponentSeed);
    n.opponent = d.creator;
    n.opponentSeed = d.creatorSeed;
    const e1 = this.ledger.lock(n.creator, lockKey(n.id), n.stake);
    if (e1) throw new UserError(n.creator === player ? e1 : "Ton adversaire n'a plus assez de solde disponible.");
    const e2 = this.ledger.lock(n.opponent, lockKey(n.id), n.stake);
    if (e2) {
      this.ledger.unlock(n.creator, lockKey(n.id));
      throw new UserError(n.opponent === player ? e2 : "Ton adversaire n'a plus assez de solde disponible.");
    }
    d.rematchTimer?.cancel();
    d.rematch.nextId = n.id;
    for (const w of d.watchers) n.watchers.add(w);
    this.duels.set(n.id, n);
    this.changed(d);
    this.begin(n);
    return n;
  }

  private markAway(d: Duel, role: DuelRole): void {
    if (d.away[role] !== null) return;
    d.away[role] = this.clock.now();
    const player = role === 'creator' ? d.creator : d.opponent!;
    d.awayTimers[role] = this.clock.setTimeout(() => {
      if (d.away[role] === null) return;
      if (d.status === 'playing') this.finish(d, other(role), 'Abandon (déconnexion)');
      else if (d.status === 'open' && role === 'creator') this.cancel(player, d.id, 'créateur déconnecté');
    }, DUEL_RECONNECT_MS);
  }

  playerDisconnected(player: string): void {
    for (const d of this.duels.values()) {
      const role = this.roleOf(d, player);
      if (!role) continue;
      if (d.status === 'playing' || (d.status === 'open' && role === 'creator')) {
        this.markAway(d, role);
        this.changed(d);
      }
    }
  }

  playerConnected(player: string): Duel[] {
    const active: Duel[] = [];
    for (const d of this.duels.values()) {
      const role = this.roleOf(d, player);
      if (!role) continue;
      if (d.away[role] !== null) {
        d.away[role] = null;
        d.awayTimers[role]?.cancel();
        delete d.awayTimers[role];
        this.changed(d);
      }
      if (d.status === 'open' || d.status === 'playing' || d.status === 'finished') active.push(d);
    }
    return active;
  }

  onExiting(player: string): void {
    for (const d of [...this.duels.values()]) {
      const role = this.roleOf(d, player);
      if (!role) continue;
      if (d.status === 'open' && role === 'creator') this.cancel(player, d.id, 'sortie demandée');
      else if (d.status === 'playing') this.finish(d, other(role), 'Abandon (sortie du coffre demandée)');
    }
  }

  private scheduleGc(d: Duel): void {
    this.clock.setTimeout(() => {
      if (d.status === 'finished' || d.status === 'cancelled') {
        d.rematchTimer?.cancel();
        this.duels.delete(d.id);
      }
    }, FINISHED_TTL_MS);
  }

  lobby(): LobbyChallenge[] {
    const out: LobbyChallenge[] = [];
    for (const d of this.duels.values()) {
      if (d.status !== 'open' || d.private) continue;
      out.push({ id: d.id, game: d.game, stake: d.stake.toString(), creator: d.creator, createdAt: d.createdAt, serverSeedHash: d.serverSeedHash });
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }

  stateOf(d: Duel): DuelStateMessage {
    const m = {
      t: 'duel_state',
      id: d.id,
      game: d.game,
      stake: d.stake.toString(),
      creator: d.creator,
      opponent: d.opponent,
      status: d.status,
      private: d.private,
      serverSeedHash: d.serverSeedHash,
      deadline: d.status === 'playing' && d.module ? d.module.deadline() : null,
      data: d.module ? d.module.data() : null,
    } as DuelStateMessage;
    if (d.result) m.result = { ...d.result };
    if (d.status === 'finished') m.rematch = { ...d.rematch };
    if (d.away.creator !== null || d.away.opponent !== null)
      m.away = {
        creator: d.away.creator === null ? null : d.away.creator + DUEL_RECONNECT_MS,
        opponent: d.away.opponent === null ? null : d.away.opponent + DUEL_RECONNECT_MS,
      };
    return m;
  }

  participants(d: Duel): string[] {
    return d.opponent ? [d.creator, d.opponent] : [d.creator];
  }

  playing(): number {
    let n = 0;
    for (const d of this.duels.values()) if (d.status === 'playing') n++;
    return n;
  }

  shutdown(): void {
    for (const d of this.duels.values()) {
      for (const t of d.timers) t.cancel();
      d.awayTimers.creator?.cancel();
      d.awayTimers.opponent?.cancel();
      d.rematchTimer?.cancel();
    }
  }
}
