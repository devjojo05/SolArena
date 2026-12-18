import {
  GameId,
  feeOf,
  fairRandomFromHex,
  unitsToAvax,
  mathEval,
  mathQuestions,
  verifyServerSeed,
  type DuelStateOf,
  type MathData,
  type TicTacToeData,
} from '@solarena/sdk';
import { createPublicClient, createWalletClient, http, parseEther, type Address } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ARENA_ABI, TREASURY, WEI_PER_UNIT, networkByChainId } from '@solarena/sdk';
import { connect, newWallet, type TestWallet, type WsClient } from './client';

const URL = process.env.SMOKE_URL ?? `ws://localhost:${process.env.PORT ?? 8799}`;
const ONE = 1_000_000_000n;
const STAKE = ONE / 10n;

const RPC = process.env.SMOKE_RPC ?? 'http://127.0.0.1:8545';
const FUNDER = (process.env.SMOKE_FUNDER_KEY ?? '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80') as `0x${string}`;

function clients(chainId: number) {
  const net = networkByChainId(chainId);
  if (!net) throw new Error(`chaîne inconnue : ${chainId}`);
  return { pub: createPublicClient({ chain: net.chain, transport: http(RPC) }), chain: net.chain };
}

async function depositOnChain(w: TestWallet, c: WsClient, vault: string, chainId: number): Promise<void> {
  const { pub, chain } = clients(chainId);
  const funder = createWalletClient({ chain, transport: http(RPC), account: privateKeyToAccount(FUNDER) });
  await pub.waitForTransactionReceipt({ hash: await funder.sendTransaction({ to: w.account.address, value: parseEther('3') }) });
  const player = createWalletClient({ chain, transport: http(RPC), account: w.account });
  const hash = await player.writeContract({ address: vault as Address, abi: ARENA_ABI, functionName: 'deposit', value: ONE * WEI_PER_UNIT });
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== 'success') throw new Error('dépôt refusé');
  c.send({ t: 'refresh' });
}

async function treasuryBalance(chainId: number): Promise<bigint> {
  return clients(chainId).pub.getBalance({ address: TREASURY });
}

const ok = (m: string) => console.log(`  ✓ ${m}`);
function check(cond: unknown, m: string): asserts cond {
  if (!cond) throw new Error(`Échec : ${m}`);
  ok(m);
}

async function chainIs(c: WsClient, units: bigint, what: string): Promise<void> {
  await c.wait('account', (m) => m.chain === units.toString() && m.projected === units.toString(), 15_000);
  ok(`${what} : ${unitsToAvax(units)} AVAX confirmés`);
}

function solveMath(text: string): number {
  const v = mathEval(text);
  if (v === null) throw new Error(`question illisible : ${text}`);
  return v;
}

async function morpion(a: WsClient, b: WsClient): Promise<boolean> {
  console.log('Morpion');
  a.send({ t: 'duel_create', game: GameId.TicTacToe, stake: STAKE.toString(), clientSeed: 'smoke-a', private: false });
  const open = await a.wait('duel_state', (m) => m.game === GameId.TicTacToe && m.status === 'open');
  b.send({ t: 'duel_join', id: open.id, clientSeed: 'smoke-b' });
  const playing = await b.wait(
    'duel_state',
    (m) => m.id === open.id && m.status === 'playing' && (m.data as TicTacToeData | null)?.phase === 'play',
    15_000,
  );
  const aFirst = (playing.data as TicTacToeData).first === 'creator';
  const [p1, p2] = aFirst ? [a, b] : [b, a];
  ok(`pile ou face : ${aFirst ? 'A' : 'B'} commence`);
  const moves: [WsClient, number][] = [
    [p1, 0],
    [p2, 3],
    [p1, 1],
    [p2, 4],
    [p1, 2],
  ];
  let played = 0;
  let last: DuelStateOf<GameId.TicTacToe> | null = null;
  for (const [c, cell] of moves) {
    c.send({ t: 'duel_action', id: open.id, action: { kind: 'ttt', cell } });
    played++;
    last = (await c.wait(
      'duel_state',
      (m) => m.id === open.id && (m.status === 'finished' || ((m.data as TicTacToeData | null)?.board.filter((x) => x !== 0).length ?? 0) === played),
    )) as DuelStateOf<GameId.TicTacToe>;
  }
  check(last?.status === 'finished', 'partie terminée');
  check(last.result?.winner === (aFirst ? last.creator : last.opponent) && last.result?.amount === STAKE.toString(), 'trois alignés : victoire de celui qui a commencé');
  check(last.result?.fee === feeOf(STAKE).toString(), 'frais de 2 % calculés');
  await a.wait('tx', (m) => m.op === 'settle' && m.status === 'confirmed', 15_000);
  ok('règlement confirmé');
  return aFirst;
}

