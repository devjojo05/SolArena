import { CLIENT_SEED_MAX, GameId, U64_MAX, isDuelGame, type DuelGame } from './constants';
import { AIM_MAX_SHOTS, type AimTarget } from './games/aim';
import { BOXES_LINES } from './games/boxes';
import { COLORS_COUNT, COLORS_QUESTION_COUNT, type ColorsRule } from './games/colors';
import { C4_COLS } from './games/connect4';
import { MEMORY_CARDS } from './games/memory';
import { ODD_MAX_SIZE, ODD_ROUNDS, type OddGrid } from './games/oddone';
import { isRpsChoice, type RpsChoice } from './games/rps';
import { isTronDir, type TronDir } from './games/tron';
import { TYPING_MAX_TEXT } from './games/typing';
import { getAddress } from 'viem';
import { isAddressString } from './format';

export type Amount = string;
export type Addr = string;
export type Hex = string;

export type DuelAction =
  | { kind: 'click'; ms?: number }
  | { kind: 'rps'; choice: RpsChoice }
  | { kind: 'ttt'; cell: number }
  | { kind: 'c4'; col: number }
  | { kind: 'paddle'; y: number }
  | { kind: 'type'; text: string }
  | { kind: 'math'; answer: number }
  | { kind: 'flip'; card: number }
  | { kind: 'aim'; x: number; y: number; target: number }
  | { kind: 'color'; choice: number; q: number }
  | { kind: 'odd'; cell: number; round: number }
  | { kind: 'line'; line: number }
  | { kind: 'dir'; dir: TronDir };

export type DuelActionKind = DuelAction['kind'];

export const DUEL_ACTION_KIND: Record<DuelGame, DuelActionKind> = {
  [GameId.Reaction]: 'click',
  [GameId.Rps]: 'rps',
  [GameId.TicTacToe]: 'ttt',
  [GameId.Connect4]: 'c4',
  [GameId.Paddle]: 'paddle',
  [GameId.Typing]: 'type',
  [GameId.Math]: 'math',
  [GameId.Memory]: 'flip',
  [GameId.Aim]: 'aim',
  [GameId.Colors]: 'color',
  [GameId.OddOne]: 'odd',
  [GameId.Boxes]: 'line',
  [GameId.Tron]: 'dir',
};

export type ClientMessage =
  | { t: 'auth'; address: Addr; signature: Hex }
  | { t: 'refresh' }
  | { t: 'withdraw'; amount: Amount }
  | { t: 'faucet' }
  | { t: 'lobby_subscribe' }
  | { t: 'duel_create'; game: DuelGame; stake: Amount; clientSeed: string; private: boolean }
  | { t: 'duel_cancel'; id: string }
  | { t: 'duel_join'; id: string; clientSeed: string }
  | { t: 'duel_watch'; id: string }
  | { t: 'duel_rematch'; id: string }
  | { t: 'duel_action'; id: string; action: DuelAction }
  | { t: 'snake_join'; stake: Amount }
  | { t: 'snake_input'; angle: number; boost: boolean }
  | { t: 'snake_leave' }
  | { t: 'snake_spectate' };

export type ClientMessageType = ClientMessage['t'];
export type ClientMessageOf<T extends ClientMessageType> = Extract<ClientMessage, { t: T }>;

export type DuelRole = 'creator' | 'opponent';
export type DuelStatus = 'open' | 'playing' | 'finished' | 'cancelled';
export type Score = { creator: number; opponent: number };

export type PerRole<T> = { creator: T; opponent: T };

export interface CoinToss {
  phase: 'coin' | 'play';
  first: DuelRole;
}

export interface ReactionData {
  round: number;
  score: Score;
  phase: 'waiting' | 'fake' | 'go' | 'result';
  times?: PerRole<number | null>;
  lastWinner?: DuelRole | null;
  lastReason?: 'click' | 'false_start' | 'decoy' | 'too_fast' | 'timeout' | 'tie';
}

export interface RpsData {
  round: number;
  score: Score;
  phase: 'pick' | 'reveal';
  played: PerRole<boolean>;
  lastChoices?: PerRole<RpsChoice | null>;
  lastWinner?: DuelRole | null;
}

export interface TicTacToeData extends CoinToss {
  board: number[];
  turn: DuelRole;
  lastMove?: number;
}

export interface Connect4Data extends CoinToss {
  board: number[];
  turn: DuelRole;
  lastMove?: { col: number; row: number };
}

export interface PaddleData {
  score: Score;
  ball: { x: number; y: number; vx: number; vy: number };
  paddles: { creator: number; opponent: number };
  serveAt?: number;
}

export interface TypingData {
  sentence: string;
  progress: { creator: number; opponent: number };
  startedAt?: number;
}

export interface MathData {
  index: number;
  question: string;
  score: Score;
  lockedUntil?: { creator: number; opponent: number };
  last?: { question: string; answer: number; winner: DuelRole | null };
}

