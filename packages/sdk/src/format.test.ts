import { describe, expect, it } from 'vitest';
import { U64_MAX, avaxToUnits, formatAvax, isAddressString, shortAddress, unitsToAvax } from './index';

describe('AVAX formatting', () => {
  it('unitsToAvax', () => {
    expect(unitsToAvax(0n)).toBe('0');
    expect(unitsToAvax(1n)).toBe('0.000000001');
    expect(unitsToAvax(1_000_000_000n)).toBe('1');
    expect(unitsToAvax(1_500_000_000n)).toBe('1.5');
    expect(unitsToAvax(1_234_567_891n)).toBe('1.234567891');
    expect(unitsToAvax(10_000_000n)).toBe('0.01');
    expect(unitsToAvax(-20_000_000n)).toBe('-0.02');
    expect(unitsToAvax(U64_MAX)).toBe('18446744073.709551615');
    expect(formatAvax('980000000')).toBe('0.98 AVAX');
  });

  it('avaxToUnits', () => {
    expect(avaxToUnits('1')).toBe(1_000_000_000n);
    expect(avaxToUnits('0.001')).toBe(1_000_000n);
    expect(avaxToUnits('.5')).toBe(500_000_000n);
    expect(avaxToUnits('2.')).toBe(2_000_000_000n);
    expect(avaxToUnits(' 0,25 ')).toBe(250_000_000n);
    expect(avaxToUnits('0.000000001')).toBe(1n);
    expect(avaxToUnits('0')).toBe(0n);
    expect(avaxToUnits('000.100')).toBe(100_000_000n);
    expect(avaxToUnits('18446744073.709551615')).toBe(U64_MAX);
    expect(avaxToUnits('0.1')).toBe(100_000_000n);
    expect(avaxToUnits('0.3')).toBe(300_000_000n);
  });

  it('avaxToUnits rejects bad input', () => {
    for (const bad of ['', ' ', '.', '-1', '+1', '1e9', 'abc', '1.2.3', '1..2', '0.0000000001', '18446744073.709551616', 'NaN', '1 000', '0x10']) {
      expect(() => avaxToUnits(bad), bad).toThrow();
    }
  });

  it('round trip', () => {
    for (const l of [0n, 1n, 999n, 1_000_000_000n, 123_456_789_012n, U64_MAX]) expect(avaxToUnits(unitsToAvax(l))).toBe(l);
  });

  it('shortAddress', () => {
    expect(shortAddress('0x52908400098527886E0F7030069857D2E4169EE7')).toBe('0x5290…9EE7');
    expect(shortAddress('abc')).toBe('abc');
  });

  it('isAddressString', () => {
    expect(isAddressString('0x52908400098527886E0F7030069857D2E4169EE7')).toBe(true);
    expect(isAddressString('0x52908400098527886e0f7030069857d2e4169ee7')).toBe(true);
    for (const bad of ['', '0x', '0x1234', '52908400098527886E0F7030069857D2E4169EE7', '0x52908400098527886E0F7030069857D2E4169EEG', 42, null])
      expect(isAddressString(bad), String(bad)).toBe(false);
  });
});
