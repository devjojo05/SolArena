import { EventEmitter } from 'node:events';
import {
  GameId,
  SNAKE_DISCONNECT_MS,
  SNAKE_LEAVE_MS,
  SNAKE_MAX_PLAYERS,
  feeOf,
  formatAvax,
  shortAddress,
  type SnakeView,
} from '@solarena/sdk';
import { systemClock, type Clock, type TimerHandle } from '../../clock';
import type { Ledger } from '../../ledger/balances';
import { UserError } from '../duels/types';
import { SpatialHash, segSegClosest, type Vec } from './geometry';

export const SNAKE = {
  radius: 2500,
  tickHz: 20,
  sendEvery: 1,
  speed: 300,
  boostSpeed: 560,
  turnRate: 8,
  safeSpawn: 700,
  startLen: 150,
  minBoostLen: 80,
  boostCost: 40,
  foodTarget: 700,
  foodGain: 2.5,
  viewRadius: 1600,
  minStake: 1_000_000n,
} as const;

export const SNAKE_LOCK = 'snake';

export interface Snake {
  id: number;
  owner: string;
  label: string;
  value: bigint;
  len: number;
  angle: number;
  target: number;
  boost: boolean;
  pts: Vec[];
  prevHead: Vec;
  kills: number;
  leavingAt: number | null;
  disconnectedAt: number | null;
  boostAcc: number;
  alive: boolean;
}

export interface Food {
  id: number;
  x: number;
  y: number;
  r: number;
}

export function snakeRadius(len: number): number {
  return 9 + Math.min(21, Math.sqrt(Math.max(0, len)) * 0.45);
}

export interface SnakeArenaOptions {
  clock?: Clock;
  random?: () => number;
  foodTarget?: number;
  minStake?: bigint;
  log?: (m: string) => void;
}

export interface KillRecord {
  victim: string;
  killer: string;
  amount: bigint;
  fee: bigint;
}

export function comparePubkeys(a: string, b: string): number {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}

function better(a: Snake, b: Snake): Snake {
  if (a.len !== b.len) return a.len > b.len ? a : b;
  if (a.value !== b.value) return a.value > b.value ? a : b;
  return comparePubkeys(a.owner, b.owner) <= 0 ? a : b;
}

export class SnakeArena extends EventEmitter {
  readonly snakes = new Map<number, Snake>();
  readonly byOwner = new Map<string, Snake>();
  readonly food = new Map<number, Food>();
  private foodHash = new SpatialHash<Food>(100);
  private nextSnakeId = 1;
  private nextFoodId = 1;
  tickNo = 0;
  private timer: TimerHandle | null = null;
  private readonly clock: Clock;
  private readonly random: () => number;
  private readonly foodTarget: number;
  private readonly minStake: bigint;
  private readonly log: (m: string) => void;
  private readonly dt = 1 / SNAKE.tickHz;

  constructor(
    private readonly ledger: Ledger,
    opts: SnakeArenaOptions = {},
  ) {
    super();
    this.clock = opts.clock ?? systemClock;
    this.random = opts.random ?? Math.random;
    this.foodTarget = opts.foodTarget ?? SNAKE.foodTarget;
    this.minStake = opts.minStake ?? SNAKE.minStake;
    this.log = opts.log ?? (() => {});
    ledger.on('exiting', (p: string) => this.removeNow(p, 'exit'));
    this.refillFood();
  }

  start(): void {
    const loop = () => {
      this.timer = this.clock.setTimeout(loop, 1000 / SNAKE.tickHz);
      this.tick();
    };
    this.timer = this.clock.setTimeout(loop, 1000 / SNAKE.tickHz);
  }

  stop(): void {
    this.timer?.cancel();
    this.timer = null;
  }

  playerCount(): number {
    return this.snakes.size;
  }

  join(player: string, stake: bigint, at?: { x: number; y: number; angle: number }): Snake {
    if (this.byOwner.has(player)) throw new UserError('Tu as déjà un serpent dans l’arène.');
    if (stake < this.minStake) throw new UserError(`Mise minimum : ${formatAvax(this.minStake)}.`);
    if (this.snakes.size >= SNAKE_MAX_PLAYERS) throw new UserError(`L’arène est pleine (${SNAKE_MAX_PLAYERS} joueurs).`);
    const err = this.ledger.lock(player, SNAKE_LOCK, stake);
    if (err) throw new UserError(err);
    const spawn = at ?? this.findSpawn();
    const pts: Vec[] = [];
    const step = SNAKE.speed * this.dt;
    for (let d = 0; d <= SNAKE.startLen + 1e-9; d += step)
      pts.push({ x: spawn.x - Math.cos(spawn.angle) * d, y: spawn.y - Math.sin(spawn.angle) * d });
    const s: Snake = {
      id: this.nextSnakeId++,
      owner: player,
      label: shortAddress(player),
      value: stake,
      len: SNAKE.startLen,
      angle: spawn.angle,
      target: spawn.angle,
      boost: false,
      pts,
      prevHead: { ...pts[0]! },
      kills: 0,
      leavingAt: null,
      disconnectedAt: null,
      boostAcc: 0,
      alive: true,
    };
    this.snakes.set(s.id, s);
    this.byOwner.set(player, s);
    this.log(`Snake : ${player} entre avec ${formatAvax(stake)}`);
    this.emit('players');
    return s;
  }

