export const C4_COLS = 7;
export const C4_ROWS = 6;
export const C4_CELLS = C4_COLS * C4_ROWS;
export const C4_MOVE_MS = 30_000;

export const c4Index = (row: number, col: number): number => row * C4_COLS + col;

export function emptyConnect4(): number[] {
  return new Array<number>(C4_CELLS).fill(0);
}

function checkBoard(board: ArrayLike<number>): void {
  if (board.length !== C4_CELLS) throw new Error(`la grille doit avoir ${C4_CELLS} cases`);
}

export function connect4LandingRow(board: ArrayLike<number>, col: number): number {
  checkBoard(board);
  if (!Number.isInteger(col) || col < 0 || col >= C4_COLS) return -1;
  for (let row = C4_ROWS - 1; row >= 0; row--) if (board[c4Index(row, col)] === 0) return row;
  return -1;
}

export function connect4Drop(board: ArrayLike<number>, col: number, player: 1 | 2): { board: number[]; row: number } | null {
  if (player !== 1 && player !== 2) throw new Error(`joueur invalide : ${player}`);
  const row = connect4LandingRow(board, col);
  if (row < 0) return null;
  const next = Array.from(board);
  next[c4Index(row, col)] = player;
  return { board: next, row };
}

export const drop = connect4Drop;

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

export function connect4WinningCells(board: ArrayLike<number>): number[] | null {
  checkBoard(board);
  for (let row = 0; row < C4_ROWS; row++) {
    for (let col = 0; col < C4_COLS; col++) {
      const v = board[c4Index(row, col)];
      if (v !== 1 && v !== 2) continue;
      for (const [dr, dc] of DIRS) {
        const endR = row + 3 * dr;
        const endC = col + 3 * dc;
        if (endR < 0 || endR >= C4_ROWS || endC < 0 || endC >= C4_COLS) continue;
        const cells = [0, 1, 2, 3].map((k) => c4Index(row + k * dr, col + k * dc));
        if (cells.every((i) => board[i] === v)) return cells;
      }
    }
  }
  return null;
}

export function connect4Winner(board: ArrayLike<number>): 0 | 1 | 2 | 3 {
  const cells = connect4WinningCells(board);
  if (cells) return board[cells[0]!] as 1 | 2;
  for (let i = 0; i < C4_CELLS; i++) if (board[i] === 0) return 0;
  return 3;
}
