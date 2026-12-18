export const RPS_ROUNDS_TO_WIN = 3;
export const RPS_MAX_ROUNDS = 15;
export const RPS_ROUND_MS = 10_000;

export type RpsChoice = 0 | 1 | 2;
export const RPS_NAMES = ['Pierre', 'Feuille', 'Ciseaux'] as const;

export function isRpsChoice(v: unknown): v is RpsChoice {
  return v === 0 || v === 1 || v === 2;
}

export function rpsOutcome(a: number, b: number): 0 | 1 | 2 {
  if (!isRpsChoice(a) || !isRpsChoice(b)) throw new Error(`choix invalide : ${a}, ${b}`);
  return ((a - b + 3) % 3) as 0 | 1 | 2;
}
