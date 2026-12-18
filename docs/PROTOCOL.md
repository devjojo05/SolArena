# SolArena: protocol specification v3 (source of truth)

Architecture: **the games run on the website** (a Node game server + a static web app). **The Avalanche C-Chain only handles the money**: a small immutable Solidity contract (the "vault", `contracts/Arena.sol`) holds players' AVAX in escrow. Players deposit into the vault, play games on the site, and the game server records each result on-chain (the loser's seat pays the winner's seat, 2% of the amount goes to the treasury). Withdrawals are paid by the contract straight to the player's wallet. The server **can never send money to itself or anywhere else**, and if it disappears players get their money back alone (`requestExit` then `forceExit` after 60 s).

Every component (contract, TS SDK, game server, web app) MUST follow this file. Shared vectors are in `docs/test-vectors.json`.

## 0. Constants

| Name | Value |
|---|---|
| TREASURY | `0x30C33f0990F0E58f7e4845A4fEbdB75eF125C4d1`, `address public constant` in `contracts/Arena.sol`, nothing can change it. A fork sets its own; the server refuses to run on Fuji/Avalanche while it is `0x000…000` |
| FEE_BPS / BPS_DENOM | `200` / `10_000` (2 %), hardcoded |
| UNIT | `1 gwei` = 1 nAVAX = 10⁻⁹ AVAX. Every amount in the contract, the server and the WebSocket protocol is a count of nAVAX (`uint64` on-chain, `bigint` in TS, decimal string on the wire). `deposit` requires `msg.value` to be a multiple of UNIT |
| MIN_DEPOSIT_FLOOR | `1_000_000` (0.001 AVAX), the lower bound for a vault's `minDeposit` |
| EXIT_DELAY | `60` s |
| MAX_NAME / MAX_URL | `32` / `128` bytes |
| Networks | `avalanche` (chainId 43114), `fuji` (43113, default), `local` (Hardhat, 31337) |
| Compiler | solc `0.8.39`, optimizer 200 runs, evmVersion `shanghai`, no immutables: the runtime code is byte-identical for every deployment, `ARENA_RUNTIME_HASH = keccak256(runtime code)` |

`fee(amount) = floor(amount * 200 / 10000)`. There is no admin key, no proxy, no pause, no setter for the fee or the treasury.

**Fee rule**: each win (`settle`) moves `amount` from the loser's seat; the winner's seat receives `amount - fee(amount)`, and TREASURY receives `fee(amount)` (paid in the same transaction). Deposits, withdrawals, draws and cancellations pay no fee (draws and cancellations never reach the chain).

## 1. Contract state

One contract = one vault. The deployer (`msg.sender` of the constructor) is the **referee**, the game server's signing key.

Vault: `referee`, `open` (accepting deposits), `minDeposit`, `nextNonce` (sequence number for `settle` / `cashOut`, exactly-once), `totalBalance` (sum of all seat balances), `createdAt`, `name` (≤ 32 bytes), `url` (≤ 128 bytes, the `wss://` game server URL), `players[]` (every address that ever deposited). Invariant: `address(this).balance == totalBalance * UNIT`.

`Seat { uint64 balance; uint64 deposited; uint64 withdrawn; uint64 won /* net of fees */; uint64 lost; uint32 games; uint64 exitRequestedAt /* 0 = none */; bool exists }`, one per player address.

## 2. Functions

