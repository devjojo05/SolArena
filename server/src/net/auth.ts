import { randomBytes } from 'node:crypto';
import { getAddress, recoverMessageAddress, type Hex } from 'viem';
import { authMessage } from '@solarena/sdk';

export function newChallenge(): string {
  return randomBytes(32).toString('hex');
}

export async function verifyAuth(challenge: string, address: string, signature: string): Promise<boolean> {
  try {
    const signer = await recoverMessageAddress({ message: authMessage(challenge), signature: signature as Hex });
    return signer === getAddress(address);
  } catch {
    return false;
  }
}
