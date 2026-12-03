
import { describe, it, expect } from 'vitest';
import {
  isValidAmount,
  isValidMarkupPercent,
  markupAmount,
  createDefaultState,
  normalizeChart,
  mergeQuotes,
} from '../src/currency';
import type { SavedState, LatestData, Quote } from '../src/types';

function makeQuote(
  rate: string,
  date = '2026-12-01',
  fetchedAt = '2026-12-01T12:00:00Z',
): Quote {
  return { rate, date, fetchedAt };
}

function makeLatest(
  codes = ['GBP', 'EUR', 'USD', 'CAD'],
  rates: Record<string, Quote> = {
    GBP: makeQuote('2'),
    EUR: makeQuote('1'),
    USD: makeQuote('4'),
    CAD: makeQuote('3'),
  },
): LatestData {
  return {
    schemaVersion: 1,
    base: 'EUR',
    generatedAt: '2026-12-03T12:00:00Z',
    currencies: codes.map((code) => ({
      code,
      name: code,
      symbol: code,
    })),
    rates,
  };
}

function makeState(overrides: Partial<SavedState> = {}): SavedState {
  return {
    version: 3,
    selected: ['GBP', 'EUR', 'USD'],
    source: 'GBP',
    amount: '100',
    quotes: {
      GBP: makeQuote('2'),
      EUR: makeQuote('1'),
      USD: makeQuote('4'),
    },
    custom: {},
    lastChecked: null,
    chart: {
      base: 'GBP',
      quotes: ['USD', 'EUR'],
      range: '3M',
      mode: 'change',
    },
    markup: {
      enabled: false,
      percent: '12.5',
    },
    ...overrides,
  };
}

describe('Statement coverage', () => {
  it('WB-80: accepts a valid amount', () => {
    expect(isValidAmount('100')).toBe(true);
  });

  it('WB-81: rejects an empty amount', () => {
    expect(isValidAmount('')).toBe(false);
  });

  it('WB-82: rejects non-numeric input', () => {
    expect(isValidAmount('abc')).toBe(false);
  });

  it('WB-83: rejects an amount longer than 32 characters', () => {
    expect(isValidAmount('1'.repeat(33))).toBe(false);
  });

  it('WB-84: rejects an amount above the maximum magnitude', () => {
    expect(isValidAmount('1e31')).toBe(false);
  });

  it('WB-85: rejects an amount below the minimum nonzero magnitude', () => {
    expect(isValidAmount('1e-31')).toBe(false);
  });

  it('WB-86: accepts zero', () => {
    expect(isValidAmount('0')).toBe(true);
  });

  it('WB-87: accepts a valid markup percentage', () => {
    expect(isValidMarkupPercent('12.5')).toBe(true);
  });

  it('WB-88: rejects a negative markup percentage', () => {
    expect(isValidMarkupPercent('-5')).toBe(false);
  });

  it('WB-89: calculates a marked-up amount', () => {
    expect(markupAmount('100', '12.5')).toBe('112.5');
  });

  it('WB-90: rejects an invalid markup percentage', () => {
    expect(markupAmount('100', 'invalid')).toBeNull();
  });

  it('WB-91: creates the default state using available currencies', () => {
    const state = createDefaultState(makeLatest());

    expect(state.selected).toEqual(['GBP', 'EUR', 'USD']);
    expect(state.source).toBe('GBP');
    expect(state.quotes).toEqual({
      GBP: makeQuote('2'),
      EUR: makeQuote('1'),
      USD: makeQuote('4'),
    });
  });

  it('WB-92: normalizes valid chart preferences', () => {
    const chart = makeState().chart;

    expect(normalizeChart(chart, ['GBP', 'EUR', 'USD'])).toEqual(chart);
  });

  it('WB-93: merges an incoming quote with a newer date', () => {
    const state = makeState();
    const incoming = {
      USD: makeQuote('5', '2026-12-02'),
    };

    const result = mergeQuotes(state, incoming);

    expect(result.state.quotes.USD).toEqual(incoming.USD);
  });
});