1. `constructor(uint64 minDeposit, string name, string url)`: checks `minDeposit ≥ MIN_DEPOSIT_FLOOR`, name/url length. `open = true`, `nextNonce = 0`.
2. `update(bool open, string url)`: referee only. Emits `VaultUpdated(open, url)`.
3. `deposit()` payable: checks `open`, `msg.sender ≠ referee` (the server can never hold a seat in its own vault), `msg.value % UNIT == 0`, `amount = msg.value / UNIT ≥ minDeposit`. Creates the seat on first deposit. `balance += amount`, `deposited += amount`, `exitRequestedAt = 0`, `totalBalance += amount`. Emits `Deposited(player, amount)`.
4. `settle(uint64 nonce, address winner, address loser, uint64 amount, uint8 game, uint64 gameId)`: referee only. Checks `nonce == nextNonce`, `winner ≠ loser`, both seats exist, `amount > 0`, `loser.balance ≥ amount`. Effects: `f = fee(amount)`; loser `balance -= amount`, `lost += amount`; winner `balance += amount − f`, `won += amount − f`; both `games += 1`; `totalBalance -= f`; `nextNonce += 1`; pays `f` to TREASURY. Emits `Settled(nonce, winner, loser, amount, fee, game, gameId)`.
5. `cashOut(uint64 nonce, address player, uint64 amount)`: referee only. Checks `nonce == nextNonce`, seat exists, `0 < amount ≤ balance`. `balance -= amount`, `withdrawn += amount`, `totalBalance -= amount`, `exitRequestedAt = 0` if the balance reaches 0, `nextNonce += 1`; pays `amount` to `player` (never another address). Emits `CashedOut(nonce, player, amount)`.
6. `requestExit()`: the player. Checks `balance > 0`, `exitRequestedAt == 0`. Sets `exitRequestedAt = block.timestamp`. Emits `ExitRequested(player, requestedAt)`.
7. `forceExit()`: the player. Checks `exitRequestedAt ≠ 0`, `now ≥ exitRequestedAt + EXIT_DELAY`, `balance > 0`. Pays the full balance to the player (no nonce, no fee), `withdrawn += balance`, `exitRequestedAt = 0`. Emits `ForcedExit(player, amount)`.
8. Views: `seatOf(player)`, `playerCount()`, `getSeats(start, count) → (address[], Seat[])`, `info() → Info{referee, open, minDeposit, nextNonce, totalBalance, createdAt, playerCount, name, url}`, and the public state variables.

`receive()` reverts: AVAX only enters through `deposit`. `deposit`, `settle`, `cashOut` and `forceExit` are `nonReentrant`; payments use `call` after all state changes and revert with `TransferFailed` if the recipient refuses.

Game ids used in `settle.game` (the contract does not interpret them, it only logs them): see `GameId` (section 6).

Errors (custom errors, names shared with the SDK `ARENA_ERRORS`, French messages in `ARENA_ERROR_MESSAGES`): VaultClosed, DepositTooLow, RefereeCannotPlay, InvalidAmount, InsufficientBalance, SameSeat, UnknownPlayer, BadNonce, ExitAlreadyRequested, ExitNotRequested, ExitTooEarly, NothingToWithdraw, NameTooLong, UrlTooLong, NotReferee, TransferFailed, Reentrancy.

Security notes: AVAX can leave the vault only to TREASURY (fee) or to the seat's own player (`cashOut` / `forceExit`). The app refuses to deposit into a contract whose `keccak256(code) ≠ ARENA_RUNTIME_HASH`; the server checks the same hash and that `referee` is its own key before using a vault.

## 3. Game server: balances (off-chain view of on-chain money)

The server is the only sender of `settle` and `cashOut`. For each player it keeps:
- `chain`: last confirmed seat balance (polled every 3 s through `readAllSeats` / `getSeats`, and right away when the client sends `refresh` after a deposit);
- `projected` = `chain` + effect of queued, not yet confirmed operations;
- `locked` = stakes currently engaged in games (open challenges, running duels, snake value);
- `available` = `projected - locked`. A stake or a withdrawal is only accepted if `available ≥ amount`.

On-chain queue: one ordered queue (settle/cashOut). The nonce is assigned **at send time** from the server's tracked `nextNonce`; before sending, the server writes `{nonce, op}` to a journal file (`data/journal.jsonl`, scoped by network and vault, gitignored). Each op is first simulated (`estimateContractGas`): a contract error is permanent. On restart it reads `nextNonce`: journal items with a lower nonce were applied, others are re-sent. Retries reuse the same account nonce with fees bumped ×1.25. Retries are therefore exactly-once. An op that fails for good (e.g. the loser emptied their seat with forceExit) is dropped and logged, and the balances are reconciled from the chain.

Vault resolution at start: `ARENA_ADDRESS`, else `data/arena-<network>-<referee>.json`, else the server waits until its key holds AVAX and deploys a new vault (`minDeposit`, `VAULT_NAME`, `PUBLIC_URL`), then saves its address. A vault is used only if its code hash is `ARENA_RUNTIME_HASH` and its `referee` is the server key. At start the server calls `update(true, PUBLIC_URL)` if `open` or `url` differ.

Exit: when the server sees `exitRequestedAt ≠ 0` on a seat, the player is "exiting": open challenges are cancelled, a running duel counts as a loss (forfeit, settled right away), their snake leaves the arena (value back to balance), and they cannot start anything new.

## 4. Games (all server-authoritative)

