import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAddress, isAddress, type Address } from 'viem';
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import { DEFAULT_NETWORK, MIN_DEPOSIT_UNITS, avaxToUnits, networkInfo, type NetworkName } from '@solarena/sdk';

export const SERVER_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export type ChainMode = 'evm' | 'mock';

export interface Config {
  chainMode: ChainMode;
  network: NetworkName;
  rpcUrl: string;
  arenaAddress: Address | null;
  refereeKeyPath: string;
  vaultName: string;
  publicUrl: string;
  minDeposit: bigint;
  port: number;
  dataDir: string;
}

export function resolveFromServer(p: string): string {
  return isAbsolute(p) ? p : resolve(SERVER_DIR, p);
}

function nonEmpty(v: string | undefined): string | undefined {
  const t = v?.trim();
  return t ? t : undefined;
}

export function loadDotEnv(file = resolve(SERVER_DIR, '.env')): void {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trimStart().startsWith('#')) continue;
    const key = m[1]!;
    if (process.env[key] === undefined) process.env[key] = m[2]!.replace(/^(['"])(.*)\1$/, '$2');
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const modeRaw = (nonEmpty(env.CHAIN_MODE) ?? 'evm').toLowerCase();
  const chainMode = modeRaw === 'avalanche' ? 'evm' : modeRaw;
  if (chainMode !== 'evm' && chainMode !== 'mock') throw new Error(`CHAIN_MODE invalide : « ${modeRaw} » (evm ou mock)`);
  const network = networkInfo(nonEmpty(env.NETWORK) ?? DEFAULT_NETWORK);
  const rpcUrl = nonEmpty(env.RPC_URL) ?? network.rpcUrl;
  const port = Number(nonEmpty(env.PORT) ?? 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`PORT invalide : « ${env.PORT} »`);
  const arenaRaw = nonEmpty(env.ARENA_ADDRESS);
  if (arenaRaw && !isAddress(arenaRaw, { strict: false })) throw new Error(`ARENA_ADDRESS invalide : « ${arenaRaw} »`);
  const minDeposit = avaxToUnits(nonEmpty(env.MIN_DEPOSIT) ?? '0.01');
  if (minDeposit < MIN_DEPOSIT_UNITS) throw new Error('MIN_DEPOSIT doit être au moins 0.001 AVAX');
  const vaultName = nonEmpty(env.VAULT_NAME) ?? 'SolArena';
  if (Buffer.byteLength(vaultName) > 32) throw new Error('VAULT_NAME trop long (32 octets maximum)');
  const publicUrl = nonEmpty(env.PUBLIC_URL) ?? `ws://localhost:${port}`;
  if (Buffer.byteLength(publicUrl) > 128) throw new Error('PUBLIC_URL trop longue (128 octets maximum)');
  return {
    chainMode,
    network: network.name,
    rpcUrl,
    arenaAddress: arenaRaw ? getAddress(arenaRaw) : null,
    refereeKeyPath: resolveFromServer(nonEmpty(env.REFEREE_KEY) ?? 'keys/referee.key'),
    vaultName,
    publicUrl,
    minDeposit,
    port,
    dataDir: resolveFromServer(nonEmpty(env.DATA_DIR) ?? 'data'),
  };
}

export function loadOrCreateRefereeKey(path: string, log: (m: string) => void = console.log): PrivateKeyAccount {
  if (existsSync(path)) {
    const raw = readFileSync(path, 'utf8').trim();
    const key = (raw.startsWith('0x') ? raw : `0x${raw}`) as `0x${string}`;
    if (!/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error(`Fichier de clé invalide : ${path} (clé privée hexadécimale attendue)`);
    return privateKeyToAccount(key);
  }
  const key = generatePrivateKey();
  const account = privateKeyToAccount(key);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, key + '\n', { mode: 0o600 });
  log(`Nouvelle clé d'arbitre créée : ${path} (${account.address}) : elle a besoin d'un peu d'AVAX pour les frais.`);
  return account;
}
