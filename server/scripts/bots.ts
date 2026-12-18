import WebSocket from 'ws';
import {
  DUEL_GAMES,
  GameId,
  TRON_DX,
  TRON_DY,
  TRON_H,
  TRON_W,
  boxSides,
  colorsAnswer,
  connect4Drop,
  connect4Winner,
  lineBoxes,
  mathEval,
  mathLevel,
  tronBlocked,
  tronCanTurn,
  tronCell,
  tronGrid,
  tttWinner,
  type TronData,
  type TronDir,
  type DuelRole,
  type DuelStateMessage,
  type ServerMessage,
  type SnakeView,
} from '@solarena/sdk';
import { newWallet, signChallenge, type TestWallet } from './client';

const URL = process.env.BOTS_URL ?? `ws://localhost:${process.env.PORT ?? 8787}`;
const SNAKE_BOTS = Number(process.env.SNAKE_BOTS ?? 6);
const DUEL_BOTS = Number(process.env.DUEL_BOTS ?? 3);
const ONE = 1_000_000_000n;
const NAMES = ['Nova', 'Pixel', 'Turbo', 'Zigzag', 'Comète', 'Rubis', 'Orbite', 'Flash', 'Néon', 'Vortex', 'Saphir', 'Echo'];
const botKeys = new Set<string>();

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]!;
const later = (ms: number, fn: () => void) => setTimeout(fn, ms);

class Bot {
  ws!: WebSocket;
  wallet: TestWallet = newWallet();
  available = 0n;
  authed = false;
  private funding = false;

  constructor(readonly name: string) {
    botKeys.add(this.wallet.pubkey);
  }

  start(): void {
    this.ws = new WebSocket(URL);
    this.ws.on('message', (raw) => {
      let m: ServerMessage;
      try {
        m = JSON.parse(raw.toString()) as ServerMessage;
      } catch {
        return;
      }
      if (m.t === 'hello') {
        if (m.mode !== 'mock') {
          console.log('[bots] le serveur n’est pas en mode démo : les bots ne jouent qu’avec de faux AVAX. Arrêt.');
          process.exit(0);
        }
        void signChallenge(this.wallet, m.challenge).then((signature) => this.send({ t: 'auth', address: this.wallet.pubkey, signature }));
      } else if (m.t === 'authed') {
        this.authed = true;
        this.send({ t: 'faucet' });
        this.onReady();
      } else if (m.t === 'account') {
        this.available = BigInt(m.available);
        if (this.available < ONE / 5n && !this.funding) {
          this.funding = true;
          this.send({ t: 'faucet' });
          later(3000, () => (this.funding = false));
        }
      }
      this.onMessage(m);
    });
    this.ws.on('close', () => {
      this.authed = false;
      later(3000, () => this.start());
    });
    this.ws.on('error', () => {});
  }

  send(m: Record<string, unknown>): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  onReady(): void {}
  onMessage(_m: ServerMessage): void {}
}

class SnakeBot extends Bot {
  private alive = false;
  private lastInput = 0;
  private wander = rand(0, Math.PI * 2);

  onReady(): void {
    later(rand(500, 2500), () => this.join());
  }

  private join(): void {
    if (!this.authed) return;
    const stake = BigInt(Math.round(rand(0.01, 0.06) * 100)) * (ONE / 100n);
    if (this.available < stake) {
      later(1500, () => this.join());
      return;
    }
    this.send({ t: 'snake_join', stake: stake.toString() });
  }

  onMessage(m: ServerMessage): void {
    if (m.t === 'snake_dead' || m.t === 'snake_left') {
      this.alive = false;
      later(rand(3000, 7000), () => this.join());
      return;
    }
    if (m.t === 'error' && !this.alive) {
      later(4000, () => this.join());
      return;
    }
    if (m.t !== 'snake_state' || m.you === null) return;
    this.alive = true;
    const now = Date.now();
    if (now - this.lastInput < 100) return;
    this.lastInput = now;
    const me = m.snakes.find((s) => s.id === m.you);
    if (!me || !me.pts.length) return;
    const angle = this.steer(me, m.snakes, m.food, m.radius);
    this.send({ t: 'snake_input', angle, boost: Math.random() < 0.03 });
  }