**No casino games** (no pure-luck games: no coin flip, dice, roulette, slots, cards for money). Every game is a skill **mini-game** between players. Randomness is only used to generate fair content (positions, questions, layouts, delays) that is **the same for both players**, and for a coin toss that only decides **who starts** in turn-based games (Morpion, Aligne 4, Mémoire, Pipopipette): `firstPlayer(R)` = creator if `stream(R, 0xfffffff0)[0]` is even, else opponent. The app shows the toss as a 2.6 s animation (`COIN_FLIP_MS`) before the first move; it never decides the winner.

Fair content randomness: when a challenge is created the server draws `serverSeed` (32 random bytes) and publishes `serverSeedHash = sha256(serverSeed)`. Each player sends a `clientSeed` (string ≤ 64). `R = sha256(serverSeed || utf8(creatorSeed) || utf8(opponentSeed))` (see `fair` in test-vectors). Derived stream: `stream(R, i) = sha256(R || u32le(i))`. All content generators live in the SDK (`packages/sdk/src/games/*`) and are deterministic functions of `R`, so the server and the app use the same code. After the game the server reveals `serverSeed`; the app recomputes the content and shows "Vérifié ✓".

Common duel rules: 1 vs 1, same stake for both. Win → `settle(loser → winner, amount = stake)`: the winner gets 98 % of the loser's stake. Draw → stakes unlocked, nothing on-chain. A disconnected player has 30 s to come back, otherwise they forfeit. Challenges can be public (lobby) or private (`private: true`, joinable only through the link `#/duel/<id>`). After a finished duel, either player can offer a **rematch** (same stake, the other accepts).

