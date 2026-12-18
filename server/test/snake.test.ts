import { describe, expect, it } from 'vitest';
import { SNAKE_DISCONNECT_MS, SNAKE_LEAVE_MS, feeOf } from '@solarena/sdk';
import { FakeClock } from '../src/clock';
import { SNAKE, SNAKE_LOCK, SnakeArena, comparePubkeys, snakeRadius } from '../src/games/snake/arena';
import { segSegClosest } from '../src/games/snake/geometry';
import { SOL, conservation, flush, fund, mockLedger, wallet } from './helpers';

async function arenaSetup(n = 3) {
  const env = await mockLedger();
  const clock = new FakeClock();
  const arena = new SnakeArena(env.ledger, { clock, foodTarget: 0 });
  const players = Array.from({ length: n }, wallet);
  for (const p of players) await fund(env.chain, env.ledger, p, SOL);
  return { ...env, clock, arena, players };
}

const STEP_MS = 1000 / SNAKE.tickHz;

describe('Snake Arena', () => {
  it('head touching another body dies; the killer gets the value minus the fee', async () => {
    const { arena, ledger, chain, players } = await arenaSetup(2);
    const [a, b] = players as [string, string];
    const deaths: unknown[] = [];
    arena.on('dead', (...args: unknown[]) => deaths.push(args));
    const stakeA = SOL / 5n;
    const stakeB = SOL / 10n;
    arena.join(a, stakeA, { x: -75, y: 60, angle: -Math.PI / 2 });
    arena.join(b, stakeB, { x: 0, y: 0, angle: 0 });
    expect(ledger.account(a).locked).toBe(stakeA);
    for (let i = 0; i < 5 && arena.byOwner.has(a); i++) arena.tick();
    expect(arena.byOwner.has(a)).toBe(false);
    expect(deaths).toEqual([[a, b, stakeA]]);
    const snakeB = arena.byOwner.get(b)!;
    expect(snakeB.value).toBe(stakeB + stakeA - feeOf(stakeA));
    expect(snakeB.kills).toBe(1);
    expect(ledger.lockOf(b, SNAKE_LOCK)).toBe(snakeB.value);
    expect(ledger.account(a).locked).toBe(0n);
    await flush(ledger);
    expect(chain.state.seats.get(a)!.balance).toBe(SOL - stakeA);
    expect(chain.state.seats.get(b)!.balance).toBe(SOL + stakeA - feeOf(stakeA));
    expect(ledger.account(b).available).toBe(SOL - stakeB);
    expect(conservation(chain)).toBe(0n);
  });

  it('head-to-head: the shorter dies; equal length: higher value survives', async () => {
    const { arena, players } = await arenaSetup(4);
    const [a, b, c, d] = players as [string, string, string, string];
    arena.join(a, SOL / 5n, { x: -40, y: 0, angle: 0 });
    arena.join(b, SOL / 10n, { x: 40, y: 0, angle: Math.PI });
    for (let i = 0; i < 4; i++) arena.tick();
    expect(arena.byOwner.has(a)).toBe(true);
    expect(arena.byOwner.has(b)).toBe(false);

    arena.join(c, SOL / 10n, { x: 960, y: 1000, angle: 0 });
    arena.join(d, SOL / 2n, { x: 1040, y: 1000, angle: Math.PI });
    arena.byOwner.get(c)!.len = 300;
    for (let i = 0; i < 4; i++) arena.tick();
    expect(arena.byOwner.has(c)).toBe(true);
    expect(arena.byOwner.has(d)).toBe(false);
  });

  it('border and own body are not lethal', async () => {
    const { arena, players } = await arenaSetup(2);
    const [a, b] = players as [string, string];
    const sa = arena.join(a, SOL / 10n, { x: SNAKE.radius - 100, y: 0, angle: 0 });
    const sb = arena.join(b, SOL / 10n, { x: -1000, y: -1000, angle: 0 });
    sb.len = 800;
    for (let i = 0; i < 300; i++) {
      arena.input(b, sb.angle + 1, false);
      arena.tick();
      const h = sa.pts[0]!;
      expect(Math.hypot(h.x, h.y)).toBeLessThanOrEqual(SNAKE.radius);
    }
    expect(arena.snakes.size).toBe(2);
    const head = sb.pts[0]!;
    const crossesItself = sb.pts.slice(8).some((p) => Math.hypot(p.x - head.x, p.y - head.y) < snakeRadius(sb.len) * 2);
    expect(crossesItself).toBe(true);
  });

  it('turn rate is limited and boost costs length', async () => {
    const { arena, players } = await arenaSetup(1);
    const s = arena.join(players[0]!, SOL / 10n, { x: 0, y: 0, angle: 0 });
    s.len = 400;
    arena.input(players[0]!, Math.PI, true);
    arena.tick();
    expect(s.angle).toBeCloseTo(SNAKE.turnRate / SNAKE.tickHz, 6);
    expect(s.len).toBeCloseTo(400 - SNAKE.boostCost / SNAKE.tickHz, 6);
  });

  it('head-to-head tie on length and value: the smaller address survives', async () => {
    const { arena, players } = await arenaSetup(2);
    const [x, y] = players as [string, string];
    const [small, big] = comparePubkeys(x, y) < 0 ? [x, y] : [y, x];
    arena.join(big, SOL / 10n, { x: -40, y: 0, angle: 0 });
    arena.join(small, SOL / 10n, { x: 40, y: 0, angle: Math.PI });
    for (let i = 0; i < 4; i++) arena.tick();
    expect([...arena.byOwner.keys()]).toEqual([small]);
    expect(comparePubkeys('0x0000000000000000000000000000000000000001', '0xAb00000000000000000000000000000000000000')).toBeLessThan(0);
    expect(comparePubkeys('0xab00000000000000000000000000000000000000', '0xAB00000000000000000000000000000000000000')).toBe(0);
  });

  it('collisions use the swept head path (no tunnelling)', () => {
    const r = segSegClosest({ x: 0, y: -50 }, { x: 0, y: 50 }, { x: -10, y: 0 }, { x: 10, y: 0 });
    expect(r.d2).toBe(0);
    expect(r.s).toBeCloseTo(0.5);
    const miss = segSegClosest({ x: 0, y: -50 }, { x: 0, y: -20 }, { x: -10, y: 0 }, { x: 10, y: 0 });
    expect(miss.d2).toBeCloseTo(400);
  });

  it('kill cycles keep the longest alive and settle in dependency order', async () => {
    const { arena, ledger, chain, players } = await arenaSetup(3);
    const [a, b, c] = players as [string, string, string];
    const A = arena.join(a, SOL / 10n, { x: -2000, y: 0, angle: 0 });
    const B = arena.join(b, SOL / 5n, { x: 0, y: 0, angle: 0 });
    const C = arena.join(c, SOL / 4n, { x: 1500, y: 0, angle: 0 });
    A.len = 500;
    const records = arena.resolveKills(new Map([[A, B], [B, C], [C, A]]));
    const vB = SOL / 5n;
    const vC = SOL / 4n + vB - feeOf(vB);
    expect(records).toEqual([
      { victim: b, killer: c, amount: vB, fee: feeOf(vB) },
      { victim: c, killer: a, amount: vC, fee: feeOf(vC) },
    ]);
    expect(A.value).toBe(SOL / 10n + vC - feeOf(vC));
    expect([...arena.byOwner.keys()]).toEqual([a]);
    await flush(ledger);
    expect(chain.state.seats.get(a)!.balance).toBe(SOL + vC - feeOf(vC));
    expect(chain.state.seats.get(b)!.balance).toBe(SOL - vB);
    expect(chain.state.seats.get(c)!.balance).toBe(SOL + vB - feeOf(vB) - vC);
    expect(conservation(chain)).toBe(0n);
  });

  it('leave: 3 s countdown (still killable), then the value is unlocked without a tx', async () => {
    const { arena, ledger, chain, clock, players } = await arenaSetup(2);
    const [a, b] = players as [string, string];
    const left: unknown[] = [];
    arena.on('left', (...x: unknown[]) => left.push(x));
    arena.join(a, SOL / 10n, { x: 0, y: 0, angle: 0 });
    arena.leave(a);
    clock.advance(SNAKE_LEAVE_MS - STEP_MS);
    arena.tick();
    expect(arena.byOwner.get(a)?.leavingAt).not.toBeNull();
    clock.advance(STEP_MS);
    arena.tick();
    expect(arena.byOwner.has(a)).toBe(false);
    expect(left).toEqual([[a, SOL / 10n]]);
    expect(ledger.account(a)).toMatchObject({ locked: 0n, available: SOL });
    expect(chain.state.nextNonce).toBe(0n);

    arena.join(a, SOL / 10n, { x: -75, y: 60, angle: -Math.PI / 2 });
    arena.join(b, SOL / 10n, { x: 0, y: 0, angle: 0 });
    arena.leave(a);
    for (let i = 0; i < 5; i++) arena.tick();
    expect(arena.byOwner.has(a)).toBe(false);
    expect(arena.byOwner.get(b)!.kills).toBe(1);
  });

  it('disconnect: goes straight for 5 s then leaves like snake_leave; exit request removes the snake at once', async () => {
    const { arena, ledger, chain, clock, players } = await arenaSetup(2);
    const [a, b] = players as [string, string];
    const s = arena.join(a, SOL / 10n, { x: 0, y: 0, angle: 0 });
    arena.disconnected(a);
    arena.input(a, Math.PI / 2, true);
    arena.tick();
    expect(s.angle).toBe(0);
    clock.advance(SNAKE_DISCONNECT_MS);
    arena.tick();
    expect(s.leavingAt).toBe(clock.now() + SNAKE_LEAVE_MS);
    expect(arena.view(null).snakes[0]!.leaving).toBe(true);
    clock.advance(SNAKE_LEAVE_MS);
    arena.tick();
    expect(arena.byOwner.has(a)).toBe(false);
    expect(ledger.account(a).locked).toBe(0n);

    arena.join(b, SOL / 10n, { x: 0, y: 0, angle: 0 });
    chain.state.requestExit(b, 10);
    await ledger.poll();
    expect(arena.byOwner.has(b)).toBe(false);
    expect(ledger.account(b).locked).toBe(0n);
    expect(() => arena.join(b, SOL / 10n)).toThrow(/Sortie/);
  });

  it('a new snake spawns away from the others and heads away from the closest one', async () => {
    const { arena, players } = await arenaSetup(7);
    const others = players.slice(0, 6);
    others.forEach((p, i) => arena.join(p, SOL / 10n, { x: Math.cos(i) * 900, y: Math.sin(i) * 900, angle: i }));
    const s = arena.join(players[6]!, SOL / 10n);
    const head = s.pts[0]!;
    let near = { x: 0, y: 0 };
    let minD = Infinity;
    for (const o of arena.byOwner.values())
      if (o !== s)
        for (const q of o.pts) {
          const d = Math.hypot(q.x - head.x, q.y - head.y);
          if (d < minD) [minD, near] = [d, q];
        }
    expect(minD).toBeGreaterThan(SNAKE.safeSpawn);
    const away = Math.atan2(head.y - near.y, head.x - near.x);
    expect(Math.abs(Math.atan2(Math.sin(s.angle - away), Math.cos(s.angle - away)))).toBeLessThan(0.3);
  });

  it('join checks: stake minimum, available balance, one snake per player', async () => {
    const { arena, players } = await arenaSetup(1);
    const p = players[0]!;
    expect(() => arena.join(p, 1000n)).toThrow(/minimum/);
    expect(() => arena.join(p, 2n * SOL)).toThrow(/insuffisant/);
    arena.join(p, SOL / 10n);
    expect(() => arena.join(p, SOL / 10n)).toThrow(/déjà/);
  });

  it('food adds length; views are culled around the player', async () => {
    const { arena, players } = await arenaSetup(2);
    const [a, b] = players as [string, string];
    const s = arena.join(a, SOL / 10n, { x: 0, y: 0, angle: 0 });
    arena.join(b, SOL / 10n, { x: -2000, y: 0, angle: Math.PI / 2 });
    arena.addFood(11, 0, 5);
    arena.tick();
    expect(s.len).toBeCloseTo(SNAKE.startLen + 5 * SNAKE.foodGain);
    const view = arena.view(a);
    expect(view.you).toBe(s.id);
    expect(view.snakes.map((x) => x.owner)).toEqual([a]);
    expect(view.top.length).toBe(2);
    expect(view.radius).toBe(SNAKE.radius);
  });
});