  private steer(me: SnakeView, snakes: SnakeView[], food: [number, number, number][], radius: number): number {
    const [hx, hy] = me.pts[0]!;
    let vx = 0;
    let vy = 0;
    let best = Infinity;
    for (const [fx, fy] of food) {
      const d = Math.hypot(fx - hx, fy - hy);
      if (d < best) {
        best = d;
        vx = (fx - hx) / (d || 1);
        vy = (fy - hy) / (d || 1);
      }
    }
    if (best === Infinity) {
      this.wander += rand(-0.3, 0.3);
      vx = Math.cos(this.wander);
      vy = Math.sin(this.wander);
    }
    for (const s of snakes) {
      if (s.id === me.id) continue;
      for (const [px, py] of s.pts) {
        const d = Math.hypot(px - hx, py - hy);
        if (d < 160 && d > 0) {
          const w = ((160 - d) / 160) * 3;
          vx -= ((px - hx) / d) * w;
          vy -= ((py - hy) / d) * w;
        }
      }
    }
    const r = Math.hypot(hx, hy);
    if (r > radius * 0.85) {
      const w = ((r - radius * 0.85) / (radius * 0.15)) * 4;
      vx -= (hx / r) * w;
      vy -= (hy / r) * w;
    }
    return Math.atan2(vy, vx);
  }
}

class DuelBot extends Bot {
  private duel: string | null = null;
  private openChallenge: string | null = null;
  private handled = new Set<string>();
  private memory = new Map<number, number>();
  private typed = 0;
  private typingTimer: NodeJS.Timeout | null = null;
  private paddleTarget = 0.5;
  private paddleLast = 0;

  onReady(): void {
    this.send({ t: 'lobby_subscribe' });
    later(rand(1000, 4000), () => this.openOwn());
  }

  private openOwn(): void {
    if (!this.authed || this.duel || this.openChallenge) return;
    const stake = pick([1n, 2n, 5n]) * (ONE / 100n);
    if (this.available < stake) {
      later(2000, () => this.openOwn());
      return;
    }
    this.send({ t: 'duel_create', game: pick(DUEL_GAMES), stake: stake.toString(), clientSeed: `bot-${Math.random().toString(36).slice(2)}`, private: false });
  }

  onMessage(m: ServerMessage): void {
    if (m.t === 'lobby') {
      if (this.duel) return;
      const human = m.challenges.find((c) => !botKeys.has(c.creator) && !this.handled.has(c.id));
      if (human && BigInt(human.stake) <= this.available) {
        this.handled.add(human.id);
        later(rand(2500, 5000), () => {
          if (this.duel) return;
          if (this.openChallenge) this.send({ t: 'duel_cancel', id: this.openChallenge });
          this.send({ t: 'duel_join', id: human.id, clientSeed: `bot-${Math.random().toString(36).slice(2)}` });
        });
      }
      return;
    }
    if (m.t !== 'duel_state') return;
    const mine = m.creator === this.wallet.pubkey || m.opponent === this.wallet.pubkey;
    if (!mine) return;
    if (m.status === 'open') {
      this.openChallenge = m.id;
      return;
    }
    if (m.status === 'cancelled') {
      if (this.openChallenge === m.id) this.openChallenge = null;
      if (!this.duel) later(rand(3000, 6000), () => this.openOwn());
      return;
    }
    if (m.status === 'finished') {
      if (this.duel === m.id) this.endDuel();
      if (this.openChallenge === m.id) this.openChallenge = null;
      return;
    }
    if (m.status === 'playing') {
      if (this.openChallenge === m.id) this.openChallenge = null;
      if (this.duel !== m.id) this.startDuel(m.id);
      this.play(m, m.creator === this.wallet.pubkey ? 'creator' : 'opponent');
    }
  }

