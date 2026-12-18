import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  getAddress,
  http,
  type Address,
  type Hash,
  type PrivateKeyAccount,
  type PublicClient,
  type Transport,
  type WalletClient,
} from 'viem';
import {
  ARENA_ABI,
  ARENA_BYTECODE,
  TREASURY,
  WEI_PER_UNIT,
  arenaErrorOf,
  explorerLink,
  isArenaContract,
  networkInfo,
  readAllSeats,
  readVault,
  treasuryIsSet,
  unitsToAvax,
  type NetworkInfo,
  type NetworkName,
} from '@solarena/sdk';
import { BaseChain } from './baseChain';
import { SendError, type Op, type OpSender, type SeatSnapshot } from './types';

export interface EvmChainOptions {
  network: NetworkName;
  rpcUrl: string;
  referee: PrivateKeyAccount;
  arenaAddress: Address | null;
  vaultName: string;
  publicUrl: string;
  minDeposit: bigint;
  dataDir: string;
  log?: (m: string) => void;
  transport?: Transport;
  receiptTimeoutMs?: number;
  pollMs?: number;
}

type Clients = { pub: PublicClient; wallet: WalletClient; account: PrivateKeyAccount; net: NetworkInfo };

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const avax = (wei: bigint) => unitsToAvax(wei / WEI_PER_UNIT);
const firstLine = (e: unknown) => (e instanceof BaseError ? e.shortMessage : (e as Error)?.message ?? String(e)).split('\n')[0]!;

function isRevert(e: unknown): boolean {
  return e instanceof BaseError && e.walk((x) => x instanceof ContractFunctionRevertedError) instanceof ContractFunctionRevertedError;
}

function classify(e: unknown, signature?: string): SendError {
  const name = arenaErrorOf(e);
  if (name) return new SendError(name, name !== 'BadNonce', name, signature);
  if (isRevert(e)) return new SendError(`transaction refusée par le contrat : ${firstLine(e)}`, true, 'Revert', signature);
  return new SendError(firstLine(e), false, undefined, signature);
}

const settleArgs = (op: Extract<Op, { kind: 'settle' }>, nonce: bigint) =>
  [nonce, getAddress(op.winner), getAddress(op.loser), BigInt(op.amount), op.game, BigInt(op.gameId)] as const;
const cashOutArgs = (op: Extract<Op, { kind: 'cash_out' }>, nonce: bigint) => [nonce, getAddress(op.player), BigInt(op.amount)] as const;

interface Inflight {
  eoaNonce: number;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
}

class EvmSender implements OpSender {
  private inflight = new Map<string, Inflight>();

  constructor(
    private readonly c: Clients,
    private readonly arena: Address,
    private readonly timeoutMs: number,
    private readonly pollMs: number,
  ) {}

  async fetchNextNonce(): Promise<bigint> {
    return this.c.pub.readContract({ address: this.arena, abi: ARENA_ABI, functionName: 'nextNonce' });
  }

  async send(op: Op, nonce: bigint, onSent: (signature: string) => void): Promise<string> {
    const { pub, wallet, account, net } = this.c;
    const base = { address: this.arena, abi: ARENA_ABI, account } as const;
    let gas: bigint;
    try {
      gas =
        op.kind === 'settle'
          ? await pub.estimateContractGas({ ...base, functionName: 'settle', args: settleArgs(op, nonce) })
          : await pub.estimateContractGas({ ...base, functionName: 'cashOut', args: cashOutArgs(op, nonce) });
    } catch (e) {
      throw classify(e);
    }
    const key = nonce.toString();
    const prev = this.inflight.get(key);
    const fees = await pub.estimateFeesPerGas();
    let maxFeePerGas = fees.maxFeePerGas;
    let maxPriorityFeePerGas = fees.maxPriorityFeePerGas;
    if (prev) {
      const bump = (v: bigint) => (v * 125n) / 100n + 1n;
      if (bump(prev.maxFeePerGas) > maxFeePerGas) maxFeePerGas = bump(prev.maxFeePerGas);
      if (bump(prev.maxPriorityFeePerGas) > maxPriorityFeePerGas) maxPriorityFeePerGas = bump(prev.maxPriorityFeePerGas);
    }
    const eoaNonce = prev?.eoaNonce ?? (await pub.getTransactionCount({ address: account.address, blockTag: 'pending' }));
    let hash: Hash;
    try {
      const tx = { ...base, chain: net.chain, nonce: eoaNonce, gas: (gas * 13n) / 10n, maxFeePerGas, maxPriorityFeePerGas } as const;
      hash =
        op.kind === 'settle'
          ? await wallet.writeContract({ ...tx, functionName: 'settle', args: settleArgs(op, nonce) })
          : await wallet.writeContract({ ...tx, functionName: 'cashOut', args: cashOutArgs(op, nonce) });
    } catch (e) {
      const text = `${firstLine(e)} ${(e as Error).message ?? ''}`;
      if (/insufficient funds/i.test(text))
        throw new SendError(`l'arbitre ${account.address} n'a plus assez d'AVAX pour payer les frais (${firstLine(e)})`, false);
      if (/nonce too low|nonce.*(already|used)|already known/i.test(text)) this.inflight.delete(key);
      throw classify(e);
    }
    this.inflight.set(key, { eoaNonce, maxFeePerGas, maxPriorityFeePerGas });
    onSent(hash);
    let receipt;
    try {
      receipt = await pub.waitForTransactionReceipt({ hash, timeout: this.timeoutMs, pollingInterval: this.pollMs });
    } catch (e) {
      throw new SendError(`confirmation trop lente : ${firstLine(e)}`, false, undefined, hash);
    }
    this.inflight.delete(key);
    if (receipt.status !== 'success') throw new SendError('transaction annulée par le réseau', false, undefined, receipt.transactionHash);
    return receipt.transactionHash;
  }

