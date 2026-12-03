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

// Test fixtures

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

// WB-25 to WB-32

describe('isValidAmount', () => {
  it('WB-25: accepts a valid amount', () => {
    expect(isValidAmount('100')).toBe(true);
  });

  it('WB-26: rejects amounts longer than 32 characters', () => {
    expect(isValidAmount('1'.repeat(33))).toBe(false);
  });

  it('WB-27: rejects non-numeric input', () => {
    expect(isValidAmount('abc')).toBe(false);
  });

  it('WB-28: accepts the maximum magnitude', () => {
    expect(isValidAmount('1e30')).toBe(true);
  });

  it('WB-29: rejects amounts exceeding the maximum magnitude', () => {
    expect(isValidAmount('1e31')).toBe(false);
  });

  it('WB-30: accepts the minimum nonzero magnitude', () => {
    expect(isValidAmount('1e-30')).toBe(true);
  });

  it('WB-31: rejects amounts below the minimum magnitude', () => {
    expect(isValidAmount('1e-31')).toBe(false);
  });

  it('WB-32: accepts zero', () => {
    expect(isValidAmount('0')).toBe(true);
  });
});

// WB-33 to WB-37

describe('isValidMarkupPercent', () => {
  it('WB-33: accepts the maximum markup percentage', () => {
    expect(isValidMarkupPercent('1000')).toBe(true);
  });

  it('WB-34: rejects percentages exceeding 1000', () => {
    expect(isValidMarkupPercent('1001')).toBe(false);
  });

  it('WB-35: rejects input longer than 10 characters', () => {
    expect(isValidMarkupPercent('1'.repeat(11))).toBe(false);
  });

  it('WB-36: accepts a decimal percentage', () => {
    expect(isValidMarkupPercent('12.5')).toBe(true);
  });

  it('WB-37: rejects negative percentages', () => {
    expect(isValidMarkupPercent('-5')).toBe(false);
  });
});

// WB-38 to WB-42

describe('markupAmount', () => {
  it('WB-38: calculates the marked-up amount', () => {
    expect(markupAmount('100', '12.5')).toBe('112.5');
  });

  it('WB-39: rejects an invalid percentage', () => {
    expect(markupAmount('100', 'invalid')).toBeNull();
  });

  it('WB-40: rejects amounts exceeding the maximum magnitude', () => {
    expect(markupAmount('1e101', '10')).toBeNull();
  });

  it('WB-41: rejects amounts below the minimum magnitude', () => {
    expect(markupAmount('1e-101', '10')).toBeNull();
  });

  it('WB-42: handles zero correctly', () => {
    expect(markupAmount('0', '10')).toBe('0');
  });
});

// WB-43 to WB-44