  private startDuel(id: string): void {
    this.duel = id;
    this.memory.clear();
    this.handled.clear();
    this.typed = 0;
    this.paddleTarget = 0.5;
  }

  private endDuel(): void {
    this.duel = null;
    if (this.typingTimer) clearInterval(this.typingTimer);
    this.typingTimer = null;
    later(rand(4000, 8000), () => this.openOwn());
  }

  private act(key: string, delay: number, action: Record<string, unknown>): void {
    if (this.handled.has(key)) return;
    this.handled.add(key);
    const id = this.duel;
    later(delay, () => {
      if (this.duel === id) this.send({ t: 'duel_action', id, action });
    });
  }

  private play(s: DuelStateMessage, role: DuelRole): void {
    const mark = role === 'creator' ? 1 : 2;
    switch (s.game) {
      case GameId.Reaction: {
        const d = s.data;
        if (d?.phase === 'go') this.act(`r${d.round}`, rand(260, 480), { kind: 'click' });
        else if (d?.phase === 'fake' && Math.random() < 0.15) this.act(`r${d.round}`, rand(220, 380), { kind: 'click' });
        break;
      }
      case GameId.Rps: {
        const d = s.data;
        if (d && d.phase === 'pick' && !d.played[role]) this.act(`p${d.round}`, rand(1200, 3500), { kind: 'rps', choice: Math.floor(Math.random() * 3) });
        break;
      }
      case GameId.TicTacToe: {
        const d = s.data;
        if (d && d.phase === 'play' && d.turn === role) this.act(`t${d.board.join('')}`, rand(700, 1600), { kind: 'ttt', cell: this.tttMove(d.board, mark) });
        break;
      }
      case GameId.Connect4: {
        const d = s.data;
        if (d && d.phase === 'play' && d.turn === role) this.act(`c${d.board.join('')}`, rand(900, 2000), { kind: 'c4', col: this.c4Move(d.board, mark as 1 | 2) });
        break;
      }
      case GameId.Paddle: {
        const d = s.data;
        if (!d) break;
        const now = Date.now();
        if (now - this.paddleLast < 60) break;
        this.paddleLast = now;
        const coming = role === 'creator' ? d.ball.vx < 0 : d.ball.vx > 0;
        const goal = coming ? d.ball.y + rand(-0.07, 0.07) : 0.5;
        this.paddleTarget += (goal - this.paddleTarget) * 0.35;
        this.send({ t: 'duel_action', id: s.id, action: { kind: 'paddle', y: Math.min(1, Math.max(0, this.paddleTarget)) } });
        break;
      }
      case GameId.Typing: {
        const d = s.data;
        if (!d?.sentence || this.typingTimer) break;
        const id = s.id;
        const sentence = d.sentence;
        this.typingTimer = setInterval(() => {
          if (this.duel !== id) return;
          const next = sentence[this.typed] ?? ' ';
          const hard = !/[a-zàâçéèêëîïôûùü ]/.test(next);
          this.typed = Math.min(sentence.length, this.typed + (Math.random() < (hard ? 0.45 : 0.85) ? 1 : 0) + (!hard && Math.random() < 0.3 ? 1 : 0));
          this.send({ t: 'duel_action', id, action: { kind: 'type', text: sentence.slice(0, this.typed) } });
          if (this.typed >= sentence.length && this.typingTimer) {
            clearInterval(this.typingTimer);
            this.typingTimer = null;
          }
        }, 260);
        break;
      }
      case GameId.Math: {
        const d = s.data;
        if (!d?.question) break;
        const answer = mathEval(d.question);
        if (answer === null) break;
        const slow = [0, 2500, 4500][mathLevel(d.index)]!;
        this.act(`m${d.index}`, rand(2500, 6500) + slow, { kind: 'math', answer: Math.random() < 0.12 ? answer + 1 : answer });
        break;
      }
      case GameId.Memory: {
        const d = s.data;
        if (!d) break;
        d.cards.forEach((v, i) => {
          if (v !== null) this.memory.set(i, v);
        });
        if (d.phase !== 'play' || d.turn !== role || d.flipped.length >= 2) break;
        const card = this.memoryMove(d.cards, d.matchedBy, d.flipped);
        if (card !== null) this.act(`f${s.deadline}|${d.flipped.join(',')}|${d.matchedBy.join('')}`, rand(700, 1300), { kind: 'flip', card });
        break;
      }
      case GameId.Aim: {
        const d = s.data;
        const t = d?.targets?.[role][0];
        if (!d || !t) break;
        const i = d.index[role];
        const miss = Math.random() < 0.12;
        const x = miss ? Math.min(1, Math.max(0, t.x + (t.x > 0.5 ? -2.4 : 2.4) * t.r)) : t.x + rand(-0.5, 0.5) * t.r;
        const y = miss ? t.y : t.y + rand(-0.5, 0.5) * t.r;
        this.act(`a${i}`, rand(620, 1100) + (0.075 - t.r) * 9000, { kind: 'aim', x, y, target: i });
        break;
      }
      case GameId.Colors: {
        const d = s.data;
        if (!d?.question) break;
        const q = d.question;
        const right = colorsAnswer(q);
        const choice = Math.random() < 0.88 ? right : (right + 1 + Math.floor(Math.random() * 3)) % 4;
        this.act(`k${d.index}`, rand(1100, 2600) + (q.rule === 'word' ? 500 : 0), { kind: 'color', choice, q: d.index });
        break;
      }
      case GameId.OddOne: {
        const d = s.data;
        if (!d?.grid) break;
        const n = d.grid.size * d.grid.size;
        const cell = Math.random() < 0.08 ? (d.grid.cell + 1 + Math.floor(Math.random() * (n - 1))) % n : d.grid.cell;
        const subtle = d.grid.small || d.grid.flip ? 1.3 : 1;
        this.act(`o${d.round}`, rand(1500, 3800) * (d.grid.size / 6) * subtle * (d.grid.inks ? 1.2 : 1), { kind: 'odd', cell, round: d.round });
        break;
      }
      case GameId.Boxes: {
        const d = s.data;
        if (d && d.phase === 'play' && d.turn === role) this.act(`b${d.lines.join('')}`, rand(700, 1500), { kind: 'line', line: this.boxesMove(d.lines) });
        break;
      }
      case GameId.Tron: {
        const d = s.data;
        if (!d || d.phase === 'result') break;
        const dir = this.tronMove(d, role);
        if (dir !== null) this.act(`m${d.round}-${d.tick}`, 0, { kind: 'dir', dir });
        break;
      }
    }
  }

