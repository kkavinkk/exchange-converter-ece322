import { describe, expect, it } from 'vitest';
import { addCurrency, createDefaultState, effectiveRate, removeCurrency } from '../../src/core';
import { fixture } from '../fixtures';

describe('effectiveRate', () => {
  it('WB-14 returns the fixed EUR rate', () => {
    expect(effectiveRate(createDefaultState(fixture), 'EUR')).toBe('1');
  });

  it('WB-15 uses the custom rate when the provider quote is missing', () => {
    const state = createDefaultState(fixture);
    delete state.quotes.GBP;
    state.custom.GBP = { rate: '0.75', editedAt: '2026-09-30T12:00:00Z' };

    expect(effectiveRate(state, 'GBP')).toBe('0.75');
  });

  it('WB-16 uses the custom rate when the provider quote has the same date', () => {
    const state = createDefaultState(fixture);
    state.custom.GBP = { rate: '0.75', editedAt: '2026-09-30T12:00:00Z' };

    expect(effectiveRate(state, 'GBP')).toBe('0.75');
  });

  it('WB-17 uses the provider rate when its date is newer than the custom edit', () => {
    const state = createDefaultState(fixture);
    state.custom.GBP = { rate: '0.75', editedAt: '2026-09-29T12:00:00Z' };

    expect(effectiveRate(state, 'GBP')).toBe('0.8');
  });

  it('WB-18 returns null when both rates are missing', () => {
    expect(effectiveRate(createDefaultState(fixture), 'JPY')).toBeNull();
  });
});

describe('addCurrency', () => {
  it('WB-19 leaves the state unchanged when the currency is already selected', () => {
    const state = createDefaultState(fixture);
    const original = structuredClone(state);

    expect(addCurrency(state, 'GBP', fixture)).toBe(state);
    expect(state).toEqual(original);
  });

  it('WB-20 leaves the state unchanged when adding a known thirteenth currency', () => {
    const selected = [
      'GBP',
      'EUR',
      'USD',
      'JPY',
      'CHF',
      'AUD',
      'CAD',
      'INR',
      'NOK',
      'SEK',
      'DKK',
      'NZD',
    ];
    const latest = {
      ...fixture,
      currencies: [...selected, 'CNY'].map((code) => ({ code, name: code, symbol: code })),
    };
    const state = { ...createDefaultState(latest), selected };
    const original = structuredClone(state);

    expect(addCurrency(state, 'CNY', latest)).toBe(state);
    expect(state).toEqual(original);
  });

  it('WB-21 leaves the state unchanged when the currency is unknown', () => {
    const state = createDefaultState(fixture);
    const original = structuredClone(state);

    expect(addCurrency(state, 'XXX', fixture)).toBe(state);
    expect(state).toEqual(original);
  });
});

describe('removeCurrency', () => {
  it('WB-22 leaves the state unchanged when only two currencies are selected', () => {
    const state = { ...createDefaultState(fixture), selected: ['EUR', 'GBP'] };
    const original = structuredClone(state);

    expect(removeCurrency(state, 'GBP')).toBe(state);
    expect(state).toEqual(original);
  });

  it('WB-23 converts the amount to the first remaining currency when removing the source', () => {
    const state = createDefaultState(fixture);

    const result = removeCurrency(state, 'GBP');

    expect(result.selected).toEqual(['EUR', 'USD']);
    expect(result.source).toBe(result.selected[0]);
    expect(result.amount).toBe('125');
  });

  it('WB-24 keeps the amount and clears both rates when removing a non-source currency', () => {
    const state = createDefaultState(fixture);
    state.custom.USD = { rate: '1.25', editedAt: '2026-10-01T12:00:00Z' };

    const result = removeCurrency(state, 'USD');

    expect(result.selected).toEqual(['GBP', 'EUR']);
    expect(result.source).toBe('GBP');
    expect(result.amount).toBe('100');
    expect(result.quotes).not.toHaveProperty('USD');
    expect(result.custom).not.toHaveProperty('USD');
  });
});
