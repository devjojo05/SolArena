import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const KEY = 'solarena.demo.evm';

export interface DemoAccount {
  pubkey: string;
  sign(message: string): Promise<string>;
}

export async function loadDemoAccount(create: boolean): Promise<DemoAccount | null> {
  let key = sessionStorage.getItem(KEY);
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
    if (!create) return null;
    key = generatePrivateKey();
    sessionStorage.setItem(KEY, key);
  }
  const account = privateKeyToAccount(key as `0x${string}`);
  return { pubkey: account.address, sign: (message) => account.signMessage({ message }) };
}

export function forgetDemoAccount(): void {
  sessionStorage.removeItem(KEY);
}