  private boxesMove(lines: number[]): number {
    const free = lines.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
    const closing = free.filter((l) => lineBoxes(l).some((b) => boxSides(lines, b) === 3));
    if (closing.length && Math.random() < 0.95) return pick(closing);
    const safe = free.filter((l) => lineBoxes(l).every((b) => boxSides(lines, b) < 2));
    return pick(safe.length ? safe : free);
  }

  private tronMove(d: TronData, role: DuelRole): TronDir | null {
    const path = d.paths[role];
    const head = path[path.length - 1];
    if (!head) return null;
    const grid = tronGrid(d.paths);
    const cur = d.dirs[role];
    const room = (x: number, y: number) => {
      if (tronBlocked(grid, x, y)) return -1;
      const seen = new Set<number>([tronCell(x, y)]);
      const todo = [[x, y]];
      while (todo.length && seen.size < 120) {
        const [cx, cy] = todo.pop()!;
        for (let k = 0; k < 4; k++) {
          const nx = cx! + TRON_DX[k]!;
          const ny = cy! + TRON_DY[k]!;
          const c = tronCell(nx, ny);
          if (nx < 0 || ny < 0 || nx >= TRON_W || ny >= TRON_H || seen.has(c) || grid[c] !== 0) continue;
          seen.add(c);
          todo.push([nx, ny]);
        }
      }
      return seen.size;
    };
    let best: TronDir = cur;
    let bestScore = -Infinity;
    for (const dir of [cur, (cur + 1) % 4, (cur + 3) % 4] as TronDir[]) {
      if (dir !== cur && !tronCanTurn(cur, dir)) continue;
      const r = room(head[0] + TRON_DX[dir], head[1] + TRON_DY[dir]);
      const score = r < 0 ? -1000 : r + (dir === cur ? 8 : 0) + rand(0, 6);
      if (score > bestScore) {
        bestScore = score;
        best = dir;
      }
    }
    if (best === cur && Math.random() < 0.04 && d.phase === 'run') {
      const side = ((cur + (Math.random() < 0.5 ? 1 : 3)) % 4) as TronDir;
      if (room(head[0] + TRON_DX[side], head[1] + TRON_DY[side]) > 40) return side;
    }
    return best === cur ? null : best;
  }

