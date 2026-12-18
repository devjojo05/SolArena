export const BOXES_N = 4;
export const BOXES_H = (BOXES_N + 1) * BOXES_N;
export const BOXES_LINES = BOXES_H + BOXES_N * (BOXES_N + 1);
export const BOXES_COUNT = BOXES_N * BOXES_N;
export const BOXES_MOVE_MS = 25_000;

export function boxEdges(box: number): [number, number, number, number] {
  const r = Math.floor(box / BOXES_N);
  const c = box % BOXES_N;
  const v = BOXES_H + r * (BOXES_N + 1) + c;
  return [r * BOXES_N + c, (r + 1) * BOXES_N + c, v, v + 1];
}

export function lineBoxes(line: number): number[] {
  const out: number[] = [];
  if (line < BOXES_H) {
    const r = Math.floor(line / BOXES_N);
    const c = line % BOXES_N;
    if (r > 0) out.push((r - 1) * BOXES_N + c);
    if (r < BOXES_N) out.push(r * BOXES_N + c);
  } else {
    const l = line - BOXES_H;
    const r = Math.floor(l / (BOXES_N + 1));
    const c = l % (BOXES_N + 1);
    if (c > 0) out.push(r * BOXES_N + c - 1);
    if (c < BOXES_N) out.push(r * BOXES_N + c);
  }
  return out;
}

export function boxSides(lines: ArrayLike<number>, box: number): number {
  return boxEdges(box).filter((e) => lines[e] !== 0).length;
}

export function emptyBoxes(): { lines: number[]; boxes: number[] } {
  return { lines: new Array<number>(BOXES_LINES).fill(0), boxes: new Array<number>(BOXES_COUNT).fill(0) };
}

export function boxesPlay(
  lines: ArrayLike<number>,
  boxes: ArrayLike<number>,
  line: number,
  mark: 1 | 2,
): { lines: number[]; boxes: number[]; closed: number[] } | null {
  if (!Number.isInteger(line) || line < 0 || line >= BOXES_LINES || lines[line] !== 0) return null;
  const L = Array.from(lines);
  const B = Array.from(boxes);
  L[line] = mark;
  const closed: number[] = [];
  for (const b of lineBoxes(line)) {
    if (B[b] === 0 && boxSides(L, b) === 4) {
      B[b] = mark;
      closed.push(b);
    }
  }
  return { lines: L, boxes: B, closed };
}