  private findSpawn(): { x: number; y: number; angle: number } {
    let best = { x: 0, y: 0, angle: 0 };
    let bestD = -1;
    for (let i = 0; i < 40; i++) {
      const a = this.random() * Math.PI * 2;
      const r = Math.sqrt(this.random()) * SNAKE.radius * 0.75;
      const p = { x: Math.cos(a) * r, y: Math.sin(a) * r, angle: this.random() * Math.PI * 2 };
      let minD = Infinity;
      let near: Vec | null = null;
      for (const s of this.snakes.values())
        for (let k = 0; k < s.pts.length; k += 4) {
          const q = s.pts[k]!;
          const d = Math.hypot(q.x - p.x, q.y - p.y);
          if (d < minD) {
            minD = d;
            near = q;
          }
        }
      if (near) p.angle = Math.atan2(p.y - near.y, p.x - near.x);
      if (minD > bestD) {
        best = p;
        bestD = minD;
      }
      if (minD > SNAKE.safeSpawn) break;
    }
    return best;
  }

  input(player: string, angle: number, boost: boolean): void {
    const s = this.byOwner.get(player);
    if (!s || s.disconnectedAt !== null) return;
    s.target = angle;
    s.boost = boost;
  }

  leave(player: string): void {
    const s = this.byOwner.get(player);
    if (!s) throw new UserError("Tu n'as pas de serpent dans l'arène.");
    if (s.leavingAt === null) s.leavingAt = this.clock.now() + SNAKE_LEAVE_MS;
  }

  disconnected(player: string): void {
    const s = this.byOwner.get(player);
    if (!s) return;
    s.disconnectedAt = this.clock.now();
    s.target = s.angle;
    s.boost = false;
  }

  connected(player: string): void {
    const s = this.byOwner.get(player);
    if (s) s.disconnectedAt = null;
  }

  private removeNow(player: string, why: 'leave' | 'exit'): void {
    const s = this.byOwner.get(player);
    if (!s) return;
    this.snakes.delete(s.id);
    this.byOwner.delete(player);
    s.alive = false;
    const amount = this.ledger.unlock(player, SNAKE_LOCK);
    this.log(`Snake : ${player} quitte l'arène (${why === 'exit' ? 'sortie du coffre' : 'départ'}) avec ${formatAvax(amount)}`);
    this.emit('left', player, amount);
    this.emit('players');
  }

  tick(): KillRecord[] {
    this.tickNo++;
    const now = this.clock.now();
    for (const s of [...this.snakes.values()]) {
      if (s.leavingAt !== null && now >= s.leavingAt) this.removeNow(s.owner, 'leave');
      else if (s.leavingAt === null && s.disconnectedAt !== null && now - s.disconnectedAt >= SNAKE_DISCONNECT_MS) s.leavingAt = now + SNAKE_LEAVE_MS;
    }
    for (const s of this.snakes.values()) this.move(s);
    const kills = this.collide();
    this.eat();
    this.refillFood();
    this.emit('tick', this.tickNo);
    return kills;
  }

  private move(s: Snake): void {
    let d = s.target - s.angle;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const maxTurn = SNAKE.turnRate * this.dt;
    s.angle += Math.max(-maxTurn, Math.min(maxTurn, d));
    const boosting = s.boost && s.len > SNAKE.minBoostLen;
    const step = (boosting ? SNAKE.boostSpeed : SNAKE.speed) * this.dt;
    const head = s.pts[0]!;
    s.prevHead = { ...head };
    let nx = head.x + Math.cos(s.angle) * step;
    let ny = head.y + Math.sin(s.angle) * step;
    const dist = Math.hypot(nx, ny);
    const limit = SNAKE.radius - snakeRadius(s.len);
    if (dist > limit) {
      nx = (nx / dist) * limit;
      ny = (ny / dist) * limit;
    }
    s.pts.unshift({ x: nx, y: ny });
    if (boosting) {
      const cost = SNAKE.boostCost * this.dt;
      s.len = Math.max(SNAKE.minBoostLen, s.len - cost);
      s.boostAcc += cost;
      if (s.boostAcc >= 8) {
        const tail = s.pts[s.pts.length - 1]!;
        this.addFood(tail.x, tail.y, Math.min(10, s.boostAcc / SNAKE.foodGain));
        s.boostAcc = 0;
      }
    }
    this.trim(s);
  }

