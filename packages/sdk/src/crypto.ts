import { sha256 as nobleSha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js';

export { bytesToHex, hexToBytes, randomBytes, utf8ToBytes };

export function sha256(...parts: Uint8Array[]): Uint8Array {
  if (parts.length === 1) return nobleSha256(parts[0]!);
  const h = nobleSha256.create();
  for (const p of parts) h.update(p);
  return h.digest();
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function u32Le(value: number): Uint8Array {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff_ffff) throw new Error(`u32 hors limites : ${value}`);
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value, true);
  return out;
}

export function readU16le(b: Uint8Array, offset = 0): number {
  if (offset < 0 || offset + 2 > b.length) throw new Error('octets insuffisants');
  return b[offset]! | (b[offset + 1]! << 8);
}

export function readU32le(b: Uint8Array, offset = 0): number {
  if (offset < 0 || offset + 4 > b.length) throw new Error('octets insuffisants');
  return (b[offset]! | (b[offset + 1]! << 8) | (b[offset + 2]! << 16) | (b[offset + 3]! << 24)) >>> 0;
}

export function fairRandom(serverSeed: Uint8Array, creatorSeed: string, opponentSeed: string): Uint8Array {
  return sha256(serverSeed, utf8ToBytes(creatorSeed), utf8ToBytes(opponentSeed));
}

export function fairStream(r: Uint8Array, i: number): Uint8Array {
  return sha256(r, u32Le(i));
}

export class FairRng {
  private block: Uint8Array = new Uint8Array(0);
  private pos = 32;
  private index: number;

  constructor(
    private readonly r: Uint8Array,
    start = 0,
  ) {
    this.index = start;
  }

  u32(): number {
    if (this.pos + 4 > 32) {
      this.block = fairStream(this.r, this.index++);
      this.pos = 0;
    }
    const v = readU32le(this.block, this.pos);
    this.pos += 4;
    return v;
  }

  int(n: number): number {
    if (!Number.isInteger(n) || n < 1 || n > 0xffff_ffff) throw new Error(`borne invalide : ${n}`);
    return this.u32() % n;
  }
}

export function newServerSeed(): Uint8Array {
  return randomBytes(32);
}

export function serverSeedHash(serverSeed: Uint8Array): string {
  return bytesToHex(sha256(serverSeed));
}

export function verifyServerSeed(serverSeedHex: string, expectedHashHex: string): boolean {
  if (!/^[0-9a-fA-F]{64}$/.test(serverSeedHex) || !/^[0-9a-fA-F]{64}$/.test(expectedHashHex)) return false;
  return serverSeedHash(hexToBytes(serverSeedHex.toLowerCase())) === expectedHashHex.toLowerCase();
}

export function fairRandomFromHex(serverSeedHex: string, creatorSeed: string, opponentSeed: string): Uint8Array {
  if (!/^[0-9a-fA-F]{64}$/.test(serverSeedHex)) throw new Error('graine serveur invalide');
  return fairRandom(hexToBytes(serverSeedHex.toLowerCase()), creatorSeed, opponentSeed);
}

export const authMessage = (challenge: string): string =>
  `SolArena : connexion au serveur de jeu.\nCette signature est gratuite et n'autorise aucun paiement.\n\nCode : ${challenge}`;
