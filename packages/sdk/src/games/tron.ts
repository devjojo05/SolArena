export const TRON_W = 48;
export const TRON_H = 32;
export const TRON_TICK_HZ = 12;
export const TRON_MAX_HZ = 20;
export const TRON_SPEEDUP_TICKS = 50;
export const TRON_ROUNDS_TO_WIN = 3;
export const TRON_MAX_ROUNDS = 9;
export const TRON_COUNTDOWN_MS = 1600;
export const TRON_RESULT_MS = 1800;
export const TRON_MAX_ROUND_TICKS = 90 * TRON_TICK_HZ;
export const TRON_QUEUE = 2;

export function tronHz(tick: number): number {
  return Math.min(TRON_MAX_HZ, TRON_TICK_HZ + Math.floor(Math.max(0, tick) / TRON_SPEEDUP_TICKS));
}

export function tronStepMs(tick: number): number {
  return 1000 / tronHz(tick);
}

export type TronDir = 0 | 1 | 2 | 3;
export const TRON_DX = [0, 1, 0, -1] as const;
export const TRON_DY = [-1, 0, 1, 0] as const;

export interface TronCycle {
  x: number;
  y: number;
  dir: TronDir;
}

export function isTronDir(v: unknown): v is TronDir {
  return v === 0 || v === 1 || v === 2 || v === 3;
}

export function tronStart(role: 'creator' | 'opponent'): TronCycle {
  return role === 'creator' ? { x: 8, y: 10, dir: 1 } : { x: TRON_W - 9, y: TRON_H - 11, dir: 3 };
}

export function tronCanTurn(current: TronDir, next: TronDir): boolean {
  return next !== current && (next + 2) % 4 !== current;
}

export const tronCell = (x: number, y: number) => y * TRON_W + x;

export function tronBlocked(grid: Uint8Array, x: number, y: number): boolean {
  return x < 0 || y < 0 || x >= TRON_W || y >= TRON_H || grid[tronCell(x, y)] !== 0;
}

export function tronStep(
  grid: Uint8Array,
  a: TronCycle,
  b: TronCycle,
): { a: TronCycle; b: TronCycle; crashA: boolean; crashB: boolean } {
  const na: TronCycle = { x: a.x + TRON_DX[a.dir], y: a.y + TRON_DY[a.dir], dir: a.dir };
  const nb: TronCycle = { x: b.x + TRON_DX[b.dir], y: b.y + TRON_DY[b.dir], dir: b.dir };
  let crashA = tronBlocked(grid, na.x, na.y);
  let crashB = tronBlocked(grid, nb.x, nb.y);
  if (na.x === nb.x && na.y === nb.y) crashA = crashB = true;
  if (!crashA) grid[tronCell(na.x, na.y)] = 1;
  if (!crashB) grid[tronCell(nb.x, nb.y)] = 2;
  return { a: crashA ? a : na, b: crashB ? b : nb, crashA, crashB };
}

export function tronGrid(paths: { creator: [number, number][]; opponent: [number, number][] }): Uint8Array {
  const grid = new Uint8Array(TRON_W * TRON_H);
  const fill = (path: [number, number][], mark: number) => {
    for (let i = 0; i < path.length; i++) {
      const [x1, y1] = path[i]!;
      const [x0, y0] = i > 0 ? path[i - 1]! : path[i]!;
      const sx = Math.sign(x1 - x0);
      const sy = Math.sign(y1 - y0);
      let x = x0;
      let y = y0;
      for (let n = 0; n <= TRON_W + TRON_H; n++) {
        if (x >= 0 && y >= 0 && x < TRON_W && y < TRON_H) grid[tronCell(x, y)] = mark;
        if (x === x1 && y === y1) break;
        x += sx;
        y += sy;
      }
    }
  };
  fill(paths.creator, 1);
  fill(paths.opponent, 2);
  return grid;
}
