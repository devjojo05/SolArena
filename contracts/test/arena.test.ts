import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import hre from 'hardhat';
import solc from 'solc';
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  custom,
  decodeErrorResult,
  encodeDeployData,
  getAddress,
  keccak256,
  parseEther,
  type Address,
  type Hex,
} from 'viem';
import { hardhat } from 'viem/chains';
import { ARENA_ABI, ARENA_BYTECODE, ARENA_RUNTIME_HASH, ARENA_TREASURY } from '../../packages/sdk/src/evm/artifact.ts';

const UNIT = 1_000_000_000n;
const AVAX = 1_000_000_000n;
const MIN = 10_000_000n;

const conn = await hre.network.connect();
const transport = custom(conn.provider);
const pub = createPublicClient({ chain: hardhat, transport });
const accounts = (await conn.provider.request({ method: 'eth_accounts' })) as Address[];
const [REF, ALICE, BOB, CAROL, DAVE] = accounts.map((a) => getAddress(a)) as [Address, Address, Address, Address, Address];
const walletOf = (account: Address) => createWalletClient({ chain: hardhat, transport, account });
const rpc = (method: string, params: unknown[] = []) => conn.provider.request({ method, params });

let arena: Address;
let nonce = 0n;

async function deploy(from: Address, args: readonly [bigint, string, string]): Promise<Address> {
  const hash = await walletOf(from).deployContract({ abi: ARENA_ABI, bytecode: ARENA_BYTECODE, args });
  const r = await pub.waitForTransactionReceipt({ hash });
  return r.contractAddress!;
}

async function send(from: Address, functionName: string, args: readonly unknown[] = [], value?: bigint) {
  const hash = await walletOf(from).writeContract({ address: arena, abi: ARENA_ABI, functionName, args, value } as never);
  return pub.waitForTransactionReceipt({ hash });
}

function errorName(e: unknown): string | undefined {
  if (!(e instanceof BaseError)) return undefined;
  const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
  return r instanceof ContractFunctionRevertedError ? r.data?.errorName : undefined;
}

async function rejects(p: Promise<unknown>, name: string) {
  try {
    await p;
  } catch (e) {
    assert.equal(errorName(e), name, `attendu ${name}, reçu : ${(e as Error).message.split('\n')[0]}`);
    return;
  }
  assert.fail(`aurait dû échouer avec ${name}`);
}

const read = <T>(functionName: string, args: readonly unknown[] = []) =>
  pub.readContract({ address: arena, abi: ARENA_ABI, functionName, args } as never) as Promise<T>;
type Seat = { balance: bigint; deposited: bigint; withdrawn: bigint; won: bigint; lost: bigint; games: number; exitRequestedAt: bigint; exists: boolean };
const seat = (p: Address) => read<Seat>('seatOf', [p]);
const bal = (a: Address) => pub.getBalance({ address: a });

async function invariant() {
  const total = await read<bigint>('totalBalance');
  assert.equal(await bal(arena), total * UNIT, 'le coffre doit contenir exactement la somme des soldes');
}

async function settle(winner: Address, loser: Address, amount: bigint, game = 1, gameId = 7n) {
  const r = await send(REF, 'settle', [nonce, winner, loser, amount, game, gameId]);
  nonce++;
  return r;
}