| id | Game (French UI name) | Rules |
|---|---|---|
| 0 | **Snake Arena** | See below (real-time arena, up to 30 players). |
| 1 | **Duel de réflexes** (Reaction) | First to 3 rounds (max 9 rounds, then the leader wins, equal → draw). Each round: "Attends…" then "GO !" (green) after `reactionDelayMs(R, round) = 2000 + (u16le(stream(R,round)[0..2]) % 4000)` ms. From the 2nd round, a blue **trap** ("PIÈGE !", `data.phase = "fake"`) may flash for 450 ms before GO: `reactionDecoyMs(R, round)` is `null` when `stream(R,round)[2] % 3 == 0`, else `600 + (u16le(stream(R,round)[3..5]) % (delay − 450 − 1200 + 1))` ms after the round start, so it always ends at least 600 ms before GO. Clicking during the trap gives the round to the other player (`lastReason = "decoy"`), like a click before GO (`false_start`). Both players click on GO; each reaction time is `reactionTime(ms, serverMs) = min(ms, serverMs)`, where `ms` is the time the browser measured from painting GO to the click (optional, sent with the click) and `serverMs` the time from GO to the click's arrival on the server. The shorter time wins the round and both times are shown (`data.times`). A time under 100 ms (`too_fast`) gives the round to the other player. After the first click the other player has 1 s; nobody within 3 s or equal times → round replayed. |
| 2 | **Pierre-Feuille-Ciseaux** (Rps) | First to 3 points (draws replayed; max 15 rounds, then leader wins, equal → draw). 10 s per round; choices hidden until both played, then both cards are revealed side by side for 2.6 s (`data.phase = "reveal"`); no pick → round lost (both no pick → round draw). |
| 3 | **Morpion** (TicTacToe) | 3×3, creator = X, opponent = O; the coin toss decides who starts; 20 s per move, timeout = loss; full board = draw. |
| 4 | **Aligne 4** (Connect4) | 7 columns × 6 rows, gravity, the coin toss decides who starts; 4 in a row wins; 30 s per move, timeout = loss; full board = draw. |
| 5 | **Raquettes** (Paddle) | Real-time 1v1 paddle-and-ball game on the server at 60 Hz (state sent at 30 Hz): first to 5 points. Field 1.6 × 1, paddles 0.17 high moving at most 3 units/s; the ball starts at 1 unit/s and speeds up ×1.08 on each hit, up to 2.8 units/s; serve direction from `stream(R, point)`. Input = paddle target position `y` in [0,1]. |
| 6 | **Frappe éclair** (Typing) | Both get the same French sentence (from a built-in list of ≥ 40 sentences of 80–130 characters with capitals, digits and punctuation, index from `R`); the first to type it exactly wins. Typed curly apostrophes and non-breaking spaces (phone keyboards) count as `'` and a space (`typingNormalize`). The server receives the typed text progressively and rejects impossible speed (< 30 ms per character on average). 90 s max → the one further ahead wins, equal → draw. |
| 7 | **Calcul mental** (Math) | 10 questions `mathQuestion(R, i)` in 3 levels (`mathLevel(i)`): questions 1–3 `a + b`, `a − b`, `a × b` (two- and three-digit numbers); 4–7 `a × b`, `a ÷ b`, `a + b − c`, `a × b + c`; 8–10 `a × b` (two two-digit numbers), `(a + b) × c`, `a − b × c`, `a × b − c × d` (operator priority). Every answer is a positive integer under 1000; `mathEval(text)` recomputes it from the text. Both see the same question; the first correct answer wins the point; a wrong answer locks that player for 2 s; 15 s per question then it is skipped; most points wins, equal → draw. |
| 8 | **Mémoire** (Memory) | 6×4 grid = 12 pairs (values 0–11; values 8–11 are "twins": the same symbols as 0–3 in another colour), layout from `R`, hidden on the server (only revealed cards are sent). The coin toss decides who starts, then players alternate turns flipping 2 cards; a pair = 1 point and the player plays again. 15 s per flip; 3 timeouts in a row = forfeit. Most pairs wins; 6-6 = draw. |
| 9 | **Viseur** (Aim) | 2 s countdown, then each player shoots at their own copy of the same target sequence `aimTarget(R, i)`: position from `stream(R, i)` and a radius that shrinks with the shot index, `aimBaseRadius(i)` = 0.075 → 0.035 of the field over 25 shots, ± 0.003 from `stream(R, i)[0]`. Every shot, hit or miss, moves that player to the next target at once: the server sends the next 3 targets per player (`data.targets`) so the browser shows the next one without waiting. A shot is `{x, y, target}` and counts only if `target` is the player's current index and it comes ≥ 80 ms after their previous shot. First to 20 hits wins; after 60 s the most hits wins, equal → draw. |
| 10 | **Couleurs** (Colors) | 15 questions `colorsQuestion(R, i)`: a colour name (Rouge, Bleu, Jaune, Vert) written in an ink colour that differs from the word 7 times out of 8, the order of the 4 buttons, and a `rule`. Questions 1–5 ask for the **ink**; from question 6 the rule is `"word"` (click the colour the word names) when `stream(R,i)[8] % 5 < 2`, else `"ink"`, and the app writes the button labels in misleading inks. The right answer is `colorsAnswer(q)`; the first correct answer takes the point; a wrong answer locks that player for 1.5 s; 6 s per question, then it is skipped. Most points wins, equal → draw. |
| 11 | **Intrus** (OddOne) | 10 grids `oddGrid(R, round)`: 5×5 for grids 1–2, 6×6 for 3–5, 7×7 for 6–8, 8×8 for 9–10; every cell shows the base symbol except one. From the 4th grid every cell gets its own ink (`inks`, from `FairRng(R, 0x1000 + 16·round)`), so only the shape counts. From the 5th grid, when the base symbol is not symmetric (star, heart, triangle, bolt), the odd one can be the same symbol upside down (`flip`); from the 7th grid it can be the same symbol at 70 % size (`small`, one grid in 3). The first to click the odd cell takes the point; a wrong cell locks that player for 1 s and cannot be clicked again; 15 s per grid. Most points wins, equal → draw. |
| 12 | **Pipopipette** (Boxes) | Dots and boxes on 4×4 boxes (40 lines). The coin toss decides who starts; a move draws one line; closing one or two boxes scores them and the same player plays again. 25 s per move, timeout = loss. All 16 boxes taken: most boxes wins, 8-8 = draw. |
| 13 | **Motos** (Tron) | Real-time light cycles on a 48×32 grid. The bikes start at 12 steps/s and speed up by one step/s every 50 steps, up to 20 (`tronHz(tick)`, `tronStepMs(tick)`). Starts: creator (8,10) heading right, opponent (39,21) heading left. Input `{dir}` (0 up, 1 right, 2 down, 3 left), up to 2 queued turns, U-turns ignored. Each moto leaves a wall; entering a wall, a trail or the edge crashes; both crashing on the same step (or meeting head-on) → nobody scores. 1.6 s countdown per round, 1080 steps max per round. First to 3 rounds (max 9, then the leader wins, equal → draw). |

