import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import hre from 'hardhat';
import { createPublicClient, createWalletClient, custom, parseEther, type Address, type PublicClient } from 'viem';
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import { hardhat } from 'viem/chains';
import { ARENA_ABI, GameId, TREASURY, WEI_PER_UNIT, feeOf, readSeat, readVault } from '@solarena/sdk';
import { EvmChain } from '../src/ledger/evmChain';
import { Ledger } from '../src/ledger/balances';
import type { TxEvent } from '../src/ledger/types';
import { SOL as AVAX, quiet, tempDir } from './helpers';

const conn = await hre.network.connect();
const transport = custom(conn.provider);
const pub = createPublicClient({ chain: hardhat, transport, pollingInterval: 20 }) as PublicClient;

async function funded(avax = '10'): Promise<PrivateKeyAccount> {
  const a = privateKeyToAccount(generatePrivateKey());
  await conn.provider.request({ method: 'hardhat_setBalance', params: [a.address, `0x${parseEther(avax).toString(16)}`] });
  return a;
}

async function deposit(player: PrivateKeyAccount, vault: string, units: bigint): Promise<void> {
  const w = createWalletClient({ chain: hardhat, transport, account: player });
  const hash = await w.writeContract({ address: vault as Address, abi: ARENA_ABI, functionName: 'deposit', value: units * WEI_PER_UNIT });
  expect((await pub.waitForTransactionReceipt({ hash })).status).toBe('success');
}

function chainOpts(referee: PrivateKeyAccount, dataDir: string, arenaAddress: Address | null = null) {
  return {
    network: 'local' as const,
    rpcUrl: 'hardhat (en mémoire)',
    referee,
    arenaAddress,
    vaultName: 'Test',
    publicUrl: 'ws://localhost:1',
    minDeposit: 10_000_000n,
    dataDir,
    log: quiet,
    transport,
    pollMs: 20,
    receiptTimeoutMs: 10_000,
  };
}

function waitTx(chain: EvmChain, pred: (e: TxEvent) => boolean, timeoutMs = 10_000): Promise<TxEvent> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('transaction non confirmée')), timeoutMs);
    const on = (e: TxEvent) => {
      if (!pred(e)) return;
      clearTimeout(timer);
      chain.off('tx', on);
      resolve(e);
    };
    chain.on('tx', on);
  });
}

describe('EvmChain sur une blockchain EVM locale (hardhat)', () => {
  let referee: PrivateKeyAccount;
  let dir: string;
  let chain: EvmChain;
  let ledger: Ledger;
  let alice: PrivateKeyAccount;
  let bob: PrivateKeyAccount;

  beforeAll(async () => {
    referee = await funded('5');
    dir = tempDir();
    chain = await EvmChain.create(chainOpts(referee, dir));
    ledger = new Ledger(chain, { pollMs: 0, log: quiet });
    await ledger.start();
    for (let i = 0; i < 200 && !chain.ready; i++) await new Promise((r) => setTimeout(r, 20));
    alice = await funded();
    bob = await funded();
  });

  afterAll(async () => {
    await ledger?.stop();
    await conn.close();
  });

  it('déploie le coffre lui-même, ouvert, avec cette clé comme arbitre', async () => {
    expect(chain.ready).toBe(true);
    const v = await readVault(pub, chain.vault as Address);
    expect(v).toMatchObject({ referee: referee.address, open: true, minDeposit: 10_000_000n, name: 'Test', url: 'ws://localhost:1', nextNonce: 0n });
  });

  it('voit les dépôts faits directement dans le contrat', async () => {
    await deposit(alice, chain.vault, AVAX);
    await deposit(bob, chain.vault, AVAX);
    await ledger.poll();
    expect(ledger.account(alice.address)).toMatchObject({ chain: AVAX, available: AVAX });
    expect(ledger.account(bob.address)).toMatchObject({ chain: AVAX, available: AVAX });
  });

  it('enregistre un gain on-chain : 98 % au gagnant, 2 % à la trésorerie', async () => {
    const before = await pub.getBalance({ address: TREASURY });
    const stake = AVAX / 10n;
    const done = waitTx(chain, (e) => e.op.kind === 'settle' && e.status === 'confirmed');
    chain.submit({ kind: 'settle', winner: alice.address, loser: bob.address, amount: stake.toString(), game: GameId.TicTacToe, gameId: '1' });
    const e = await done;
    expect(e.signature).toMatch(/^0x[0-9a-f]{64}$/);
    expect((await pub.getBalance({ address: TREASURY })) - before).toBe(feeOf(stake) * WEI_PER_UNIT);
    expect((await readSeat(pub, chain.vault as Address, alice.address)).balance).toBe(AVAX + stake - feeOf(stake));
    expect((await readSeat(pub, chain.vault as Address, bob.address)).balance).toBe(AVAX - stake);
    await ledger.poll();
    expect(ledger.account(alice.address).chain).toBe(AVAX + stake - feeOf(stake));
  });

  it('abandonne une opération impossible sans bloquer les suivantes', async () => {
    const failed = waitTx(chain, (e) => e.status === 'failed');
    chain.submit({ kind: 'settle', winner: alice.address, loser: bob.address, amount: (10n * AVAX).toString(), game: GameId.Rps, gameId: '2' });
    expect((await failed).error).toBe('InsufficientBalance');
    const ok = waitTx(chain, (e) => e.op.kind === 'settle' && e.status === 'confirmed');
    chain.submit({ kind: 'settle', winner: bob.address, loser: alice.address, amount: '1000', game: GameId.Rps, gameId: '3' });
    await ok;
    expect((await readVault(pub, chain.vault as Address)).nextNonce).toBe(2n);
  });

  it('retrait : le contrat paie le joueur directement, l’arbitre ne touche rien', async () => {
    const before = await pub.getBalance({ address: alice.address });
    const done = waitTx(chain, (e) => e.op.kind === 'cash_out' && e.status === 'confirmed');
    expect(ledger.withdraw(alice.address, AVAX / 2n)).toBeNull();
    await done;
    expect((await pub.getBalance({ address: alice.address })) - before).toBe((AVAX / 2n) * WEI_PER_UNIT);
  });

  it('au redémarrage, réutilise le même coffre (pas de nouveau déploiement)', async () => {
    const again = await EvmChain.create(chainOpts(referee, dir));
    expect(again.vault).toBe(chain.vault);
  });

  it('refuse une adresse qui n’est pas un coffre SolArena, ou le coffre d’un autre arbitre', async () => {
    await expect(EvmChain.create(chainOpts(referee, tempDir(), alice.address))).rejects.toThrow(/pas un coffre SolArena/);
    const other = await funded('1');
    await expect(EvmChain.create(chainOpts(other, tempDir(), chain.vault as Address))).rejects.toThrow(/appartient à l'arbitre/);
  });

  it('mode réel : refuse une trésorerie vide, puis un RPC branché sur la mauvaise chaîne', async () => {
    const onFuji = EvmChain.create({ ...chainOpts(referee, tempDir()), network: 'fuji' });
    if (TREASURY === '0x0000000000000000000000000000000000000000') await expect(onFuji).rejects.toThrow(/trésorerie/);
    else await expect(onFuji).rejects.toThrow(/chaîne 31337/);
  });
});