async function calcul(a: WsClient, b: WsClient): Promise<void> {
  console.log('Calcul mental');
  b.send({ t: 'duel_create', game: GameId.Math, stake: STAKE.toString(), clientSeed: 'smoke-b2', private: true });
  const open = await b.wait('duel_state', (m) => m.game === GameId.Math && m.status === 'open');
  check(open.private === true, 'défi privé créé');
  a.send({ t: 'duel_join', id: open.id, clientSeed: 'smoke-a2' });
  await a.wait('duel_state', (m) => m.id === open.id && m.status === 'playing');
  const seen: string[] = [];
  let answered = -1;
  for (;;) {
    const s = (await b.wait('duel_state', (m) => m.id === open.id, 20_000)) as DuelStateOf<GameId.Math>;
    if (s.status === 'finished') {
      check(s.result?.amount === STAKE.toString(), `10 questions jouées (${s.result?.detail})`);
      check(verifyServerSeed(s.result!.serverSeed, open.serverSeedHash), 'graine serveur conforme au hachage publié');
      const replay = mathQuestions(fairRandomFromHex(s.result!.serverSeed, s.result!.creatorSeed, s.result!.opponentSeed)).map((q) => q.text);
      check(JSON.stringify(replay) === JSON.stringify(seen), 'questions recalculées à partir des graines : « Vérifié ✓ »');
      break;
    }
    const d = s.data as MathData | null;
    if (!d || !d.question || d.index === answered) continue;
    answered = d.index;
    seen.push(d.question);
    const answer = solveMath(d.question);
    if (d.index === 0) a.send({ t: 'duel_action', id: open.id, action: { kind: 'math', answer: answer + 1 } });
    b.send({ t: 'duel_action', id: open.id, action: { kind: 'math', answer } });
  }
  await b.wait('tx', (m) => m.op === 'settle' && m.status === 'confirmed', 15_000);
  ok('règlement confirmé');
}

async function snake(a: WsClient): Promise<void> {
  console.log('Snake Arena');
  const stake = ONE / 20n;
  a.send({ t: 'snake_join', stake: stake.toString() });
  const st = await a.wait('snake_state', (m) => m.you !== null);
  check(st.snakes.some((s) => s.id === st.you && s.value === stake.toString()), `serpent dans l'arène (valeur ${unitsToAvax(stake)} AVAX)`);
  await a.wait('account', (m) => m.locked === stake.toString());
  ok('mise verrouillée');
  a.send({ t: 'snake_leave' });
  const left = await a.wait('snake_left', () => true, 10_000);
  check(left.amount === stake.toString(), 'sortie après le compte à rebours, valeur rendue au solde');
  await a.wait('account', (m) => m.locked === '0');
  ok('plus rien de verrouillé');
}

async function main(): Promise<void> {
  console.log(`Test de fumée contre ${URL}`);
  const wa = newWallet();
  const wb = newWallet();
  const a = await connect(URL);
  const b = await connect(URL);
  const hello = await a.wait('hello');
  ok(`serveur en mode ${hello.mode === 'mock' ? 'démo' : 'réel (' + hello.network + ')'}`);
  const real = hello.mode === 'evm';
  const treasuryBefore = real ? await treasuryBalance(hello.chainId) : 0n;
  await a.auth(wa);
  await b.auth(wb);
  ok('authentification des deux wallets');
  if (real) {
    await depositOnChain(wa, a, hello.vault, hello.chainId);
    await depositOnChain(wb, b, hello.vault, hello.chainId);
    await chainIs(a, ONE, 'dépôt on-chain A');
    await chainIs(b, ONE, 'dépôt on-chain B');
  } else {
    a.send({ t: 'faucet' });
    b.send({ t: 'faucet' });
    await chainIs(a, ONE, 'robinet A');
    await chainIs(b, ONE, 'robinet B');
  }

  const aWon = await morpion(a, b);
  const win = STAKE - feeOf(STAKE);
  let balA = aWon ? ONE + win : ONE - STAKE;
  let balB = aWon ? ONE - STAKE : ONE + win;
  await chainIs(aWon ? a : b, aWon ? balA : balB, `${aWon ? 'A' : 'B'} gagne 98 % de la mise adverse`);
  await chainIs(aWon ? b : a, aWon ? balB : balA, `${aWon ? 'B' : 'A'} perd sa mise`);

  await calcul(a, b);
  balB += win;
  balA -= STAKE;
  await chainIs(b, balB, 'B gagne 98 % de la mise de A');
  await chainIs(a, balA, 'A perd sa mise');

  await snake(a);

  console.log('Retrait');
  const amount = ONE / 2n;
  a.send({ t: 'withdraw', amount: amount.toString() });
  await a.wait('tx', (m) => m.op === 'cash_out' && m.status === 'confirmed', 15_000);
  await chainIs(a, balA - amount, 'retrait de 0.5 AVAX payé');
  if (real) {
    const gained = (await treasuryBalance(hello.chainId)) - treasuryBefore;
    check(gained === 2n * feeOf(STAKE) * WEI_PER_UNIT, `la trésorerie ${TREASURY} a reçu exactement 2 × 2 % des mises (${gained} wei)`);
  }

  a.close();
  b.close();
  console.log('Test de fumée réussi.');
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error((e as Error).message);
    process.exit(1);
  },
);
