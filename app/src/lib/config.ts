import { DEFAULT_NETWORK, NETWORKS, explorerLink, isNetworkName, networkInfo, type NetworkInfo } from '@solarena/sdk';

const env = import.meta.env;

export const SERVER_URL = env.VITE_SERVER_URL || 'ws://localhost:8787';
export const NETWORK = networkInfo(env.VITE_NETWORK || DEFAULT_NETWORK);
export const RPC_URL = env.VITE_RPC_URL || NETWORK.rpcUrl;
export const GITHUB_URL = env.VITE_GITHUB_URL || 'https://github.com/devjojo05/SolArena';

export interface ChainTarget {
  info: NetworkInfo;
  rpcUrl: string;
}

export function chainOf(network: string | undefined): ChainTarget {
  const name = network && isNetworkName(network) ? network : NETWORK.name;
  const info = NETWORKS[name];
  return { info, rpcUrl: name === NETWORK.name ? RPC_URL : info.rpcUrl };
}

export function explorerUrl(kind: 'address' | 'tx', value: string, network: string = NETWORK.name): string | null {
  return explorerLink(network, kind, value);
}