  async settled(nonce: bigint): Promise<void> {
    const key = nonce.toString();
    const prev = this.inflight.get(key);
    if (!prev) return;
    const deadline = Date.now() + 180_000;
    while (Date.now() < deadline) {
      try {
        if ((await this.c.pub.getTransactionCount({ address: this.c.account.address, blockTag: 'latest' })) > prev.eoaNonce) break;
      } catch {}
      await sleep(2000);
    }
    this.inflight.delete(key);
  }
}

export interface Deployment {
  network: NetworkName;
  chainId: number;
  address: Address;
  referee: Address;
  txHash: Hash;
  deployedAt: string;
}

export class EvmChain extends BaseChain {
  readonly mode = 'evm' as const;
  readonly network: NetworkName;
  readonly chainId: number;
  readonly vault: string;
  readonly referee: string;
  readonly pub: PublicClient;
  ready = false;
  private stopped = false;
  private readonly log: (m: string) => void;

  private constructor(
    private readonly c: Clients,
    arena: Address,
    private readonly o: EvmChainOptions,
  ) {
    const log = o.log ?? ((m: string) => console.log(m));
    super(new EvmSender(c, arena, o.receiptTimeoutMs ?? 90_000, o.pollMs ?? 1000), o.dataDir, 'journal.jsonl', { log, scope: `${c.net.name}:${arena}` });
    this.network = c.net.name;
    this.chainId = c.net.chain.id;
    this.vault = arena;
    this.referee = c.account.address;
    this.pub = c.pub;
    this.log = log;
  }

  static async create(o: EvmChainOptions): Promise<EvmChain> {
    const log = o.log ?? ((m: string) => console.log(m));
    const net = networkInfo(o.network);
    if (net.name !== 'local' && !treasuryIsSet())
      throw new Error("L'adresse de trésorerie (2 %) n'est pas encore écrite dans contracts/Arena.sol : impossible de lancer le mode réel.");
    const transport = o.transport ?? http(o.rpcUrl, { retryCount: 3, timeout: 20_000 });
    const pub = createPublicClient({ chain: net.chain, transport, pollingInterval: o.pollMs ?? 1000 }) as PublicClient;
    const wallet = createWalletClient({ chain: net.chain, transport, account: o.referee });
    const c: Clients = { pub, wallet, account: o.referee, net };
    log(`Réseau : ${net.label} (${o.rpcUrl})`);
    log(`Clé de l'arbitre (serveur de jeu) : ${o.referee.address} : elle paie les frais de transaction en AVAX.`);
    const remoteId = await retry(() => pub.getChainId(), 'connexion au réseau', log);
    if (remoteId !== net.chain.id) throw new Error(`Le RPC ${o.rpcUrl} est sur la chaîne ${remoteId}, alors que ${net.label} est la chaîne ${net.chain.id}.`);
    const arena = await EvmChain.resolveArena(c, o, log);
    return new EvmChain(c, arena, o);
  }

  private static deploymentFile(o: EvmChainOptions): string {
    return join(o.dataDir, `arena-${o.network}-${o.referee.address}.json`);
  }

