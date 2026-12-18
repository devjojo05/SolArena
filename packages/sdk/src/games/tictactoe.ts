export const TTT_MOVE_MS = 20_000;

export const TTT_LINES: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function tttWinningLine(board: ArrayLike<number>): readonly [number, number, number] | null {
  if (board.length !== 9) throw new Error('la grille doit avoir 9 cases');
  for (const line of TTT_LINES) {
    const v = board[line[0]];
    if ((v === 1 || v === 2) && v === board[line[1]] && v === board[line[2]]) return line;
  }
  return null;
}

export function tttWinner(board: ArrayLike<number>): 0 | 1 | 2 | 3 {
  const line = tttWinningLine(board);
  if (line) return board[line[0]] as 1 | 2;
  for (let i = 0; i < 9; i++) if (board[i] === 0) return 0;
  return 3;
}
