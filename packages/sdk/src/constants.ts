import { ARENA_TREASURY } from './evm/artifact';

export const TREASURY: `0x${string}` = ARENA_TREASURY;
export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
export const treasuryIsSet = (): boolean => TREASURY.toLowerCase() !== ZERO_ADDRESS;

export const FEE_BPS = 200n;
export const BPS_DENOM = 10_000n;
export const MIN_DEPOSIT_UNITS = 1_000_000n;
export const EXIT_DELAY_SECS = 60;
export const MAX_NAME = 32;
export const MAX_URL = 128;

export const UNITS_PER_AVAX = 1_000_000_000n;
export const WEI_PER_UNIT = 1_000_000_000n;
export const U64_MAX = (1n << 64n) - 1n;

export const DEFAULT_NETWORK = 'fuji' as const;

export const CLIENT_SEED_MAX = 64;
export const DUEL_RECONNECT_MS = 30_000;
export const SNAKE_MAX_PLAYERS = 30;
export const SNAKE_LEAVE_MS = 3_000;
export const SNAKE_DISCONNECT_MS = 5_000;

export enum GameId {
  Snake = 0,
  Reaction = 1,
  Rps = 2,
  TicTacToe = 3,
  Connect4 = 4,
  Paddle = 5,
  Typing = 6,
  Math = 7,
  Memory = 8,
  Aim = 9,
  Colors = 10,
  OddOne = 11,
  Boxes = 12,
  Tron = 13,
}

export type DuelGame = Exclude<GameId, GameId.Snake>;

export interface GameInfo {
  id: GameId;
  slug: string;
  name: string;
  realtime: boolean;
  description: string;
}

export const GAMES: GameInfo[] = [
  { id: GameId.Snake, slug: 'snake', name: 'Snake Arena', realtime: true, description: 'Grandis et coupe la route aux autres serpents : chaque serpent éliminé te rapporte sa valeur.' },
  { id: GameId.Reaction, slug: 'reflexes', name: 'Duel de réflexes', realtime: false, description: 'Clique dès que l’écran passe au vert, mais gare aux pièges bleus : cliquer dessus fait perdre la manche. Premier à 3.' },
  { id: GameId.Rps, slug: 'pfc', name: 'Pierre-Feuille-Ciseaux', realtime: false, description: 'Choix cachés, révélés ensemble. Le premier à 3 points gagne.' },
  { id: GameId.TicTacToe, slug: 'morpion', name: 'Morpion', realtime: false, description: 'Aligne 3 symboles sur une grille 3×3. Pile ou face pour commencer, 20 s par coup.' },
  { id: GameId.Connect4, slug: 'aligne4', name: 'Aligne 4', realtime: false, description: 'Fais tomber tes jetons et aligne-en 4. Pile ou face pour commencer, 30 s par coup.' },
  { id: GameId.Paddle, slug: 'raquettes', name: 'Raquettes', realtime: true, description: 'Renvoie la balle avec ta raquette : elle accélère à chaque échange. Le premier à 5 points gagne.' },
  { id: GameId.Typing, slug: 'frappe', name: 'Frappe éclair', realtime: false, description: 'Tape la phrase exacte avant ton adversaire : majuscules, chiffres et ponctuation comptent.' },
  { id: GameId.Math, slug: 'calcul', name: 'Calcul mental', realtime: false, description: '10 calculs de plus en plus durs (priorités, parenthèses, divisions) : la première bonne réponse marque.' },
  { id: GameId.Memory, slug: 'memoire', name: 'Mémoire', realtime: false, description: '12 paires à retrouver à tour de rôle, dont des symboles jumeaux de couleurs différentes. Une paire trouvée = tu rejoues.' },
  { id: GameId.Aim, slug: 'viseur', name: 'Viseur', realtime: false, description: 'Une cible après l’autre, de plus en plus petites : le premier à 20 cibles touchées gagne.' },
  { id: GameId.Colors, slug: 'couleurs', name: 'Couleurs', realtime: false, description: 'Clique la couleur de l’encre… ou celle du mot quand la consigne change. 15 questions, la première bonne réponse marque.' },
  { id: GameId.OddOne, slug: 'intrus', name: 'Intrus', realtime: false, description: 'Trouve le symbole différent avant ton adversaire. 10 grilles de plus en plus grandes et colorées : l’intrus peut être à l’envers ou plus petit.' },
  { id: GameId.Boxes, slug: 'pipopipette', name: 'Pipopipette', realtime: false, description: 'Tracez des traits à tour de rôle : fermer une case la gagne et fait rejouer.' },
  { id: GameId.Tron, slug: 'motos', name: 'Motos', realtime: true, description: 'Ta moto laisse un mur derrière elle et accélère pendant la manche : le premier qui percute un mur perd. Premier à 3.' },
];