  private static async resolveArena(c: Clients, o: EvmChainOptions, log: (m: string) => void): Promise<Address> {
    const file = EvmChain.deploymentFile(o);
    let address = o.arenaAddress;
    if (!address && existsSync(file)) address = (JSON.parse(readFileSync(file, 'utf8')) as Deployment).address;
    if (address) {
      if (!(await retry(() => isArenaContract(c.pub, address!), 'lecture du contrat', log)))
        throw new Error(`Le contrat ${address} n'est pas un coffre SolArena identique à contracts/Arena.sol (empreinte du code différente).`);
      const v = await retry(() => readVault(c.pub, address!), 'lecture du coffre', log);
      if (v.referee !== c.account.address)
        throw new Error(`Le coffre ${address} appartient à l'arbitre ${v.referee}, pas à cette clé (${c.account.address}).`);
      return getAddress(address);
    }
    let delay = 5000;
    for (;;) {
      const balance = await retry(() => c.pub.getBalance({ address: c.account.address }), 'lecture du solde', log);
      if (balance === 0n) {
        log(`L'arbitre ${c.account.address} n'a pas d'AVAX : envoie-lui environ 0,1 AVAX pour déployer le coffre et payer les frais.`);
        if (c.net.faucet) log(`AVAX de test gratuits : ${c.net.faucet}`);
        await sleep(delay);
        delay = Math.min(60_000, delay * 2);
        continue;
      }
      try {
        log(`Déploiement du coffre « ${o.vaultName} » sur ${c.net.label}…`);
        const txHash = await c.wallet.deployContract({
          abi: ARENA_ABI,
          bytecode: ARENA_BYTECODE,
          args: [o.minDeposit, o.vaultName, o.publicUrl],
          account: c.account,
          chain: c.net.chain,
        });
        const receipt = await c.pub.waitForTransactionReceipt({ hash: txHash, timeout: 180_000 });
        if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error('le déploiement a été annulé par le réseau');
        const dep: Deployment = {
          network: o.network,
          chainId: c.net.chain.id,
          address: getAddress(receipt.contractAddress),
          referee: c.account.address,
          txHash,
          deployedAt: new Date().toISOString(),
        };
        mkdirSync(o.dataDir, { recursive: true });
        writeFileSync(file, JSON.stringify(dep, null, 2) + '\n');
        const cost = receipt.gasUsed * receipt.effectiveGasPrice;
        log(`Coffre déployé : ${dep.address} (coût : ${avax(cost)} AVAX, rien n'est bloqué).`);
        const link = explorerLink(o.network, 'address', dep.address);
        if (link) log(`Explorateur : ${link}`);
        return dep.address;
      } catch (e) {
        log(`Déploiement impossible : ${firstLine(e)} ; nouvel essai dans ${delay / 1000} s`);
        await sleep(delay);
        delay = Math.min(60_000, delay * 2);
      }
    }
  }

  async start(): Promise<void> {
    log2(this.log, this.vault, this.network);
    void this.init();
  }

  private async init(): Promise<void> {
    let delay = 2000;
    while (!this.stopped) {
      try {
        await this.ensureVault();
        await this.startQueue();
        this.ready = true;
        this.log('Coffre prêt, file des transactions démarrée.');
        return;
      } catch (e) {
        this.log(`Préparation du coffre impossible : ${firstLine(e)} ; nouvel essai dans ${delay / 1000} s`);
        await sleep(delay);
        delay = Math.min(30_000, delay * 2);
      }
    }
  }

  private async ensureVault(): Promise<void> {
    const arena = this.vault as Address;
    const v = await readVault(this.c.pub, arena);
    if (!v.open || v.url !== this.o.publicUrl) {
      const hash = await this.c.wallet.writeContract({
        address: arena,
        abi: ARENA_ABI,
        functionName: 'update',
        args: [true, this.o.publicUrl],
        account: this.c.account,
        chain: this.c.net.chain,
      });
      const r = await this.c.pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
      if (r.status !== 'success') throw new Error('mise à jour du coffre annulée');
      this.log(`Coffre mis à jour (ouvert, url = ${this.o.publicUrl}).`);
    }
    const balance = await this.c.pub.getBalance({ address: this.c.account.address });
    this.log(`Solde de l'arbitre : ${avax(balance)} AVAX. Coffre : ${unitsToAvax(v.totalBalance)} AVAX, ${v.playerCount} joueur(s). Trésorerie (2 %) : ${TREASURY}`);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    await super.stop();
  }

  async fetchSeats(): Promise<SeatSnapshot[]> {
    const seats = await readAllSeats(this.c.pub, this.vault as Address);
    return seats.map((s) => ({
      player: s.player,
      balance: s.balance,
      won: s.won,
      lost: s.lost,
      games: s.games,
      exitRequestedAt: s.exitRequestedAt,
    }));
  }
}

function log2(log: (m: string) => void, vault: string, network: string): void {
  log(`Coffre (smart contract) : ${vault}`);
  const link = explorerLink(network, 'address', vault);
  if (link) log(`Vérifiable par tous : ${link}`);
}

async function retry<T>(fn: () => Promise<T>, what: string, log: (m: string) => void): Promise<T> {
  let delay = 2000;
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= 8) throw e;
      log(`Échec (${what}) : ${firstLine(e)} ; nouvel essai dans ${delay / 1000} s`);
      await sleep(delay);
      delay = Math.min(30_000, delay * 2);
    }
  }
}