describe('Arena (smart contract Avalanche)', () => {
  before(async () => {
    arena = await deploy(REF, [MIN, 'SolArena', 'wss://arena.example']);
  });

  after(async () => {
    await conn.close();
  });

  it('se déploie avec les bons réglages et une empreinte de code fixe', async () => {
    assert.equal(await read('referee'), REF);
    assert.equal(await read('open'), true);
    assert.equal(await read('minDeposit'), MIN);
    assert.equal(await read('name'), 'SolArena');
    assert.equal(await read('url'), 'wss://arena.example');
    assert.equal(await read('nextNonce'), 0n);
    assert.equal(await read('TREASURY'), getAddress(ARENA_TREASURY));
    assert.equal(await read('FEE_BPS'), 200n);
    assert.equal(await read('EXIT_DELAY'), 60n);
    const code = (await pub.getCode({ address: arena })) as Hex;
    assert.equal(keccak256(code), ARENA_RUNTIME_HASH, 'le code déployé doit correspondre à l’artefact');
    const other = await deploy(BOB, [MIN * 2n, 'Autre', '']);
    assert.equal(keccak256((await pub.getCode({ address: other })) as Hex), ARENA_RUNTIME_HASH, 'même empreinte quel que soit l’arbitre');
  });

  it('refuse des réglages invalides au déploiement', async () => {
    for (const [args, name] of [
      [[999_999n, 'x', ''], 'DepositTooLow'],
      [[MIN, 'x'.repeat(33), ''], 'NameTooLong'],
      [[MIN, 'x', 'u'.repeat(129)], 'UrlTooLong'],
    ] as const) {
      let got: string | null = null;
      try {
        await pub.call({ account: ALICE, data: encodeDeployData({ abi: ARENA_ABI, bytecode: ARENA_BYTECODE, args }) });
      } catch (e) {
        const raw = (e as BaseError).walk((x) => typeof (x as { data?: unknown }).data === 'string') as { data?: Hex } | null;
        got = raw?.data ? decodeErrorResult({ abi: ARENA_ABI, data: raw.data }).errorName : 'illisible';
      }
      assert.equal(got, name);
    }
  });

  it('n’a aucune fonction pour changer la trésorerie, les frais ou l’arbitre', () => {
    const writable = ARENA_ABI.filter((x) => x.type === 'function' && x.stateMutability !== 'view' && x.stateMutability !== 'pure').map((x) => (x as { name: string }).name);
    assert.deepEqual(writable.sort(), ['cashOut', 'deposit', 'forceExit', 'requestExit', 'settle', 'update']);
  });

  it('dépôts : minimum, multiples du nAVAX, arbitre interdit, envoi direct refusé', async () => {
    await rejects(send(ALICE, 'deposit', [], (MIN - 1n) * UNIT), 'DepositTooLow');
    await rejects(send(ALICE, 'deposit', [], MIN * UNIT + 1n), 'InvalidAmount');
    await rejects(send(REF, 'deposit', [], AVAX * UNIT), 'RefereeCannotPlay');
    await assert.rejects(walletOf(ALICE).sendTransaction({ to: arena, value: parseEther('1') }));
    const before = await bal(ALICE);
    const r = await send(ALICE, 'deposit', [], AVAX * UNIT);
    const gas = r.gasUsed * r.effectiveGasPrice;
    assert.equal(before - (await bal(ALICE)), AVAX * UNIT + gas, 'le joueur paie exactement son dépôt + le gas');
    await send(BOB, 'deposit', [], AVAX * UNIT);
    await send(CAROL, 'deposit', [], (AVAX / 2n) * UNIT);
    await send(ALICE, 'deposit', [], (AVAX / 10n) * UNIT);
    const a = await seat(ALICE);
    assert.equal(a.balance, AVAX + AVAX / 10n);
    assert.equal(a.deposited, AVAX + AVAX / 10n);
    assert.equal(a.exists, true);
    assert.equal(await read('playerCount'), 3n);
    assert.equal(await read('totalBalance'), 2n * AVAX + AVAX / 2n + AVAX / 10n);
    await invariant();
  });

  it('gain : 2 % exactement pour la trésorerie, 98 % pour le gagnant', async () => {
    const tBefore = await bal(ARENA_TREASURY as Address);
    const r = await settle(ALICE, BOB, AVAX / 10n, 2, 42n);
    assert.equal((await bal(ARENA_TREASURY as Address)) - tBefore, (AVAX / 10n / 50n) * UNIT, '0,002 AVAX de frais');
    const a = await seat(ALICE);
    const b = await seat(BOB);
    assert.equal(a.balance, AVAX + AVAX / 10n + (AVAX / 10n) * 98n / 100n);
    assert.equal(a.won, (AVAX / 10n) * 98n / 100n);
    assert.equal(b.balance, AVAX - AVAX / 10n);
    assert.equal(b.lost, AVAX / 10n);
    assert.equal(a.games, 1);
    assert.equal(b.games, 1);
    assert.equal(await read('nextNonce'), 1n);
    assert.equal(r.logs.length, 1, 'un seul événement Settled');
    await invariant();
  });

  it('gain : frais arrondis vers le bas sur les petits montants', async () => {
    const tBefore = await bal(ARENA_TREASURY as Address);
    await settle(BOB, CAROL, 49n);
    assert.equal(await bal(ARENA_TREASURY as Address), tBefore, '2 % de 49 nAVAX = 0');
    await settle(CAROL, BOB, 50n);
    assert.equal((await bal(ARENA_TREASURY as Address)) - tBefore, 1n * UNIT, '2 % de 50 nAVAX = 1');
    await invariant();
  });

  it('gain : bloque rejeu, mauvais nonce, non-arbitre, même joueur, inconnus, montants invalides', async () => {
    await rejects(send(REF, 'settle', [nonce - 1n, ALICE, BOB, 1000n, 1, 1n]), 'BadNonce');
    await rejects(send(REF, 'settle', [nonce + 1n, ALICE, BOB, 1000n, 1, 1n]), 'BadNonce');
    await rejects(send(ALICE, 'settle', [nonce, ALICE, BOB, 1000n, 1, 1n]), 'NotReferee');
    await rejects(send(REF, 'settle', [nonce, ALICE, ALICE, 1000n, 1, 1n]), 'SameSeat');
    await rejects(send(REF, 'settle', [nonce, REF, BOB, 1000n, 1, 1n]), 'UnknownPlayer');
    await rejects(send(REF, 'settle', [nonce, DAVE, BOB, 1000n, 1, 1n]), 'UnknownPlayer');
    await rejects(send(REF, 'settle', [nonce, ALICE, DAVE, 1000n, 1, 1n]), 'UnknownPlayer');
    await rejects(send(REF, 'settle', [nonce, ALICE, BOB, 0n, 1, 1n]), 'InvalidAmount');
    const b = await seat(BOB);
    await rejects(send(REF, 'settle', [nonce, ALICE, BOB, b.balance + 1n, 1, 1n]), 'InsufficientBalance');
    assert.equal(await read('nextNonce'), nonce, 'aucun échec ne consomme de nonce');
    await invariant();
  });

  it('retrait par le serveur : payé au joueur lui-même, sans frais, jamais plus que son solde', async () => {
    await rejects(send(ALICE, 'cashOut', [nonce, ALICE, 1000n]), 'NotReferee');
    await rejects(send(REF, 'cashOut', [nonce + 1n, ALICE, 1000n]), 'BadNonce');
    await rejects(send(REF, 'cashOut', [nonce, DAVE, 1000n]), 'UnknownPlayer');
    await rejects(send(REF, 'cashOut', [nonce, ALICE, 0n]), 'InvalidAmount');
    const a = await seat(ALICE);
    await rejects(send(REF, 'cashOut', [nonce, ALICE, a.balance + 1n]), 'InsufficientBalance');
    const before = await bal(ALICE);
    const refBefore = await bal(REF);
    const r = await send(REF, 'cashOut', [nonce, ALICE, AVAX / 2n]);
    nonce++;
    assert.equal((await bal(ALICE)) - before, (AVAX / 2n) * UNIT, 'le joueur reçoit exactement le montant');
    assert.equal(refBefore - (await bal(REF)), r.gasUsed * r.effectiveGasPrice, 'l’arbitre ne paie que le gas et ne reçoit rien');
    const a2 = await seat(ALICE);
    assert.equal(a2.balance, a.balance - AVAX / 2n);
    assert.equal(a2.withdrawn, AVAX / 2n);
    await invariant();
  });

  it('sortie d’urgence : demande, 60 s d’attente, puis tout le solde sans le serveur', async () => {
    await rejects(send(DAVE, 'requestExit'), 'NothingToWithdraw');
    await rejects(send(CAROL, 'forceExit'), 'ExitNotRequested');
    await send(CAROL, 'requestExit');
    assert.notEqual((await seat(CAROL)).exitRequestedAt, 0n);
    await rejects(send(CAROL, 'requestExit'), 'ExitAlreadyRequested');
    await rpc('evm_increaseTime', [30]);
    await rpc('evm_mine');
    await rejects(send(CAROL, 'forceExit'), 'ExitTooEarly');
    await settle(ALICE, CAROL, 1000n);
    await rpc('evm_increaseTime', [31]);
    await rpc('evm_mine');
    const c = await seat(CAROL);
    const before = await bal(CAROL);
    const r = await send(CAROL, 'forceExit');
    assert.equal((await bal(CAROL)) - before + r.gasUsed * r.effectiveGasPrice, c.balance * UNIT, 'tout le solde revient au joueur');
    const c2 = await seat(CAROL);
    assert.equal(c2.balance, 0n);
    assert.equal(c2.exitRequestedAt, 0n);
    await rejects(send(CAROL, 'forceExit'), 'ExitNotRequested');
    await invariant();
  });

  it('un nouveau dépôt annule la demande de sortie', async () => {
    await send(BOB, 'requestExit');
    await send(BOB, 'deposit', [], MIN * UNIT);
    assert.equal((await seat(BOB)).exitRequestedAt, 0n);
    await invariant();
  });

  it('réglages : seul l’arbitre ferme ou rouvre le coffre', async () => {
    await rejects(send(ALICE, 'update', [false, '']), 'NotReferee');
    await rejects(send(REF, 'update', [true, 'u'.repeat(129)]), 'UrlTooLong');
    await send(REF, 'update', [false, 'wss://nouveau.example']);
    assert.equal(await read('open'), false);
    assert.equal(await read('url'), 'wss://nouveau.example');
    await rejects(send(ALICE, 'deposit', [], AVAX * UNIT), 'VaultClosed');
    await send(REF, 'cashOut', [nonce, ALICE, 1000n]);
    nonce++;
    await send(ALICE, 'requestExit');
    await send(REF, 'update', [true, 'wss://arena.example']);
    await send(ALICE, 'deposit', [], MIN * UNIT);
    await invariant();
  });

  it('lecture des places par pages et résumé du coffre', async () => {
    const [addrs, list] = await read<[Address[], Seat[]]>('getSeats', [0n, 2n]);
    assert.deepEqual(addrs, [ALICE, BOB]);
    assert.equal(list[0]!.balance, (await seat(ALICE)).balance);
    const [rest] = await read<[Address[], Seat[]]>('getSeats', [2n, 10n]);
    assert.deepEqual(rest, [CAROL]);
    const [none] = await read<[Address[], Seat[]]>('getSeats', [5n, 10n]);
    assert.deepEqual(none, []);
    const info = await read<{ referee: Address; playerCount: bigint; nextNonce: bigint; totalBalance: bigint }>('info');
    assert.equal(info.referee, REF);
    assert.equal(info.playerCount, 3n);
    assert.equal(info.nextNonce, nonce);
    assert.equal(info.totalBalance, await read('totalBalance'));
  });

  it('bloque la réentrance d’un joueur malveillant', async () => {
    const src = `pragma solidity 0.8.39;
interface IArena { function deposit() external payable; function requestExit() external; function forceExit() external; }
contract Attacker {
  IArena a; uint256 public hits;
  constructor(IArena a_) { a = a_; }
  function join() external payable { a.deposit{value: msg.value}(); a.requestExit(); }
  function exit() external { a.forceExit(); }
  receive() external payable { hits++; if (hits < 3) a.forceExit(); }
}`;
    const out = JSON.parse(
      solc.compile(JSON.stringify({ language: 'Solidity', sources: { 'A.sol': { content: src } }, settings: { evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })),
    );
    const c = out.contracts['A.sol'].Attacker;
    const hash = await walletOf(DAVE).deployContract({ abi: c.abi, bytecode: `0x${c.evm.bytecode.object}`, args: [arena] });
    const attacker = (await pub.waitForTransactionReceipt({ hash })).contractAddress!;
    const w = walletOf(DAVE);
    await pub.waitForTransactionReceipt({ hash: await w.writeContract({ address: attacker, abi: c.abi, functionName: 'join', value: AVAX * UNIT }) });
    await rpc('evm_increaseTime', [61]);
    await rpc('evm_mine');
    const before = await bal(arena);
    await assert.rejects(w.writeContract({ address: attacker, abi: c.abi, functionName: 'exit' }));
    assert.equal(await bal(arena), before, 'rien n’est sorti du coffre');
    await invariant();
  });
});
