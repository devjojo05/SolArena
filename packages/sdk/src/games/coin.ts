import { fairStream } from '../crypto';

export const COIN_FLIP_MS = 2600;
export const COIN_STREAM = 0xffff_fff0;

export function firstPlayer(r: Uint8Array): 'creator' | 'opponent' {
  return (fairStream(r, COIN_STREAM)[0]! & 1) === 0 ? 'creator' : 'opponent';
}
