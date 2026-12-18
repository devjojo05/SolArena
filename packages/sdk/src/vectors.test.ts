import { describe, expect, it } from 'vitest';
import vectors from '../../../docs/test-vectors.json';
import {
  FEE_BPS,
  UNITS_PER_AVAX,
  bytesToHex,
  fairRandom,
  fairRandomFromHex,
  fairStream,
  feeOf,
  hexToBytes,
  reactionDelayMs,
  serverSeedHash,
  sha256,
  verifyServerSeed,
  winPayout,
} from './index';

describe('test-vectors.json', () => {
  it('fee rate and unit', () => {
    expect(FEE_BPS).toBe(BigInt(vectors.feeBps));
    expect(UNITS_PER_AVAX).toBe(BigInt(vectors.unitsPerAvax));
  });

  it('fees', () => {
    for (const { amount, fee } of vectors.vectors.fees) {
      expect(feeOf(BigInt(amount))).toBe(BigInt(fee));
      expect(winPayout(BigInt(amount))).toEqual({ fee: BigInt(fee), winnerGets: BigInt(amount) - BigInt(fee) });
    }
  });

  it('fair randomness, stream and verification', () => {
    const f = vectors.vectors.fair;
    const seed = hexToBytes(f.server_seed_hex);
    const r = fairRandom(seed, f.creator_seed, f.opponent_seed);
    expect(bytesToHex(r)).toBe(f.random_hex);
    expect(fairRandomFromHex(f.server_seed_hex.toUpperCase(), f.creator_seed, f.opponent_seed)).toEqual(r);
    expect(fairStream(r, 0)).toEqual(sha256(Uint8Array.from([...r, 0, 0, 0, 0])));
    expect(fairStream(r, 0x01020304)).toEqual(sha256(Uint8Array.from([...r, 4, 3, 2, 1])));
    const s1 = fairStream(r, 1);
    expect(reactionDelayMs(r, 1)).toBe(2000 + ((s1[0]! | (s1[1]! << 8)) % 4000));
    expect(verifyServerSeed(f.server_seed_hex, serverSeedHash(seed))).toBe(true);
    expect(verifyServerSeed(f.server_seed_hex, bytesToHex(r))).toBe(false);
    expect(verifyServerSeed('zz', serverSeedHash(seed))).toBe(false);
  });
});
