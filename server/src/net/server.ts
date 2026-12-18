import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { randomBytes } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import {
  FEE_BPS,
  MAX_CLIENT_MESSAGE_BYTES,
  TREASURY,
  encodeMessage,
  parseClientMessage,
  type ClientMessage,
  type ServerMessage,
} from '@solarena/sdk';
import type { Ledger } from '../ledger/balances';
import type { TxEvent } from '../ledger/types';
import type { DuelManager, Duel } from '../games/duels/engine';
import { UserError } from '../games/duels/types';
import { SNAKE, type SnakeArena } from '../games/snake/arena';
import { newChallenge, verifyAuth } from './auth';
import { TokenBucket } from './rateLimit';

export interface Client {
  id: string;
  ws: WebSocket;
  ip: string;
  challenge: string | null;
  pubkey: string | null;
  lobby: boolean;
  snake: boolean;
  bucket: TokenBucket;
  paddleBucket: TokenBucket;
  snakeBucket: TokenBucket;
  slowBucket: TokenBucket;
  dropped: number;
  alive: boolean;
}

export interface GameServerOptions {
  ledger: Ledger;
  duels: DuelManager;
  snake: SnakeArena;
  log?: (m: string) => void;
  maxPerIp?: number;
}

const AUTH_REQUIRED = new Set<ClientMessage['t']>([
  'refresh',
  'withdraw',
  'faucet',
  'duel_create',
  'duel_cancel',
  'duel_join',
  'duel_rematch',
  'duel_action',
  'snake_join',
  'snake_input',
  'snake_leave',
]);

export class GameServer {
  readonly http: Server;
  readonly wss: WebSocketServer;
  readonly clients = new Map<string, Client>();
  readonly sessions = new Map<string, Client>();
  private readonly ledger: Ledger;
  private readonly duels: DuelManager;
  private readonly snake: SnakeArena;
  private readonly log: (m: string) => void;
  private readonly maxPerIp: number;
  private accountDirty = new Set<string>();
  private accountFlush: NodeJS.Immediate | null = null;
  private lobbyTimer: NodeJS.Timeout | null = null;
  private lobbyPending = false;
  private intervals: NodeJS.Timeout[] = [];

  constructor(o: GameServerOptions) {
    this.ledger = o.ledger;
    this.duels = o.duels;
    this.snake = o.snake;
    this.log = o.log ?? ((m) => console.log(m));
    this.maxPerIp = o.maxPerIp ?? 30;
    this.http = createServer((req, res) => this.onHttp(req, res));
    this.wss = new WebSocketServer({ server: this.http, maxPayload: MAX_CLIENT_MESSAGE_BYTES });
    this.wss.on('connection', (ws, req) => this.onConnection(ws, req));
    this.wire();
  }

  listen(port: number, host?: string): Promise<number> {
    return new Promise((resolve, reject) => {
      this.http.once('error', reject);
      this.http.listen(port, host, () => {
        const addr = this.http.address();
        resolve(typeof addr === 'object' && addr ? addr.port : port);
      });
    });
  }

  async close(): Promise<void> {
    for (const i of this.intervals) clearInterval(i);
    if (this.lobbyTimer) clearTimeout(this.lobbyTimer);
    for (const c of this.clients.values()) c.ws.close(1001, 'Arrêt du serveur');
    await new Promise<void>((r) => this.wss.close(() => r()));
    await new Promise<void>((r) => this.http.close(() => r()));
  }

  isOnline(player: string): boolean {
    return this.sessions.has(player);
  }