describe('createDefaultState', () => {
  it('WB-43: creates the default state with available rates', () => {
    const state = createDefaultState(makeLatest());

    expect(state.selected).toEqual(['GBP', 'EUR', 'USD']);
    expect(state.source).toBe('GBP');
    expect(state.amount).toBe('100');
    expect(Object.keys(state.quotes)).toEqual(['GBP', 'EUR', 'USD']);
    expect(state.chart.base).toBe('GBP');
    expect(state.markup.enabled).toBe(false);
  });

  it('WB-44: excludes currencies without available quotes', () => {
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
});

// WB-45 to WB-47

describe('normalizeChart', () => {
  it('WB-45: retains valid chart preferences', () => {
    const chart = makeState().chart;

    expect(normalizeChart(chart, ['GBP', 'EUR', 'USD'])).toEqual(chart);
  });

  it('WB-46: replaces an invalid base and selects a fallback quote', () => {
    const chart = {
      ...makeState().chart,
      base: 'CAD',
      quotes: ['GBP'],
    };

    const result = normalizeChart(chart, ['GBP', 'USD']);

    expect(result.base).toBe('GBP');
    expect(result.quotes).toEqual(['USD']);
  });

  it('WB-47: removes duplicate quotes and the base currency', () => {
    const chart = {
      ...makeState().chart,
      quotes: ['USD', 'USD', 'GBP'],
    };

    const result = normalizeChart(chart, ['GBP', 'EUR', 'USD']);

    expect(result.quotes).toEqual(['USD']);
  });
});

// WB-48 to WB-50

describe('changeChartBase', () => {
  it('WB-48: returns the original chart when the base is unchanged', () => {
    const chart = makeState().chart;

    expect(changeChartBase(chart, 'GBP', ['GBP', 'EUR', 'USD'])).toBe(chart);
  });

  it('WB-49: rejects an unselected base currency', () => {
    const chart = makeState().chart;

    expect(changeChartBase(chart, 'CAD', ['GBP', 'EUR', 'USD'])).toBe(chart);
  });

  it('WB-50: changes the base and replaces it in the quotes', () => {
    const chart = makeState().chart;

    const result = changeChartBase(chart, 'USD', ['GBP', 'EUR', 'USD']);

    expect(result.base).toBe('USD');
    expect(result.quotes).toEqual(['GBP', 'EUR']);
  });
});

// WB-51 to WB-55

describe('mergeQuotes', () => {
  it('WB-51: replaces a quote with a later date', () => {
    const state = makeState();
    const incoming = {
      USD: makeQuote('5', '2026-12-02'),
    };

    const result = mergeQuotes(state, incoming);

    expect(result.state.quotes.USD).toEqual(incoming.USD);
  });

  it('WB-52: replaces a quote with a later fetchedAt on the same date', () => {
    const state = makeState();
    const incoming = {
      USD: makeQuote('5', '2026-12-01', '2026-12-01T14:00:00Z'),
    };

    const result = mergeQuotes(state, incoming);

    expect(result.state.quotes.USD).toEqual(incoming.USD);
  });

  it('WB-53: keeps an existing quote when the incoming date is earlier', () => {
    const state = makeState();
    const previous = state.quotes.USD;

    const result = mergeQuotes(state, {
      USD: makeQuote('5', '2026-11-30'),
    });

    expect(result.state.quotes.USD).toEqual(previous);
  });

  it('WB-54: removes an outdated custom rate', () => {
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

  it('WB-55: retains a custom rate when the provider date is equal', () => {
    const state = makeState({
      custom: {
        USD: {
          rate: '3',
          editedAt: '2026-12-01T10:00:00Z',
        },
      },
    });

    const result = mergeQuotes(state, {
      USD: makeQuote('5', '2026-12-01', '2026-12-01T14:00:00Z'),
    });

    expect(result.state.custom.USD).toEqual({
      rate: '3',
      editedAt: '2026-12-01T10:00:00Z',
    });
    expect(result.replacedCustom).not.toContain('USD');
  });
});

// WB-56 to WB-58

describe('reconcileState', () => {
  it('WB-56: returns default state when fewer than two currencies remain', () => {
    const latest = makeLatest(['GBP']);
    const saved = makeState();

    const result = reconcileState(saved, latest);

    expect(result.state).toEqual(createDefaultState(latest));
  });

  it('WB-57: retains the saved source and amount', () => {
    const saved = makeState();

    const result = reconcileState(saved, makeLatest());

    expect(result.state.source).toBe('GBP');
    expect(result.state.amount).toBe('100');
  });

  it('WB-58: replaces an unavailable source and recalculates amount', () => {
    const saved = makeState();
    const latest = makeLatest(['EUR', 'USD']);

    const result = reconcileState(saved, latest);

    expect(result.state.source).toBe('EUR');
    expect(result.state.amount).toBe('50');
  });
});

// WB-59 to WB-62

describe('effectiveRate', () => {
  it('WB-59: always returns 1 for EUR', () => {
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

  it('WB-60: returns the custom rate when the provider date is older or equal', () => {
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

  it('WB-61: returns the provider rate when its date is newer', () => {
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

  it('WB-62: returns null when no rate exists', () => {
    const state = makeState({
      quotes: {},
      custom: {},
    });

    expect(effectiveRate(state, 'CAD')).toBeNull();
  });
});

// WB-63 to WB-64

describe('convertAmount', () => {
  it('WB-63: converts an amount using the available rates', () => {
    const state = makeState();

    expect(convertAmount('100', 'GBP', 'USD', state)).toBe('200');
  });

  it('WB-64: returns null for invalid amounts or missing rates', () => {
    const state = makeState();

    expect(convertAmount('abc', 'GBP', 'USD', state)).toBeNull();

    const missingRateState = makeState({
      quotes: {},
    });

    expect(convertAmount('100', 'GBP', 'USD', missingRateState)).toBeNull();
  });
});

// WB-65 to WB-66

describe('formatAmount', () => {
  it('WB-65: formats USD to two decimal places', () => {
    expect(formatAmount('1234.567', 'USD')).toBe('1234.57');
  });

  it('WB-66: formats JPY without decimal places', () => {
    expect(formatAmount('1234.567', 'JPY')).toBe('1235');
  });
});

// WB-67 to WB-69

describe('setCustomRate', () => {
  it('WB-67: saves a custom rate', () => {
    const state = makeState();

    const result = setCustomRate(state, 'USD', '1.25');

    expect(result.custom.USD.rate).toBe('1.25');
    expect(result.custom.USD.editedAt).toBeTruthy();
  });

  it('WB-68: rejects EUR as a custom-rate currency', () => {
    const state = makeState();

    expect(() => setCustomRate(state, 'EUR', '1.25')).toThrow(
      'Choose a selected currency other than EUR.',
    );
  });

  it('WB-69: rejects an unselected currency', () => {
    const state = makeState();

    expect(() => setCustomRate(state, 'CAD', '1.25')).toThrow(
      'Choose a selected currency other than EUR.',
    );
  });
});

// WB-70 to WB-74

describe('addCurrency', () => {
  it('WB-70: adds an available currency and its quote', () => {
    const state = makeState();
    const latest = makeLatest();

    const result = addCurrency(state, 'CAD', latest);

    expect(result.selected).toContain('CAD');
    expect(result.quotes.CAD).toEqual(latest.rates.CAD);
  });

  it('WB-71: rejects an already selected currency', () => {
    const state = makeState();

    expect(addCurrency(state, 'GBP', makeLatest())).toBe(state);
  });

  it('WB-72: rejects additions when the maximum is reached', () => {
    const selected = Array.from(
      { length: MAX_CURRENCIES },
      (_, i) => `C${i}`,
    );

    const state = makeState({ selected });

    expect(addCurrency(state, 'CAD', makeLatest())).toBe(state);
  });

  it('WB-73: rejects an unavailable currency', () => {
    const state = makeState();
    const latest = makeLatest(['GBP', 'EUR', 'USD']);

    expect(addCurrency(state, 'CAD', latest)).toBe(state);
  });

  it('WB-74: adds a currency without an available quote', () => {
    const state = makeState();

    const latest = makeLatest(
      ['GBP', 'EUR', 'USD', 'CAD'],
      {
        GBP: makeQuote('2'),
        EUR: makeQuote('1'),
        USD: makeQuote('4'),
      },
    );

    const result = addCurrency(state, 'CAD', latest);

    expect(result.selected).toContain('CAD');
    expect(result.quotes.CAD).toBeUndefined();
  });
});

// WB-75 to WB-79

describe('removeCurrency', () => {
  it('WB-75: prevents removal when only two currencies remain', () => {
    const state = makeState({
      selected: ['GBP', 'EUR'],
    });

    expect(removeCurrency(state, 'EUR')).toBe(state);
  });

  it('WB-76: removes a non-source currency', () => {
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

  it('WB-77: removes the source currency and recalculates the amount', () => {
    const state = makeState();

    const result = removeCurrency(state, 'GBP');

    expect(result.selected).toEqual(['EUR', 'USD']);
    expect(result.source).toBe('EUR');
    expect(result.amount).toBe('50');
  });

  it('WB-78: does nothing when the currency is not selected', () => {
    const state = makeState();

    expect(removeCurrency(state, 'CAD')).toBe(state);
  });

  it('WB-79: normalizes chart preferences when removing the chart base', () => {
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