**Snake Arena** (real time, up to 30 players): `snake_join {stake}` locks `stake` from available; snake value = stake. The only death is the head touching another snake's body (killer = owner of that body); head-to-head: the shorter dies (tie → higher value survives → then smaller address). Border and self-collision are not lethal. Kill → `settle(victim → killer, amount = victim value)`, killer value += amount − fee. Kill cycles in one tick: keep the longest snake of the cycle alive; record kills in dependency order (a killer's own incoming kills first). `snake_leave` → 3 s countdown (still killable), then the value is unlocked into the balance (no tx). Disconnect: goes straight for 5 s, then leaves the same way. Food only adds length; boost costs length and drops food. Movement: 20 ticks/s, state sent every tick, speed 300 units/s (boost 560), turn rate 8 rad/s, arena radius 2500. A new snake spawns at least 700 units from every other snake when there is room, heading away from the closest one.

## 5. WebSocket protocol (JSON text frames, nAVAX amounts as decimal strings)

Client → server: `auth {address, signature}` (EIP-191 `personal_sign` of `authMessage(challenge)`, verified with `recoverMessageAddress`; `address` is checksummed by the server) · `refresh` · `withdraw {amount}` · `faucet` (mock mode only: +1 fake AVAX) · `lobby_subscribe` · `duel_create {game, stake, clientSeed, private}` · `duel_cancel {id}` · `duel_join {id, clientSeed}` · `duel_watch {id}` · `duel_rematch {id}` (offer or accept) · `duel_action {id, action}` with action `{kind:"click", ms?}` (Reaction, `ms` = browser-measured reaction time, integer 0..60000) | `{kind:"rps",choice}` | `{kind:"ttt",cell}` (0..8) | `{kind:"c4",col}` (0..6) | `{kind:"paddle",y}` ([0,1], up to 60/s) | `{kind:"type",text}` (full typed text so far, ≤ 300 chars) | `{kind:"math",answer}` (integer) | `{kind:"flip",card}` (0..23) | `{kind:"aim",x,y,target}` ([0,1], index of the player's current target) | `{kind:"color",choice,q}` (0..3, question index) | `{kind:"odd",cell,round}` (cell 0..63) | `{kind:"line",line}` (0..39) | `{kind:"dir",dir}` (0..3) · `snake_join {stake}` · `snake_input {angle, boost}` · `snake_leave` · `snake_spectate`.

Server → client: `hello {challenge, mode:"evm"|"mock", network, chainId, vault, referee, treasury, feeBps}` · `authed {address}` · `account {chain, projected, locked, available, exiting, stats:{won,lost,games}}` · `tx {op:"settle"|"cash_out", status:"queued"|"sent"|"confirmed"|"failed", signature? /* tx hash */, amount, game?, error?}` · `lobby {challenges:[{id, game, stake, creator, createdAt, serverSeedHash}], online, snakePlayers}` · `duel_state {id, game, stake, creator, opponent, status:"open"|"playing"|"finished"|"cancelled", serverSeedHash, deadline, data, result?}` with `result = {winner: address|null, amount, fee, serverSeed, creatorSeed, opponentSeed, detail}` · `snake_state {tick, you, snakes:[{id, owner, label, value, len, leaving, pts:[[x,y]…]}], food:[[x,y,r]…], top:[{owner, value, kills}], radius}` · `snake_dead {killer, amount}` · `snake_left {amount}` · `error {message, code?}`.

Every message type is defined once in `packages/sdk/src/protocol.ts` (TS types + a `parseClientMessage` validator), shared by the server and the app.

## 6. TypeScript SDK (`@solarena/sdk`, `packages/sdk/src/index.ts`, source consumed directly)

```ts
export const TREASURY: Address, ZERO_ADDRESS; export function treasuryIsSet(): boolean;
export const FEE_BPS = 200n, BPS_DENOM = 10_000n, MIN_DEPOSIT_UNITS = 1_000_000n, EXIT_DELAY_SECS = 60, UNITS_PER_AVAX = 10n ** 9n, WEI_PER_UNIT = 10n ** 9n, DEFAULT_NETWORK = 'fuji';
export enum GameId { Snake=0, Reaction=1, Rps=2, TicTacToe=3, Connect4=4, Paddle=5, Typing=6, Math=7, Memory=8, Aim=9, Colors=10, OddOne=11, Boxes=12, Tron=13 }
export const GAMES: { id: GameId; slug: string; name: string; realtime: boolean }[];
export const ARENA_ERRORS: readonly string[]; export const ARENA_ERROR_MESSAGES: Record<ArenaErrorName, string>;
export function feeOf(amount: bigint): bigint; export function winPayout(stake: bigint): { fee: bigint; winnerGets: bigint };
export function sha256(...parts: Uint8Array[]): Uint8Array;
export function fairRandom(serverSeed: Uint8Array, creatorSeed: string, opponentSeed: string): Uint8Array;
export function fairStream(r: Uint8Array, i: number): Uint8Array;
export * from "./games";
export function authMessage(challenge: string): string;
export function unitsToAvax(u: bigint): string; export function avaxToUnits(s: string): bigint; export function formatAvax(u: bigint): string; export function shortAddress(a: string): string;
export const ARENA_ABI, ARENA_BYTECODE, ARENA_RUNTIME_HASH, ARENA_SOLC_VERSION, ARENA_TREASURY;
export const NETWORKS: Record<'avalanche'|'fuji'|'local', NetworkInfo>; export function networkInfo(name), networkByChainId(id), explorerLink(network, kind, value);
export function readVault(client, address): Promise<VaultInfo>; export function readSeat(client, vault, player): Promise<SeatInfo>; export function readAllSeats(client, vault): Promise<SeatInfo[]>;
export function isArenaContract(client, address): Promise<boolean>; export function arenaErrorOf(e: unknown): ArenaErrorName | null;
export * from './protocol';
```

`GAMES` holds the French names and the slugs used in URLs. `fairStream(R, i)` is `sha256(R || u32le(i))`. `./games` exports the deterministic content generators (reactionDelayMs, typingSentence, mathQuestions, memoryLayout, aimTarget, colorsQuestions, oddGrid, firstPlayer, tronStep, …). The `evm/` folder holds the contract artifact (`ARENA_*`, generated by `scripts/build-contract.mjs`), the network list and the chain reads.

## 7. Layout
```
contracts/Arena.sol, contracts/test                    the vault (Solidity) and its tests (Hardhat in-process, node --test)
scripts/build-contract.mjs                             solc-js build → packages/sdk/src/evm/artifact.ts
packages/sdk                                           shared TS: contract artifact + chain reads + WS protocol + game math
server                                                 game server (Node, ws, viem): all games + on-chain queue; CHAIN_MODE=mock for local play
app                                                    static web app (Vite + React 19 + viem, EIP-6963 wallets), hash router (IPFS-compatible)
docs/                                                  PROTOCOL.md, test-vectors.json, DEPLOY.md, TRUST_MODEL.md
lancer-local.bat, lancer-reel.bat, scripts/start.mjs   launchers (section 8)
```
Default network: Fuji.

## 8. Launchers

Everything goes through one Node script, `scripts/start.mjs`. The two `.bat` files at the repo root are 4 lines each (`cd /d "%~dp0"`, `call npm ...`, `pause`).

- `npm start` / `lancer-local.bat`: **local demo, no real money**. Runs `npm install` if `node_modules` is missing, then starts the game server with `CHAIN_MODE=mock` (port 8787), the app (`vite`, port 5173) and the demo bots (`server/scripts/bots.ts`, disable with `BOTS=0`). It waits until both answer, then opens `http://localhost:5173` (`NO_BROWSER=1` to skip). Ctrl+C stops everything.
- `npm run start:reel` / `lancer-reel.bat`: **real mode (Avalanche)**. It reads `config-reel.env`; on first run it writes a default one (template inside `scripts/start.mjs`), opens it in Notepad and stops. Then:
  1. it refuses `fuji` / `avalanche` while `TREASURY` in `contracts/Arena.sol` is the zero address; on `avalanche`, the owner must type `MAINNET` to confirm;
  2. if `GITHUB_URL` is set, it asks before publishing. It runs `git add -A` and aborts if a secret path is staged (keys/, data/, .env, config-reel.env, *.key, keypairs). Otherwise it commits and pushes to `origin`;
  3. it creates the referee key if missing (`server/keys/referee.key`) and prints its address, its balance and, on Fuji, the faucet link. With `NETWORK=local` it also starts `hardhat node` on port 8545 and funds the referee;
  4. it builds the app with `VITE_SERVER_URL=PUBLIC_URL`, `VITE_NETWORK`, `VITE_RPC_URL` and `VITE_GITHUB_URL`, then starts the server (`CHAIN_MODE=evm`) and `vite preview` on `APP_PORT`. The server deploys the vault itself on first start (section 3).
- `config-reel.env` is gitignored. `contracts/verify/` (Snowtrace standard JSON input, written by `npm run build:contract`) is gitignored too.