export interface MemoryData extends CoinToss {
  cards: (number | null)[];
  matchedBy: (0 | 1 | 2)[];
  turn: DuelRole;
  score: Score;
  flipped: number[];
  timeouts?: Score;
}

export interface AimData {
  started: boolean;
  score: Score;
  misses: Score;
  index: PerRole<number>;
  targets?: PerRole<AimTarget[]>;
}

export interface ColorsData {
  index: number;
  question?: { word: number; ink: number; order: number[]; rule: ColorsRule };
  score: Score;
  lockedUntil?: PerRole<number>;
  last?: { answer: number; rule: ColorsRule; winner: DuelRole | null };
}

export interface OddData {
  round: number;
  grid?: OddGrid;
  score: Score;
  lockedUntil?: PerRole<number>;
  misses?: PerRole<number[]>;
  last?: { cell: number; size: number; winner: DuelRole | null };
}

export interface BoxesData extends CoinToss {
  lines: number[];
  boxes: number[];
  turn: DuelRole;
  score: Score;
  lastLine?: number;
}

export interface TronData {
  round: number;
  score: Score;
  phase: 'countdown' | 'run' | 'result';
  tick: number;
  paths: PerRole<[number, number][]>;
  dirs: PerRole<TronDir>;
  crashed?: PerRole<boolean>;
  lastWinner?: DuelRole | null;
}

export interface DuelDataMap {
  [GameId.Reaction]: ReactionData;
  [GameId.Rps]: RpsData;
  [GameId.TicTacToe]: TicTacToeData;
  [GameId.Connect4]: Connect4Data;
  [GameId.Paddle]: PaddleData;
  [GameId.Typing]: TypingData;
  [GameId.Math]: MathData;
  [GameId.Memory]: MemoryData;
  [GameId.Aim]: AimData;
  [GameId.Colors]: ColorsData;
  [GameId.OddOne]: OddData;
  [GameId.Boxes]: BoxesData;
  [GameId.Tron]: TronData;
}

export interface DuelResult {
  winner: Addr | null;
  amount: Amount;
  fee: Amount;
  serverSeed: Hex;
  creatorSeed: string;
  opponentSeed: string;
  detail: string;
}

export interface RematchState {
  offeredBy: DuelRole | null;
  nextId?: string;
}

export interface DuelStateOf<G extends DuelGame> {
  t: 'duel_state';
  id: string;
  game: G;
  stake: Amount;
  creator: Addr;
  opponent: Addr | null;
  status: DuelStatus;
  private: boolean;
  serverSeedHash: Hex;
  deadline: number | null;
  data: DuelDataMap[G] | null;
  result?: DuelResult;
  rematch?: RematchState;
  away?: { creator: number | null; opponent: number | null };
}

export type DuelStateMessage = { [G in DuelGame]: DuelStateOf<G> }[DuelGame];

export interface LobbyChallenge {
  id: string;
  game: DuelGame;
  stake: Amount;
  creator: Addr;
  createdAt: number;
  serverSeedHash: Hex;
}

export interface SnakeView {
  id: number;
  owner: Addr;
  label: string;
  value: Amount;
  len: number;
  leaving: boolean;
  pts: [number, number][];
}

export type TxOp = 'settle' | 'cash_out';
export type TxStatus = 'queued' | 'sent' | 'confirmed' | 'failed';

export type ServerMessage =
  | {
      t: 'hello';
      challenge: string;
      mode: 'evm' | 'mock';
      network: string;
      chainId: number;
      vault: Addr;
      referee: Addr;
      treasury: Addr;
      feeBps: number;
    }
  | { t: 'authed'; address: Addr }
  | {
      t: 'account';
      chain: Amount;
      projected: Amount;
      locked: Amount;
      available: Amount;
      exiting: boolean;
      stats: { won: Amount; lost: Amount; games: number };
    }
  | { t: 'tx'; op: TxOp; status: TxStatus; signature?: string; amount: Amount; game?: GameId; error?: string }
  | { t: 'lobby'; challenges: LobbyChallenge[]; online: number; snakePlayers: number }
  | DuelStateMessage
  | {
      t: 'snake_state';
      tick: number;
      you: number | null;
      snakes: SnakeView[];
      food: [number, number, number][];
      top: { owner: Addr; value: Amount; kills: number }[];
      radius: number;
    }
  | { t: 'snake_dead'; killer: Addr; amount: Amount }
  | { t: 'snake_left'; amount: Amount }
  | { t: 'error'; message: string; code?: string };

export type ServerMessageType = ServerMessage['t'];
export type ServerMessageOf<T extends ServerMessageType> = Extract<ServerMessage, { t: T }>;

export const MAX_CLIENT_MESSAGE_BYTES = 4096;
export const MAX_DUEL_ID = 64;
export const MAX_AMOUNT_DIGITS = 20;

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isUnit = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const LONE_SURROGATE = /\p{Surrogate}/u;
const isText = (v: unknown, min: number, max: number): v is string =>
  typeof v === 'string' && v.length >= min && v.length <= max && !LONE_SURROGATE.test(v);

