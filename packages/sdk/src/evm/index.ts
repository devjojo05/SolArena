import { BaseError, ContractFunctionRevertedError, getAddress, keccak256, type Address, type Chain, type PublicClient } from 'viem';
import { avalanche, avalancheFuji, hardhat } from 'viem/chains';
import { arenaErrorFromText, isArenaError, type ArenaErrorName } from '../constants';
import { ARENA_ABI, ARENA_RUNTIME_HASH } from './artifact';

export * from './artifact';

export type NetworkName = 'avalanche' | 'fuji' | 'local';

export interface NetworkInfo {
  name: NetworkName;
  label: string;
  chain: Chain;
  rpcUrl: string;
  explorer: string | null;
  faucet: string | null;
  testnet: boolean;
}

export const NETWORKS: Record<NetworkName, NetworkInfo> = {
  avalanche: {
    name: 'avalanche',
    label: 'Avalanche',
    chain: avalanche,
    rpcUrl: 'https://api.avax.network/ext/bc/C/rpc',
    explorer: 'https://snowtrace.io',
    faucet: null,
    testnet: false,
  },
  fuji: {
    name: 'fuji',
    label: 'Avalanche Fuji (réseau de test)',
    chain: avalancheFuji,
    rpcUrl: 'https://api.avax-test.network/ext/bc/C/rpc',
    explorer: 'https://testnet.snowtrace.io',
    faucet: 'https://core.app/tools/testnet-faucet/?subnet=c&token=c',
    testnet: true,
  },
  local: {
    name: 'local',
    label: 'Réseau local de test',
    chain: hardhat,
    rpcUrl: 'http://127.0.0.1:8545',
    explorer: null,
    faucet: null,
    testnet: true,
  },
};

export function isNetworkName(v: unknown): v is NetworkName {
  return v === 'avalanche' || v === 'fuji' || v === 'local';
}

export function networkInfo(name: string): NetworkInfo {
  const key = name === 'mainnet' ? 'avalanche' : name;
  if (!isNetworkName(key)) throw new Error(`Réseau inconnu : « ${name} » (avalanche, fuji ou local)`);
  return NETWORKS[key];
}

export function networkByChainId(chainId: number): NetworkInfo | null {
  return Object.values(NETWORKS).find((n) => n.chain.id === chainId) ?? null;
}

export function explorerLink(network: string | undefined, kind: 'address' | 'tx', value: string): string | null {
  if (!network || !isNetworkName(network)) return null;
  const base = NETWORKS[network].explorer;
  return base ? `${base}/${kind}/${value}` : null;
}

export interface VaultInfo {
  address: Address;
  referee: Address;
  open: boolean;
  minDeposit: bigint;
  nextNonce: bigint;
  totalBalance: bigint;
  createdAt: number;
  playerCount: number;
  name: string;
  url: string;
}

export interface SeatInfo {
  player: Address;
  balance: bigint;
  deposited: bigint;
  withdrawn: bigint;
  won: bigint;
  lost: bigint;
  games: number;
  exitRequestedAt: number;
  exists: boolean;
}

type RawSeat = { balance: bigint; deposited: bigint; withdrawn: bigint; won: bigint; lost: bigint; games: number; exitRequestedAt: bigint; exists: boolean };

const toSeat = (player: Address, s: RawSeat): SeatInfo => ({
  player: getAddress(player),
  balance: s.balance,
  deposited: s.deposited,
  withdrawn: s.withdrawn,
  won: s.won,
  lost: s.lost,
  games: Number(s.games),
  exitRequestedAt: Number(s.exitRequestedAt),
  exists: s.exists,
});

export type ArenaReader = Pick<PublicClient, 'readContract' | 'getCode'>;

export async function readVault(client: ArenaReader, address: Address): Promise<VaultInfo> {
  const v = await client.readContract({ address, abi: ARENA_ABI, functionName: 'info' });
  return {
    address: getAddress(address),
    referee: getAddress(v.referee),
    open: v.open,
    minDeposit: v.minDeposit,
    nextNonce: v.nextNonce,
    totalBalance: v.totalBalance,
    createdAt: Number(v.createdAt),
    playerCount: Number(v.playerCount),
    name: v.name,
    url: v.url,
  };
}

export async function readSeat(client: ArenaReader, vault: Address, player: Address): Promise<SeatInfo> {
  const s = await client.readContract({ address: vault, abi: ARENA_ABI, functionName: 'seatOf', args: [player] });
  return toSeat(player, s);
}

export async function readAllSeats(client: ArenaReader, vault: Address, page = 400): Promise<SeatInfo[]> {
  const out: SeatInfo[] = [];
  for (let start = 0n; ; start += BigInt(page)) {
    const [addrs, list] = await client.readContract({ address: vault, abi: ARENA_ABI, functionName: 'getSeats', args: [start, BigInt(page)] });
    addrs.forEach((a, i) => out.push(toSeat(a, list[i]!)));
    if (addrs.length < page) return out;
  }
}

export async function isArenaContract(client: ArenaReader, address: Address): Promise<boolean> {
  const code = await client.getCode({ address });
  return !!code && code !== '0x' && keccak256(code) === ARENA_RUNTIME_HASH;
}

export function arenaErrorOf(e: unknown): ArenaErrorName | null {
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
    const name = r instanceof ContractFunctionRevertedError ? r.data?.errorName : undefined;
    if (isArenaError(name)) return name;
    return arenaErrorFromText(`${e.shortMessage}\n${e.details ?? ''}\n${e.message}`);
  }
  return e instanceof Error ? arenaErrorFromText(e.message) : null;
}