  private tttMove(board: number[], mark: number): number {
    const free = board.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
    const other = mark === 1 ? 2 : 1;
    for (const who of [mark, other]) {
      for (const i of free) {
        const b = [...board];
        b[i] = who;
        if (tttWinner(b) === who && Math.random() < 0.85) return i;
      }
    }
    if (board[4] === 0 && Math.random() < 0.6) return 4;
    return pick(free);
  }

  private c4Move(board: number[], mark: 1 | 2): number {
    const cols = [0, 1, 2, 3, 4, 5, 6].filter((c) => connect4Drop(board, c, mark) !== null);
    const other = mark === 1 ? 2 : 1;
    for (const who of [mark, other] as (1 | 2)[]) {
      for (const c of cols) {
        const r = connect4Drop(board, c, who);
        if (r && connect4Winner(r.board) === who && Math.random() < 0.95) return c;
      }
    }
    const weighted = cols.flatMap((c) => Array(4 - Math.abs(3 - c)).fill(c) as number[]);
    return pick(weighted.length ? weighted : cols);
  }

  private memoryMove(cards: (number | null)[], matchedBy: number[], flipped: number[]): number | null {
    const hidden = cards.map((_, i) => i).filter((i) => matchedBy[i] === 0 && !flipped.includes(i));
    if (!hidden.length) return null;
    const remember = Math.random() < 0.75;
    if (flipped.length === 1) {
      const v = cards[flipped[0]!] ?? this.memory.get(flipped[0]!);
      const known = hidden.find((i) => this.memory.get(i) === v);
      if (remember && known !== undefined) return known;
      const unknown = hidden.filter((i) => !this.memory.has(i));
      return pick(unknown.length ? unknown : hidden);
    }
    if (remember) {
      const seen = new Map<number, number>();
      for (const i of hidden) {
        const v = this.memory.get(i);
        if (v === undefined) continue;
        if (seen.has(v)) return seen.get(v)!;
        seen.set(v, i);
      }
    }
    const unknown = hidden.filter((i) => !this.memory.has(i));
    return pick(unknown.length ? unknown : hidden);
  }
}

const names = [...NAMES].sort(() => Math.random() - 0.5);
for (let i = 0; i < SNAKE_BOTS; i++) new SnakeBot(names[i % names.length]!).start();
for (let i = 0; i < DUEL_BOTS; i++) new DuelBot(names[(SNAKE_BOTS + i) % names.length]!).start();
console.log(`[bots] ${SNAKE_BOTS} serpents et ${DUEL_BOTS} adversaires de duel connectés à ${URL} (mode démo).`);