export function isAmountString(v: unknown): v is Amount {
  return typeof v === 'string' && v.length <= MAX_AMOUNT_DIGITS && /^[1-9]\d*$/.test(v) && BigInt(v) <= U64_MAX;
}

export const isSignatureHex = (v: unknown): v is Hex => typeof v === 'string' && /^0x[0-9a-fA-F]{130}$/.test(v);

export const isDuelId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);
const isSeed = (v: unknown): v is string => isText(v, 0, CLIENT_SEED_MAX);

function parseAction(a: unknown): DuelAction | null {
  if (!isObj(a)) return null;
  switch (a.kind) {
    case 'click':
      return isInt(a.ms, 0, 60_000) ? { kind: 'click', ms: a.ms } : { kind: 'click' };
    case 'rps':
      return isRpsChoice(a.choice) ? { kind: 'rps', choice: a.choice } : null;
    case 'ttt':
      return isInt(a.cell, 0, 8) ? { kind: 'ttt', cell: a.cell } : null;
    case 'c4':
      return isInt(a.col, 0, C4_COLS - 1) ? { kind: 'c4', col: a.col } : null;
    case 'paddle':
      return isUnit(a.y) ? { kind: 'paddle', y: a.y } : null;
    case 'type':
      return isText(a.text, 0, TYPING_MAX_TEXT) ? { kind: 'type', text: a.text } : null;
    case 'math':
      return typeof a.answer === 'number' && Number.isSafeInteger(a.answer) ? { kind: 'math', answer: a.answer } : null;
    case 'flip':
      return isInt(a.card, 0, MEMORY_CARDS - 1) ? { kind: 'flip', card: a.card } : null;
    case 'aim':
      return isUnit(a.x) && isUnit(a.y) && isInt(a.target, 0, AIM_MAX_SHOTS - 1)
        ? { kind: 'aim', x: a.x, y: a.y, target: a.target }
        : null;
    case 'color':
      return isInt(a.choice, 0, COLORS_COUNT - 1) && isInt(a.q, 0, COLORS_QUESTION_COUNT - 1) ? { kind: 'color', choice: a.choice, q: a.q } : null;
    case 'odd':
      return isInt(a.cell, 0, ODD_MAX_SIZE * ODD_MAX_SIZE - 1) && isInt(a.round, 0, ODD_ROUNDS - 1) ? { kind: 'odd', cell: a.cell, round: a.round } : null;
    case 'line':
      return isInt(a.line, 0, BOXES_LINES - 1) ? { kind: 'line', line: a.line } : null;
    case 'dir':
      return isTronDir(a.dir) ? { kind: 'dir', dir: a.dir } : null;
    default:
      return null;
  }
}

function validate(m: Obj): ClientMessage | null {
  switch (m.t) {
    case 'auth':
      return isAddressString(m.address) && isSignatureHex(m.signature) ? { t: 'auth', address: getAddress(m.address), signature: m.signature } : null;
    case 'refresh':
    case 'faucet':
    case 'lobby_subscribe':
    case 'snake_leave':
    case 'snake_spectate':
      return { t: m.t };
    case 'withdraw':
      return isAmountString(m.amount) ? { t: 'withdraw', amount: m.amount } : null;
    case 'duel_create': {
      if (!isDuelGame(m.game) || !isAmountString(m.stake) || !isSeed(m.clientSeed)) return null;
      if (m.private !== undefined && typeof m.private !== 'boolean') return null;
      return { t: 'duel_create', game: m.game, stake: m.stake, clientSeed: m.clientSeed, private: m.private === true };
    }
    case 'duel_cancel':
    case 'duel_watch':
    case 'duel_rematch':
      return isDuelId(m.id) ? { t: m.t, id: m.id } : null;
    case 'duel_join':
      return isDuelId(m.id) && isSeed(m.clientSeed) ? { t: 'duel_join', id: m.id, clientSeed: m.clientSeed } : null;
    case 'duel_action': {
      if (!isDuelId(m.id)) return null;
      const action = parseAction(m.action);
      return action ? { t: 'duel_action', id: m.id, action } : null;
    }
    case 'snake_join':
      return isAmountString(m.stake) ? { t: 'snake_join', stake: m.stake } : null;
    case 'snake_input':
      return typeof m.angle === 'number' && Number.isFinite(m.angle) && typeof m.boost === 'boolean'
        ? { t: 'snake_input', angle: m.angle, boost: m.boost }
        : null;
    default:
      return null;
  }
}

export function parseClientMessage(raw: string): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > MAX_CLIENT_MESSAGE_BYTES) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  return isObj(v) ? validate(v) : null;
}

export function encodeMessage(m: ClientMessage | ServerMessage): string {
  return JSON.stringify(m);
}

export function duelRoleOf(d: { creator: Addr; opponent: Addr | null }, pubkey: Addr | null | undefined): DuelRole | null {
  if (!pubkey) return null;
  if (d.creator === pubkey) return 'creator';
  if (d.opponent === pubkey) return 'opponent';
  return null;
}