  private onHttp(req: IncomingMessage, res: ServerResponse): void {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const url = (req.url ?? '/').split('?')[0];
    if (req.method === 'GET' && url === '/health') {
      const chain = this.ledger.chain as { ready?: boolean };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          mode: this.ledger.chain.mode,
          network: this.ledger.chain.network,
          chainId: this.ledger.chain.chainId,
          vault: this.ledger.chain.vault,
          referee: this.ledger.chain.referee,
          ready: chain.ready ?? true,
          online: this.sessions.size,
          pendingTx: this.ledger.pendingCount(),
        }),
      );
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Serveur de jeu SolArena : connecte-toi en WebSocket.');
  }

  private wire(): void {
    this.ledger.on('account', (p: string) => this.markAccount(p));
    this.ledger.on('tx', (players: string[], e: TxEvent) => {
      const m: ServerMessage = { t: 'tx', op: e.op.kind, status: e.status, amount: e.op.amount };
      if (e.signature) m.signature = e.signature;
      if (e.op.kind === 'settle') m.game = e.op.game;
      if (e.error) m.error = e.error;
      const raw = encodeMessage(m);
      for (const p of players) this.sessions.get(p)?.ws.send(raw);
    });
    this.duels.on('state', (d: Duel) => this.pushDuel(d));
    this.duels.on('lobby', () => this.lobbyChanged());
    this.duels.on('notify', (p: string, message: string) => this.sendTo(p, { t: 'error', message }));
    this.snake.on('players', () => this.lobbyChanged());
    this.snake.on('dead', (victim: string, killer: string, amount: bigint) =>
      this.sendTo(victim, { t: 'snake_dead', killer, amount: amount.toString() }),
    );
    this.snake.on('left', (player: string, amount: bigint) => this.sendTo(player, { t: 'snake_left', amount: amount.toString() }));
    this.snake.on('tick', (tick: number) => {
      if (tick % SNAKE.sendEvery !== 0) return;
      const top = this.snake.top();
      for (const c of this.clients.values()) {
        if (!c.snake || c.ws.readyState !== WebSocket.OPEN) continue;
        if (c.ws.bufferedAmount > 512 * 1024) continue;
        c.ws.send(encodeMessage(this.snake.view(c.pubkey, top) as ServerMessage));
      }
    });
    this.intervals.push(
      setInterval(() => this.lobbyChanged(), 5000),
      setInterval(() => {
        for (const c of this.clients.values()) {
          if (!c.alive) {
            c.ws.terminate();
            continue;
          }
          c.alive = false;
          c.ws.ping();
        }
      }, 30_000),
    );
  }

  private send(c: Client, m: ServerMessage): void {
    if (c.ws.readyState === WebSocket.OPEN) c.ws.send(encodeMessage(m));
  }

  private sendTo(player: string, m: ServerMessage): void {
    const c = this.sessions.get(player);
    if (c) this.send(c, m);
  }

  private markAccount(p: string): void {
    if (!this.sessions.has(p)) return;
    this.accountDirty.add(p);
    if (!this.accountFlush)
      this.accountFlush = setImmediate(() => {
        this.accountFlush = null;
        const dirty = [...this.accountDirty];
        this.accountDirty.clear();
        for (const player of dirty) this.sendAccount(player);
      });
  }

  private sendAccount(player: string): void {
    const a = this.ledger.account(player);
    this.sendTo(player, {
      t: 'account',
      chain: a.chain.toString(),
      projected: a.projected.toString(),
      locked: a.locked.toString(),
      available: a.available.toString(),
      exiting: a.exiting,
      stats: { won: a.stats.won.toString(), lost: a.stats.lost.toString(), games: a.stats.games },
    });
  }

  private pushDuel(d: Duel): void {
    const raw = encodeMessage(this.duels.stateOf(d));
    const sent = new Set<Client>();
    for (const p of this.duels.participants(d)) {
      const c = this.sessions.get(p);
      if (c && !sent.has(c)) {
        sent.add(c);
        if (c.ws.readyState === WebSocket.OPEN) c.ws.send(raw);
      }
    }
    for (const id of d.watchers) {
      const c = this.clients.get(id);
      if (!c) {
        d.watchers.delete(id);
        continue;
      }
      if (sent.has(c) || c.ws.readyState !== WebSocket.OPEN || c.ws.bufferedAmount > 256 * 1024) continue;
      sent.add(c);
      c.ws.send(raw);
    }
  }

  private lobbyChanged(): void {
    if (this.lobbyPending) return;
    this.lobbyPending = true;
    this.lobbyTimer = setTimeout(() => {
      this.lobbyPending = false;
      const raw = encodeMessage(this.lobbyMessage());
      for (const c of this.clients.values()) if (c.lobby && c.ws.readyState === WebSocket.OPEN) c.ws.send(raw);
    }, 150);
  }

  private lobbyMessage(): ServerMessage {
    return { t: 'lobby', challenges: this.duels.lobby(), online: this.clients.size, snakePlayers: this.snake.playerCount() };
  }

  private hello(c: Client): void {
    c.challenge = newChallenge();
    const chain = this.ledger.chain;
    this.send(c, {
      t: 'hello',
      challenge: c.challenge,
      mode: chain.mode,
      network: chain.network,
      chainId: chain.chainId,
      vault: chain.vault,
      referee: chain.referee,
      treasury: TREASURY,
      feeBps: Number(FEE_BPS),
    });
  }

  private onConnection(ws: WebSocket, req: IncomingMessage): void {
    const ip = (req.socket.remoteAddress ?? '?').replace(/^::ffff:/, '');
    let perIp = 0;
    for (const c of this.clients.values()) if (c.ip === ip) perIp++;
    if (perIp >= this.maxPerIp) {
      ws.close(1008, 'Trop de connexions');
      return;
    }
    const c: Client = {
      id: randomBytes(8).toString('hex'),
      ws,
      ip,
      challenge: null,
      pubkey: null,
      lobby: false,
      snake: false,
      bucket: new TokenBucket(200, 150),
      paddleBucket: new TokenBucket(70, 65),
      snakeBucket: new TokenBucket(40, 35),
      slowBucket: new TokenBucket(3, 0.5),
      dropped: 0,
      alive: true,
    };
    this.clients.set(c.id, c);
    ws.on('pong', () => (c.alive = true));
    ws.on('message', (data, isBinary) => {
      if (isBinary) return this.send(c, { t: 'error', message: 'Messages texte uniquement.' });
      this.onMessage(c, data.toString());
    });
    ws.on('close', () => this.onClose(c));
    ws.on('error', () => {});
    this.hello(c);
  }

  private onClose(c: Client): void {
    this.clients.delete(c.id);
    for (const d of this.duels.duels.values()) d.watchers.delete(c.id);
    if (c.pubkey && this.sessions.get(c.pubkey) === c) {
      this.sessions.delete(c.pubkey);
      this.duels.playerDisconnected(c.pubkey);
      this.snake.disconnected(c.pubkey);
    }
  }

  private limited(c: Client, m: ClientMessage): boolean {
    if (m.t === 'duel_action' && (m.action.kind === 'paddle' || m.action.kind === 'dir')) return !c.paddleBucket.take();
    if (m.t === 'snake_input') return !c.snakeBucket.take();
    if (m.t === 'refresh' || m.t === 'faucet') {
      if (c.slowBucket.take()) return false;
      this.send(c, { t: 'error', message: 'Doucement : réessaie dans quelques secondes.', code: 'rate_limited' });
      return true;
    }
    return false;
  }

  private onMessage(c: Client, raw: string): void {
    if (!c.bucket.take()) {
      if (++c.dropped > 300) c.ws.close(1008, 'Trop de messages');
      return;
    }
    const m = parseClientMessage(raw);
    if (!m) return this.send(c, { t: 'error', message: 'Message invalide.', code: 'bad_message' });
    if (this.limited(c, m)) return;
    if (AUTH_REQUIRED.has(m.t) && !c.pubkey) return this.send(c, { t: 'error', message: 'Connecte ton wallet d’abord.', code: 'auth_required' });
    try {
      this.handle(c, m);
    } catch (e) {
      if (e instanceof UserError) this.send(c, { t: 'error', message: e.message });
      else {
        this.log(`Erreur interne (${m.t}) : ${(e as Error).stack ?? e}`);
        this.send(c, { t: 'error', message: 'Erreur interne du serveur.', code: 'internal' });
      }
    }
  }

  private handle(c: Client, m: ClientMessage): void {
    const me = c.pubkey!;
    switch (m.t) {
      case 'auth':
        void this.auth(c, m.address, m.signature).catch((e: Error) => this.log(`Erreur interne (auth) : ${e.stack ?? e}`));
        return;
      case 'refresh':
        void this.ledger.poll().then(() => this.sendAccount(me));
        return;
      case 'withdraw': {
        const err = this.ledger.withdraw(me, BigInt(m.amount));
        if (err) throw new UserError(err);
        return;
      }
      case 'faucet': {
        const chain = this.ledger.chain;
        if (chain.mode !== 'mock' || !chain.faucet) throw new UserError('Le robinet n’existe qu’en mode démo.');
        void chain
          .faucet(me)
          .then(() => this.ledger.poll())
          .then(() => this.sendAccount(me))
          .catch((e: Error) => this.send(c, { t: 'error', message: e.message }));
        return;
      }
      case 'lobby_subscribe':
        c.lobby = true;
        return this.send(c, this.lobbyMessage());
      case 'duel_create':
        this.duels.create(me, m.game, BigInt(m.stake), m.clientSeed, m.private);
        return;
      case 'duel_cancel':
        this.duels.cancel(me, m.id);
        return;
      case 'duel_join':
        this.duels.join(me, m.id, m.clientSeed);
        return;
      case 'duel_watch': {
        const d = this.duels.watch(m.id);
        d.watchers.add(c.id);
        return this.send(c, this.duels.stateOf(d));
      }
      case 'duel_rematch':
        this.duels.rematch(me, m.id);
        return;
      case 'duel_action':
        return this.duels.action(me, m.id, m.action);
      case 'snake_join':
        this.snake.join(me, BigInt(m.stake));
        c.snake = true;
        return;
      case 'snake_input':
        return this.snake.input(me, m.angle, m.boost);
      case 'snake_leave':
        return this.snake.leave(me);
      case 'snake_spectate':
        c.snake = true;
        return;
    }
  }

  private async auth(c: Client, pubkey: string, signature: string): Promise<void> {
    if (c.pubkey) return this.send(c, { t: 'error', message: 'Déjà connecté.' });
    const challenge = c.challenge;
    c.challenge = null;
    if (!challenge || !(await verifyAuth(challenge, pubkey, signature))) {
      if (c.ws.readyState !== WebSocket.OPEN) return;
      this.send(c, { t: 'error', message: 'Signature invalide.', code: 'auth_failed' });
      return this.hello(c);
    }
    if (c.ws.readyState !== WebSocket.OPEN || c.pubkey) return;
    if (pubkey === this.ledger.chain.referee) {
      this.send(c, { t: 'error', message: 'La clé du serveur ne peut pas jouer.', code: 'auth_failed' });
      return this.hello(c);
    }
    const old = this.sessions.get(pubkey);
    if (old && old !== c) {
      this.sessions.delete(pubkey);
      old.pubkey = null;
      this.send(old, { t: 'error', message: 'Session ouverte dans une autre fenêtre.', code: 'replaced' });
      old.ws.close(4000, 'Session remplacée');
    }
    c.pubkey = pubkey;
    this.sessions.set(pubkey, c);
    this.send(c, { t: 'authed', address: pubkey });
    this.sendAccount(pubkey);
    void this.ledger.poll();
    for (const d of this.duels.playerConnected(pubkey)) this.send(c, this.duels.stateOf(d));
    this.snake.connected(pubkey);
  }
}