  private trim(s: Snake): void {
    let total = 0;
    for (let i = 1; i < s.pts.length; i++) {
      const a = s.pts[i - 1]!;
      const b = s.pts[i]!;
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      if (total + seg >= s.len) {
        const k = seg > 0 ? (s.len - total) / seg : 0;
        s.pts.length = i + 1;
        s.pts[i] = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
        return;
      }
      total += seg;
    }
  }

  private collide(): KillRecord[] {
    const hash = new SpatialHash<{ s: Snake; i: number }>(120);
    const list = [...this.snakes.values()];
    for (const s of list)
      for (let i = 0; i + 1 < s.pts.length; i++) {
        const a = s.pts[i]!;
        const b = s.pts[i + 1]!;
        hash.insert({ s, i }, Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y));
      }
    const candidates = new Map<Snake, { killer: Snake; s: number }>();
    const consider = (victim: Snake, killer: Snake, s: number) => {
      const c = candidates.get(victim);
      if (!c || s < c.s) candidates.set(victim, { killer, s });
    };
    const maxR = snakeRadius(1e9);
    for (const a of list) {
      const p = a.prevHead;
      const q = a.pts[0]!;
      const ra = snakeRadius(a.len);
      const pad = ra + maxR;
      const found = hash.query(Math.min(p.x, q.x) - pad, Math.min(p.y, q.y) - pad, Math.max(p.x, q.x) + pad, Math.max(p.y, q.y) + pad, new Set());
      for (const { s: b, i } of found) {
        if (b === a) continue;
        const rb = snakeRadius(b.len);
        const r = segSegClosest(p, q, b.pts[i]!, b.pts[i + 1]!);
        if (r.d2 <= (ra + rb) * (ra + rb)) consider(a, b, r.s);
      }
    }
    for (let x = 0; x < list.length; x++)
      for (let y = x + 1; y < list.length; y++) {
        const a = list[x]!;
        const b = list[y]!;
        const rr = snakeRadius(a.len) + snakeRadius(b.len);
        const r = segSegClosest(a.prevHead, a.pts[0]!, b.prevHead, b.pts[0]!);
        if (r.d2 <= rr * rr) {
          consider(a, b, r.s);
          consider(b, a, r.t);
        }
      }
    const killedBy = new Map<Snake, Snake>();
    for (const [v, c] of candidates) killedBy.set(v, c.killer);
    return this.resolveKills(killedBy);
  }

  resolveKills(killedBy: Map<Snake, Snake>): KillRecord[] {
    const state = new Map<Snake, 1 | 2>();
    for (const start of [...killedBy.keys()]) {
      if (state.has(start)) continue;
      const path: Snake[] = [];
      let cur: Snake | undefined = start;
      while (cur && !state.has(cur)) {
        state.set(cur, 1);
        path.push(cur);
        cur = killedBy.get(cur);
      }
      if (cur && state.get(cur) === 1) {
        const cycle = path.slice(path.indexOf(cur));
        const keep = cycle.reduce(better);
        killedBy.delete(keep);
      }
      for (const s of path) state.set(s, 2);
    }
    const victimsOf = new Map<Snake, Snake[]>();
    for (const [v, k] of killedBy) {
      const arr = victimsOf.get(k) ?? [];
      arr.push(v);
      victimsOf.set(k, arr);
    }
    const order: Snake[] = [];
    const done = new Set<Snake>();
    const visit = (v: Snake) => {
      if (done.has(v)) return;
      done.add(v);
      for (const u of victimsOf.get(v) ?? []) visit(u);
      if (killedBy.has(v)) order.push(v);
    };
    for (const v of killedBy.keys()) visit(v);
    const records: KillRecord[] = [];
    for (const v of order) records.push(this.kill(v, killedBy.get(v)!));
    if (records.length) this.emit('players');
    return records;
  }

  private kill(victim: Snake, killer: Snake): KillRecord {
    const amount = victim.value;
    const { fee } = this.ledger.settle({ winner: killer.owner, loser: victim.owner, amount, game: GameId.Snake });
    killer.value += amount - feeOf(amount);
    killer.kills++;
    this.ledger.setLock(killer.owner, SNAKE_LOCK, killer.value);
    this.ledger.unlock(victim.owner, SNAKE_LOCK);
    victim.alive = false;
    victim.value = 0n;
    this.snakes.delete(victim.id);
    this.byOwner.delete(victim.owner);
    const drops = Math.max(1, Math.floor(victim.pts.length / 3));
    const per = Math.min(12, (victim.len * 0.5) / SNAKE.foodGain / drops);
    for (let i = 0; i < victim.pts.length; i += 3) {
      const p = victim.pts[i]!;
      this.addFood(p.x + (this.random() - 0.5) * 20, p.y + (this.random() - 0.5) * 20, Math.max(3, per));
    }
    this.log(`Snake : ${killer.owner} élimine ${victim.owner} (${formatAvax(amount)})`);
    this.emit('dead', victim.owner, killer.owner, amount);
    return { victim: victim.owner, killer: killer.owner, amount, fee };
  }

  private eat(): void {
    for (const s of this.snakes.values()) {
      const h = s.pts[0]!;
      const r = snakeRadius(s.len) + 10;
      const found = this.foodHash.query(h.x - r, h.y - r, h.x + r, h.y + r, new Set());
      for (const f of found) {
        if (!this.food.has(f.id)) continue;
        const rr = snakeRadius(s.len) + f.r;
        if ((f.x - h.x) ** 2 + (f.y - h.y) ** 2 <= rr * rr) {
          this.food.delete(f.id);
          s.len += f.r * SNAKE.foodGain;
        }
      }
    }
    if (this.tickNo % 20 === 0) this.rebuildFoodHash();
  }

  private rebuildFoodHash(): void {
    this.foodHash.clear();
    for (const f of this.food.values()) this.foodHash.insert(f, f.x, f.y, f.x, f.y);
  }

  addFood(x: number, y: number, r: number): void {
    const d = Math.hypot(x, y);
    const lim = SNAKE.radius - 5;
    if (d > lim) {
      x = (x / d) * lim;
      y = (y / d) * lim;
    }
    const f: Food = { id: this.nextFoodId++, x, y, r };
    this.food.set(f.id, f);
    this.foodHash.insert(f, x, y, x, y);
  }

  private refillFood(): void {
    let n = 0;
    while (this.food.size < this.foodTarget && n++ < 50) {
      const a = this.random() * Math.PI * 2;
      const r = Math.sqrt(this.random()) * (SNAKE.radius - 20);
      this.addFood(Math.cos(a) * r, Math.sin(a) * r, 4 + this.random() * 4);
    }
  }

  top(n = 10): { owner: string; value: string; kills: number }[] {
    return [...this.snakes.values()]
      .sort((a, b) => (b.value > a.value ? 1 : b.value < a.value ? -1 : b.len - a.len))
      .slice(0, n)
      .map((s) => ({ owner: s.owner, value: s.value.toString(), kills: s.kills }));
  }

  viewCenter(player: string | null): Vec {
    const own = player ? this.byOwner.get(player) : undefined;
    if (own) return own.pts[0]!;
    let best: Snake | null = null;
    for (const s of this.snakes.values()) if (!best || s.value > best.value) best = s;
    return best ? best.pts[0]! : { x: 0, y: 0 };
  }

  view(player: string | null, topList = this.top()): {
    t: 'snake_state';
    tick: number;
    you: number | null;
    snakes: SnakeView[];
    food: [number, number, number][];
    top: { owner: string; value: string; kills: number }[];
    radius: number;
  } {
    const c = this.viewCenter(player);
    const vr = SNAKE.viewRadius;
    const snakes: SnakeView[] = [];
    for (const s of this.snakes.values()) {
      let visible = false;
      for (let i = 0; i < s.pts.length && !visible; i += 2) {
        const p = s.pts[i]!;
        if (Math.abs(p.x - c.x) < vr && Math.abs(p.y - c.y) < vr) visible = true;
      }
      if (!visible) continue;
      const pts: [number, number][] = [];
      for (let i = 0; i < s.pts.length; i += 3) pts.push([Math.round(s.pts[i]!.x), Math.round(s.pts[i]!.y)]);
      const last = s.pts[s.pts.length - 1]!;
      if ((s.pts.length - 1) % 3 !== 0) pts.push([Math.round(last.x), Math.round(last.y)]);
      snakes.push({ id: s.id, owner: s.owner, label: s.label, value: s.value.toString(), len: Math.round(s.len), leaving: s.leavingAt !== null || s.disconnectedAt !== null, pts });
    }
    const food: [number, number, number][] = [];
    const found = this.foodHash.query(c.x - vr, c.y - vr, c.x + vr, c.y + vr, new Set());
    for (const f of found) if (this.food.has(f.id)) food.push([Math.round(f.x), Math.round(f.y), Math.round(f.r * 10) / 10]);
    const own = player ? this.byOwner.get(player) : undefined;
    return { t: 'snake_state', tick: this.tickNo, you: own ? own.id : null, snakes, food, top: topList, radius: SNAKE.radius };
  }
}