export const DUEL_GAMES: readonly DuelGame[] = GAMES.filter((g) => g.id !== GameId.Snake).map((g) => g.id as DuelGame);

export function isDuelGame(g: unknown): g is DuelGame {
  return typeof g === 'number' && Number.isInteger(g) && g >= GameId.Reaction && g <= GameId.Tron;
}

export function gameInfo(id: GameId): GameInfo {
  const g = GAMES[id];
  if (!g || g.id !== id) throw new Error(`Jeu inconnu : ${id}`);
  return g;
}

export function gameBySlug(slug: string): GameInfo | undefined {
  return GAMES.find((g) => g.slug === slug);
}

export const GAME_NAMES = Object.fromEntries(GAMES.map((g) => [g.id, g.name])) as Record<GameId, string>;

export const ARENA_ERRORS = [
  'VaultClosed',
  'DepositTooLow',
  'RefereeCannotPlay',
  'InvalidAmount',
  'InsufficientBalance',
  'SameSeat',
  'UnknownPlayer',
  'BadNonce',
  'ExitAlreadyRequested',
  'ExitNotRequested',
  'ExitTooEarly',
  'NothingToWithdraw',
  'NameTooLong',
  'UrlTooLong',
  'NotReferee',
  'TransferFailed',
  'Reentrancy',
] as const;

export type ArenaErrorName = (typeof ARENA_ERRORS)[number];

export const ARENA_ERROR_MESSAGES: Record<ArenaErrorName, string> = {
  VaultClosed: "Ce coffre n'accepte plus de dépôts.",
  DepositTooLow: 'Dépôt inférieur au minimum du coffre.',
  RefereeCannotPlay: 'Le serveur de jeu ne peut pas jouer dans son propre coffre.',
  InvalidAmount: 'Montant invalide.',
  InsufficientBalance: 'Solde insuffisant.',
  SameSeat: 'Le gagnant et le perdant sont le même joueur.',
  UnknownPlayer: "Ce joueur n'a pas de place dans ce coffre.",
  BadNonce: 'Numéro de séquence incorrect.',
  ExitAlreadyRequested: 'Sortie déjà demandée.',
  ExitNotRequested: "Aucune sortie n'a été demandée.",
  ExitTooEarly: 'Trop tôt : attends la fin du délai de sortie.',
  NothingToWithdraw: 'Rien à retirer.',
  NameTooLong: 'Nom trop long.',
  UrlTooLong: 'URL trop longue.',
  NotReferee: "Seul le serveur de jeu peut faire cette opération.",
  TransferFailed: "Le paiement vers ce wallet a échoué.",
  Reentrancy: 'Opération refusée (appel imbriqué).',
};

export function isArenaError(name: unknown): name is ArenaErrorName {
  return typeof name === 'string' && (ARENA_ERRORS as readonly string[]).includes(name);
}

export function arenaErrorFromText(text: string): ArenaErrorName | null {
  for (const name of ARENA_ERRORS) if (new RegExp(`\\b${name}\\b`).test(text)) return name;
  return null;
}
