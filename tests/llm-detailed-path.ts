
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
  setCustomRate,
  addCurrency,
  removeCurrency,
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

describe('Path / basis-path coverage', () => {
  it('WB-150: valid amount follows the acceptance path', () => {
    expect(isValidAmount('100')).toBe(true);
  });

  it('WB-151: overlong amount follows the length-rejection path', () => {
    expect(isValidAmount('1'.repeat(33))).toBe(false);
  });

  it('WB-152: non-numeric amount follows the numeric-rejection path', () => {
    expect(isValidAmount('abc')).toBe(false);
  });

  it('WB-153: amount above maximum follows the upper-bound rejection path', () => {
    expect(isValidAmount('1e31')).toBe(false);
  });

  it('WB-154: amount below minimum follows the lower-bound rejection path', () => {
    expect(isValidAmount('1e-31')).toBe(false);
  });

  it('WB-155: zero follows the zero-acceptance path', () => {
    expect(isValidAmount('0')).toBe(true);
  });

  it('WB-156: valid markup percentage follows acceptance path', () => {
    expect(isValidMarkupPercent('12.5')).toBe(true);
  });

  it('WB-157: excessive markup follows upper-bound rejection path', () => {
    expect(isValidMarkupPercent('1001')).toBe(false);
  });

  it('WB-158: negative markup follows rejection path', () => {
    expect(isValidMarkupPercent('-5')).toBe(false);
  });

  it('WB-159: valid markup inputs calculate successfully', () => {
    expect(markupAmount('100', '12.5')).toBe('112.5');
  });

  it('WB-160: invalid percentage follows early-return path', () => {
    expect(markupAmount('100', 'invalid')).toBeNull();
  });

  it('WB-161: excessive amount follows magnitude-rejection path', () => {
    expect(markupAmount('1e101', '10')).toBeNull();
  });

  it('WB-162: zero amount follows zero-handling path', () => {
    expect(markupAmount('0', '10')).toBe('0');
  });

  it('WB-163: default state initializes all currencies with available rates', () => {
    const latest = makeLatest();
    const state = createDefaultState(latest);

    expect(state.selected).toEqual(['GBP', 'EUR', 'USD']);
    expect(state.quotes).toEqual({
      GBP: latest.rates.GBP,
      EUR: latest.rates.EUR,
      USD: latest.rates.USD,
    });
  });

  it('WB-164: default state excludes currencies without rates', () => {
    const latest = makeLatest(
      ['GBP', 'EUR', 'USD'],
      {
        GBP: makeQuote('2'),
        USD: makeQuote('4'),
      },
    );

    expect(createDefaultState(latest).quotes).toEqual({
      GBP: latest.rates.GBP,
      USD: latest.rates.USD,
    });
  });

  it('WB-165: valid chart preferences follow retention path', () => {
    const chart = makeState().chart;

    expect(normalizeChart(chart, ['GBP', 'EUR', 'USD'])).toEqual(chart);
  });

  it('WB-166: invalid base follows fallback-base and fallback-quote path', () => {
    const chart = {
      ...makeState().chart,
      base: 'CAD',
      quotes: ['GBP'],
    };

    const result = normalizeChart(chart, ['GBP', 'USD']);

    expect(result.base).toBe('GBP');
    expect(result.quotes).toEqual(['USD']);
  });

  it('WB-167: duplicate and base quotes follow filtering path', () => {
    const chart = {
      ...makeState().chart,
      quotes: ['USD', 'USD', 'GBP'],
    };

    expect(normalizeChart(chart, ['GBP', 'EUR', 'USD']).quotes).toEqual(['USD']);
  });

  it('WB-168: unchanged base follows no-op path', () => {
    const chart = makeState().chart;

    expect(changeChartBase(chart, 'GBP', ['GBP', 'EUR', 'USD'])).toBe(chart);
  });

  it('WB-169: unselected base follows invalid-base path', () => {
    const chart = makeState().chart;

    expect(changeChartBase(chart, 'CAD', ['GBP', 'EUR', 'USD'])).toBe(chart);
  });

  it('WB-170: selected new base follows chart-update path', () => {
    const result = changeChartBase(
      makeState().chart,
      'USD',
      ['GBP', 'EUR', 'USD'],
    );

    expect(result.base).toBe('USD');
    expect(result.quotes).toEqual(['GBP', 'EUR']);
  });

  it('WB-171: newer incoming quote follows replacement path', () => {
    const incoming = {
      USD: makeQuote('5', '2026-12-02'),
    };

    expect(mergeQuotes(makeState(), incoming).state.quotes.USD).toEqual(incoming.USD);
  });

  it('WB-172: older incoming quote follows retention path', () => {
    const state = makeState();
    const oldQuote = state.quotes.USD;

    expect(
      mergeQuotes(state, {
        USD: makeQuote('5', '2026-11-30'),
      }).state.quotes.USD,
    ).toEqual(oldQuote);
  });

  it('WB-173: newer provider quote removes custom rate', () => {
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

  it('WB-174: equal provider date retains custom rate', () => {
    const custom = {
      rate: '3',
      editedAt: '2026-12-01T10:00:00Z',
    };

    const result = mergeQuotes(
      makeState({ custom: { USD: custom } }),
      {
        USD: makeQuote('5', '2026-12-01', '2026-12-01T14:00:00Z'),
      },
    );

    expect(result.state.custom.USD).toEqual(custom);
    expect(result.replacedCustom).not.toContain('USD');
  });

  it('WB-175: insufficient currencies follow default-state fallback path', () => {
    const latest = makeLatest(['GBP']);

    expect(reconcileState(makeState(), latest).state).toEqual(createDefaultState(latest));
  });

  it('WB-176: available saved source follows saved-state retention path', () => {
    const result = reconcileState(makeState(), makeLatest());

    expect(result.state.source).toBe('GBP');
    expect(result.state.amount).toBe('100');
  });

  it('WB-177: unavailable saved source follows replacement and recalculation path', () => {
    const result = reconcileState(
      makeState(),
      makeLatest(['EUR', 'USD']),
    );

    expect(result.state.source).toBe('EUR');
    expect(result.state.amount).toBe('50');
  });

  it('WB-178: EUR follows special-case rate path', () => {
    expect(effectiveRate(makeState(), 'EUR')).toBe('1');
  });

  it('WB-179: newer custom rate follows custom-rate selection path', () => {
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

  it('WB-180: newer provider rate or missing rate follows corresponding path', () => {
    const newerProvider = makeState({
      custom: {
        USD: {
          rate: '3',
          editedAt: '2026-11-30T10:00:00Z',
        },
      },
    });

    expect(effectiveRate(newerProvider, 'USD')).toBe('4');
    expect(effectiveRate(makeState({ quotes: {}, custom: {} }), 'CAD')).toBeNull();
  });

  it('WB-181: valid amount and rates follow successful conversion path', () => {
    expect(convertAmount('100', 'GBP', 'USD', makeState())).toBe('200');
  });

  it('WB-182: invalid amount or missing rate follows failure path', () => {
    expect(convertAmount('abc', 'GBP', 'USD', makeState())).toBeNull();

    expect(
      convertAmount('100', 'GBP', 'USD', makeState({ quotes: {} })),
    ).toBeNull();
  });

  it('WB-183: valid selected non-EUR currency follows custom-rate update path', () => {
    const result = setCustomRate(makeState(), 'USD', '1.25');

    expect(result.custom.USD.rate).toBe('1.25');
  });

  it('WB-184: invalid currency selection follows error path', () => {
    expect(() => setCustomRate(makeState(), 'EUR', '1.25')).toThrow();
    expect(() => setCustomRate(makeState(), 'CAD', '1.25')).toThrow();
  });

  it('WB-185: addable currency with quote follows successful-addition path', () => {
    const latest = makeLatest();
    const result = addCurrency(makeState(), 'CAD', latest);

    expect(result.selected).toContain('CAD');
    expect(result.quotes.CAD).toEqual(latest.rates.CAD);
  });

  it('WB-186: selected or unavailable currency follows rejection path', () => {
    const state = makeState();

    expect(addCurrency(state, 'GBP', makeLatest())).toBe(state);
    expect(addCurrency(state, 'CAD', makeLatest(['GBP', 'EUR', 'USD']))).toBe(state);
  });

  it('WB-187: addable currency without quote follows no-quote addition path', () => {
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

  it('WB-188: minimum selection limit follows removal-guard path', () => {
    const state = makeState({
      selected: ['GBP', 'EUR'],
    });

    expect(removeCurrency(state, 'EUR')).toBe(state);
  });

  it('WB-189: non-source currency follows ordinary-removal path', () => {
    const result = removeCurrency(makeState(), 'EUR');

    expect(result.selected).toEqual(['GBP', 'USD']);
    expect(result.quotes.EUR).toBeUndefined();
  });

  it('WB-190: source currency follows source-replacement path', () => {
    const result = removeCurrency(makeState(), 'GBP');

    expect(result.source).toBe('EUR');
    expect(result.amount).toBe('50');
  });

  it('WB-191: unselected currency follows no-op path', () => {
    const state = makeState();

    expect(removeCurrency(state, 'CAD')).toBe(state);
  });

  it('WB-192: removing chart base follows chart-normalization path', () => {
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
