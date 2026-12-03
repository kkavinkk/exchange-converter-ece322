// ECE 322 team white-box tests for src/core.ts (Kavin: WB-01 to WB-13 + extras)
// Test IDs match the shared test-case sheet.
import { describe, expect, it } from 'vitest';
import {
  convertAmount,
  formatAmount,
  isValidAmount,
  isValidMarkupPercent,
  markupAmount,
} from '../../src/core';
import type { SavedState } from '../../src/types';

// Pinned rates (same as the black-box testers): 1 EUR = 2 USD = 150 JPY = 0.5 KWD
const quote = (rate: string) => ({ rate, date: '2026-12-01', fetchedAt: '2026-12-01T12:00:00.000Z' });
const state: SavedState = {
  version: 3,
  selected: ['EUR', 'USD', 'JPY', 'KWD'],
  source: 'USD',
  amount: '100',
  quotes: { USD: quote('2'), JPY: quote('150'), KWD: quote('0.5') },
  custom: {},
  lastChecked: null,
  chart: { base: 'EUR', quotes: ['USD'], range: '3M', mode: 'rate' },
  markup: { enabled: false, percent: '12.5' },
};

describe('isValidAmount', () => {
  it('WB-01 rejects input longer than 32 characters (length branch)', () => {
    expect(isValidAmount('1.' + '0'.repeat(31))).toBe(false); // 33 chars
    expect(isValidAmount('1.' + '0'.repeat(30))).toBe(true); // 32 chars, boundary
  });
  it('WB-02 rejects non-numeric text (regex branch)', () => {
    expect(isValidAmount('abc')).toBe(false);
    expect(isValidAmount('')).toBe(false);
    expect(isValidAmount('1.2.3')).toBe(false);
    expect(isValidAmount('1,000')).toBe(false);
    expect(isValidAmount('+5')).toBe(false);
    expect(isValidAmount(' 100')).toBe(false);
  });
  it('WB-03 rejects magnitude above 1e30', () => {
    expect(isValidAmount('1e30')).toBe(true); // boundary
    expect(isValidAmount('1.0000001e30')).toBe(false);
    expect(isValidAmount('-1.0000001e30')).toBe(false); // abs() applies to negatives
  });
  it('WB-04 accepts zero (isZero branch)', () => {
    expect(isValidAmount('0')).toBe(true);
    expect(isValidAmount('-0')).toBe(true);
    expect(isValidAmount('0.000')).toBe(true);
  });
  it('WB-05 rejects non-zero magnitude below 1e-30', () => {
    expect(isValidAmount('1e-30')).toBe(true); // boundary
    expect(isValidAmount('1e-31')).toBe(false);
  });
  it('accepts valid forms: decimals, leading dot, trailing dot, scientific, negative', () => {
    expect(isValidAmount('1.5')).toBe(true);
    expect(isValidAmount('.5')).toBe(true);
    expect(isValidAmount('5.')).toBe(true);
    expect(isValidAmount('1e5')).toBe(true);
    expect(isValidAmount('1E5')).toBe(true); // case-insensitive exponent
    expect(isValidAmount('-50')).toBe(true); // finding: negatives are accepted
  });
});

describe('isValidMarkupPercent', () => {
  it('accepts 0 to 1000 inclusive', () => {
    expect(isValidMarkupPercent('0')).toBe(true);
    expect(isValidMarkupPercent('12.5')).toBe(true);
    expect(isValidMarkupPercent('.5')).toBe(true);
    expect(isValidMarkupPercent('1000')).toBe(true);
  });
  it('rejects values above 1000', () => {
    expect(isValidMarkupPercent('1000.01')).toBe(false);
  });
  it('rejects negatives, text and empty input (regex branch)', () => {
    expect(isValidMarkupPercent('-5')).toBe(false);
    expect(isValidMarkupPercent('abc')).toBe(false);
    expect(isValidMarkupPercent('')).toBe(false);
    expect(isValidMarkupPercent('1e2')).toBe(false); // no scientific notation here
  });
  it('enforces the 10-character limit (length branch)', () => {
    expect(isValidMarkupPercent('12.5000000')).toBe(true); // 10 chars
    expect(isValidMarkupPercent('12.50000000')).toBe(false); // 11 chars
  });
  it('rejects non-string input (typeof branch)', () => {
    expect(isValidMarkupPercent(12.5 as unknown as string)).toBe(false);
  });
});

describe('markupAmount', () => {
  it('WB-06 returns null for an invalid percent', () => {
    expect(markupAmount('100', 'abc')).toBeNull();
    expect(markupAmount('100', '1000.01')).toBeNull();
  });
  it('WB-07 returns null for an amount longer than 128 characters', () => {
    expect(markupAmount('1'.repeat(129), '10')).toBeNull();
  });
  it('returns null for a non-numeric or non-string amount', () => {
    expect(markupAmount('abc', '10')).toBeNull();
    expect(markupAmount(100 as unknown as string, '10')).toBeNull();
  });
  it('WB-08 returns null for magnitude above 1e100', () => {
    expect(markupAmount('1e101', '10')).toBeNull();
    expect(markupAmount('1e100', '0')).toBe('1e+100'); // boundary still allowed
  });
  it('WB-09 returns null for non-zero magnitude below 1e-100', () => {
    expect(markupAmount('1e-101', '10')).toBeNull();
    expect(markupAmount('0', '10')).toBe('0'); // zero is allowed
  });
  it('WB-10 applies the markup once', () => {
    expect(markupAmount('100', '12.5')).toBe('112.5');
    expect(markupAmount('100', '0')).toBe('100');
    expect(markupAmount('100', '1000')).toBe('1100');
    expect(markupAmount('-100', '10')).toBe('-110'); // negative amounts pass through
  });
});

describe('convertAmount', () => {
  it('WB-11 returns null for an invalid amount', () => {
    expect(convertAmount('abc', 'USD', 'JPY', state)).toBeNull();
  });
  it('WB-12 returns null when a rate is missing', () => {
    expect(convertAmount('100', 'USD', 'XXX', state)).toBeNull(); // missing target
    expect(convertAmount('100', 'XXX', 'USD', state)).toBeNull(); // missing source
  });
  it('converts using amount x target rate / source rate', () => {
    expect(convertAmount('100', 'USD', 'JPY', state)).toBe('7500');
    expect(convertAmount('100', 'EUR', 'USD', state)).toBe('200');
    expect(convertAmount('10', 'USD', 'KWD', state)).toBe('2.5');
    expect(convertAmount('0', 'USD', 'JPY', state)).toBe('0');
  });
  it('converts negative amounts (documents the finding)', () => {
    expect(convertAmount('-50', 'USD', 'EUR', state)).toBe('-25');
  });
  it('round trip USD -> JPY -> USD returns the original amount', () => {
    const jpy = convertAmount('100', 'USD', 'JPY', state)!;
    expect(convertAmount(jpy, 'JPY', 'USD', state)).toBe('100');
  });
});

describe('formatAmount', () => {
  it('WB-13 rounds JPY to 0 decimals, half up', () => {
    expect(formatAmount('1234.5', 'JPY')).toBe('1235');
    expect(formatAmount('7500', 'JPY')).toBe('7500');
  });
  it('uses 2 decimals for USD and 3 for KWD', () => {
    expect(formatAmount('0.0133333', 'USD')).toBe('0.01');
    expect(formatAmount('0.005', 'USD')).toBe('0.01'); // half up
    expect(formatAmount('2.5', 'KWD')).toBe('2.500');
    expect(formatAmount('2.0005', 'KWD')).toBe('2.001');
  });
});
