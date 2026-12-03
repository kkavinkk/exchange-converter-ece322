
import { describe, it, expect } from 'vitest';
import {
  isValidAmount,
  isValidMarkupPercent,
  markupAmount,
  createDefaultState,
  normalizeChart,
  changeChartBase,
  mergeQuotes,
  reconcileState,
  effectiveRate,
  convertAmount,
  formatAmount,
  setCustomRate,
  addCurrency,
  removeCurrency,
  MAX_CURRENCIES,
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

describe('Branch coverage', () => {
  it('WB-94: accepts a valid amount', () => {
    expect(isValidAmount('100')).toBe(true);
  });

  it('WB-95: rejects an overlong amount', () => {
    expect(isValidAmount('1'.repeat(33))).toBe(false);
  });

  it('WB-96: rejects non-numeric input', () => {
    expect(isValidAmount('12x')).toBe(false);
  });

  it('WB-97: accepts the maximum magnitude', () => {
    expect(isValidAmount('1e30')).toBe(true);
  });

  it('WB-98: rejects a value above the maximum magnitude', () => {
    expect(isValidAmount('1e31')).toBe(false);
  });

  it('WB-99: accepts the minimum nonzero magnitude', () => {
    expect(isValidAmount('1e-30')).toBe(true);
  });

  it('WB-100: rejects a value below the minimum magnitude', () => {
    expect(isValidAmount('1e-31')).toBe(false);
  });

  it('WB-101: accepts zero', () => {
    expect(isValidAmount('0')).toBe(true);
  });

  it('WB-102: accepts a markup percentage within range', () => {
    expect(isValidMarkupPercent('12.5')).toBe(true);
  });

  it('WB-103: rejects a markup percentage above 1000', () => {
    expect(isValidMarkupPercent('1001')).toBe(false);
  });

  it('WB-104: rejects markup input longer than 10 characters', () => {
    expect(isValidMarkupPercent('1'.repeat(11))).toBe(false);
  });

  it('WB-105: accepts a decimal markup percentage', () => {
    expect(isValidMarkupPercent('12.5')).toBe(true);
  });

  it('WB-106: rejects a negative markup percentage', () => {
    expect(isValidMarkupPercent('-5')).toBe(false);
  });

  it('WB-107: calculates a valid marked-up amount', () => {
    expect(markupAmount('100', '12.5')).toBe('112.5');
  });

  it('WB-108: returns null for an invalid percentage', () => {
    expect(markupAmount('100', 'invalid')).toBeNull();
  });

  it('WB-109: returns null when the amount exceeds the maximum magnitude', () => {
    expect(markupAmount('1e101', '10')).toBeNull();
  });

  it('WB-110: returns null when the amount is below the minimum magnitude', () => {
    expect(markupAmount('1e-101', '10')).toBeNull();
  });

  it('WB-111: handles zero amount', () => {
    expect(markupAmount('0', '10')).toBe('0');
  });

  it('WB-112: initializes currencies with available rates', () => {
    const latest = makeLatest();
    const state = createDefaultState(latest);

    expect(state.quotes).toEqual({
      GBP: latest.rates.GBP,
      EUR: latest.rates.EUR,
      USD: latest.rates.USD,
    });
  });

  it('WB-113: excludes currencies without rates', () => {
    const latest = makeLatest(
      ['GBP', 'EUR', 'USD'],
      {
        GBP: makeQuote('2'),
        USD: makeQuote('4'),
      },
    );

    const state = createDefaultState(latest);

    expect(state.quotes).toEqual({
      GBP: latest.rates.GBP,
      USD: latest.rates.USD,
    });
  });

  it('WB-114: retains valid chart preferences', () => {
    const chart = makeState().chart;

    expect(normalizeChart(chart, ['GBP', 'EUR', 'USD'])).toEqual(chart);
  });

  it('WB-115: replaces an invalid chart base', () => {
    const chart = {
      ...makeState().chart,
      base: 'CAD',
      quotes: ['GBP'],
    };

    const result = normalizeChart(chart, ['GBP', 'USD']);

    expect(result.base).toBe('GBP');
    expect(result.quotes).toEqual(['USD']);
  });

  it('WB-116: removes duplicate quotes and the base currency', () => {
    const chart = {
      ...makeState().chart,
      quotes: ['USD', 'USD', 'GBP'],
    };

    expect(normalizeChart(chart, ['GBP', 'EUR', 'USD']).quotes).toEqual(['USD']);
  });

  it('WB-117: returns the original chart when the base is unchanged', () => {
    const chart = makeState().chart;

    expect(changeChartBase(chart, 'GBP', ['GBP', 'EUR', 'USD'])).toBe(chart);
  });

  it('WB-118: returns the original chart for an unselected base', () => {
    const chart = makeState().chart;

    expect(changeChartBase(chart, 'CAD', ['GBP', 'EUR', 'USD'])).toBe(chart);
  });

  it('WB-119: changes the base and replaces it in the quotes', () => {
    const result = changeChartBase(
      makeState().chart,
      'USD',
      ['GBP', 'EUR', 'USD'],
    );

    expect(result.base).toBe('USD');
    expect(result.quotes).toEqual(['GBP', 'EUR']);
  });

  it('WB-120: replaces a quote with a later date', () => {
    const incoming = {
      USD: makeQuote('5', '2026-12-02'),
    };

    expect(mergeQuotes(makeState(), incoming).state.quotes.USD).toEqual(incoming.USD);
  });

  it('WB-121: replaces a quote with a later fetchedAt on the same date', () => {
    const incoming = {
      USD: makeQuote('5', '2026-12-01', '2026-12-01T14:00:00Z'),
    };

    expect(mergeQuotes(makeState(), incoming).state.quotes.USD).toEqual(incoming.USD);
  });

  it('WB-122: keeps an existing quote when incoming date is earlier', () => {
    const state = makeState();
    const previous = state.quotes.USD;

    expect(
      mergeQuotes(state, {
        USD: makeQuote('5', '2026-11-30'),
      }).state.quotes.USD,
    ).toEqual(previous);
  });

  it('WB-123: removes a custom rate invalidated by a newer provider quote', () => {
    const state = makeState({
      custom: {
        USD: {
          rate: '3',
          editedAt: '2026-12-01T10:00:00Z',
        },
      },
    });

    const result = mergeQuotes(state, {
      USD: makeQuote('5', '2026-12-02'),
    });

    expect(result.state.custom.USD).toBeUndefined();
    expect(result.replacedCustom).toContain('USD');
  });

  it('WB-124: retains a custom rate when provider date is equal', () => {
    const custom = {
      rate: '3',
      editedAt: '2026-12-01T10:00:00Z',
    };

    const state = makeState({
      custom: { USD: custom },
    });

    const result = mergeQuotes(state, {
      USD: makeQuote('5', '2026-12-01', '2026-12-01T14:00:00Z'),
    });

    expect(result.state.custom.USD).toEqual(custom);
    expect(result.replacedCustom).not.toContain('USD');
  });

  it('WB-125: falls back to default state when fewer than two currencies remain', () => {
    const latest = makeLatest(['GBP']);

    expect(reconcileState(makeState(), latest).state).toEqual(createDefaultState(latest));
  });

  it('WB-126: retains saved source and amount when source is available', () => {
    const result = reconcileState(makeState(), makeLatest());

    expect(result.state.source).toBe('GBP');
    expect(result.state.amount).toBe('100');
  });

  it('WB-127: replaces unavailable source and recalculates amount', () => {
    const latest = makeLatest(['EUR', 'USD']);
    const result = reconcileState(makeState(), latest);

    expect(result.state.source).toBe('EUR');
    expect(result.state.amount).toBe('50');
  });

  it('WB-128: always returns one for EUR', () => {
    const state = makeState({
      custom: {
        EUR: {
          rate: '5',
          editedAt: '2026-12-01T10:00:00Z',
        },
      },
    });

    expect(effectiveRate(state, 'EUR')).toBe('1');
  });

  it('WB-129: returns custom rate when provider date is older', () => {
    const state = makeState({
      custom: {
        USD: {
          rate: '3',
          editedAt: '2026-12-01T10:00:00Z',
        },
      },
    });

    expect(effectiveRate(state, 'USD')).toBe('3');
  });

  it('WB-130: returns provider rate when provider date is newer', () => {
    const state = makeState({
      custom: {
        USD: {
          rate: '3',
          editedAt: '2026-11-30T10:00:00Z',
        },
      },
    });

    expect(effectiveRate(state, 'USD')).toBe('4');
  });

  it('WB-131: returns null when no rate exists', () => {
    expect(
      effectiveRate(makeState({ quotes: {}, custom: {} }), 'CAD'),
    ).toBeNull();
  });

  it('WB-132: converts with valid amount and rates', () => {
    expect(convertAmount('100', 'GBP', 'USD', makeState())).toBe('200');
  });

  it('WB-133: returns null for invalid amount', () => {
    expect(convertAmount('abc', 'GBP', 'USD', makeState())).toBeNull();
  });

  it('WB-134: returns null when a required rate is missing', () => {
    expect(
      convertAmount('100', 'GBP', 'USD', makeState({ quotes: {} })),
    ).toBeNull();
  });

  it('WB-135: formats a currency with two decimal places', () => {
    expect(formatAmount('1234.567', 'USD')).toBe('1234.57');
  });

  it('WB-136: formats a currency with no decimal places', () => {
    expect(formatAmount('1234.567', 'JPY')).toBe('1235');
  });

  it('WB-137: saves a custom rate for a selected currency', () => {
    const result = setCustomRate(makeState(), 'USD', '1.25');

    expect(result.custom.USD.rate).toBe('1.25');
    expect(result.custom.USD.editedAt).toBeTruthy();
  });

  it('WB-138: rejects EUR as a custom-rate currency', () => {
    expect(() => setCustomRate(makeState(), 'EUR', '1.25')).toThrow(
      'Choose a selected currency other than EUR.',
    );
  });

  it('WB-139: rejects an unselected currency for a custom rate', () => {
    expect(() => setCustomRate(makeState(), 'CAD', '1.25')).toThrow(
      'Choose a selected currency other than EUR.',
    );
  });

  it('WB-140: adds an available currency and its quote', () => {
    const latest = makeLatest();
    const result = addCurrency(makeState(), 'CAD', latest);

    expect(result.selected).toContain('CAD');
    expect(result.quotes.CAD).toEqual(latest.rates.CAD);
  });

  it('WB-141: does not add an already selected currency', () => {
    const state = makeState();

    expect(addCurrency(state, 'GBP', makeLatest())).toBe(state);
  });

  it('WB-142: does not add a currency when the maximum is reached', () => {
    const selected = Array.from(
      { length: MAX_CURRENCIES },
      (_, i) => `C${i}`,
    );

    const state = makeState({ selected });

    expect(addCurrency(state, 'CAD', makeLatest())).toBe(state);
  });

  it('WB-143: does not add an unavailable currency', () => {
    const latest = makeLatest(['GBP', 'EUR', 'USD']);
    const state = makeState();

    expect(addCurrency(state, 'CAD', latest)).toBe(state);
  });

  it('WB-144: adds an available currency even when it has no quote', () => {
    const latest = makeLatest(
      ['GBP', 'EUR', 'USD', 'CAD'],
      {
        GBP: makeQuote('2'),
        EUR: makeQuote('1'),
        USD: makeQuote('4'),
      },
    );

    const result = addCurrency(makeState(), 'CAD', latest);

    expect(result.selected).toContain('CAD');
    expect(result.quotes.CAD).toBeUndefined();
  });

  it('WB-145: prevents removal when only two currencies remain', () => {
    const state = makeState({
      selected: ['GBP', 'EUR'],
    });

    expect(removeCurrency(state, 'EUR')).toBe(state);
  });

  it('WB-146: removes a selected non-source currency and its associated data', () => {
    const state = makeState({
      custom: {
        EUR: {
          rate: '1.5',
          editedAt: '2026-12-01T10:00:00Z',
        },
      },
    });

    const result = removeCurrency(state, 'EUR');

    expect(result.selected).toEqual(['GBP', 'USD']);
    expect(result.quotes.EUR).toBeUndefined();
    expect(result.custom.EUR).toBeUndefined();
    expect(result.chart.quotes).toEqual(['USD']);
  });

  it('WB-147: removes the source and recalculates the amount', () => {
    const result = removeCurrency(makeState(), 'GBP');

    expect(result.selected).toEqual(['EUR', 'USD']);
    expect(result.source).toBe('EUR');
    expect(result.amount).toBe('50');
  });

  it('WB-148: does nothing when the currency is not selected', () => {
    const state = makeState();

    expect(removeCurrency(state, 'CAD')).toBe(state);
  });

  it('WB-149: normalizes chart preferences when removing the chart base', () => {
    const state = makeState({
      chart: {
        base: 'USD',
        quotes: ['GBP', 'EUR'],
        range: '3M',
        mode: 'change',
      },
    });

    const result = removeCurrency(state, 'USD');

    expect(result.chart.base).toBe('GBP');
    expect(result.chart.quotes).toEqual(['EUR']);
  });
});
