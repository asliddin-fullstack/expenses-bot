import { describe, expect, it } from 'vitest';
import { formatMoney, parseAmount } from '../src/worker/money';

describe('parseAmount', () => {
  it('reads Uzbek, Russian and English thousands', () => {
    expect(parseAmount('45 ming')).toEqual({ amount: 45000, currency: 'UZS' });
    expect(parseAmount('45k')).toEqual({ amount: 45000, currency: 'UZS' });
    expect(parseAmount('45 тысяч')).toEqual({ amount: 45000, currency: 'UZS' });
  });
  it('reads millions with comma or dot decimals', () => {
    expect(parseAmount('1,5 mln')).toEqual({ amount: 1500000, currency: 'UZS' });
    expect(parseAmount('1.5 млн')).toEqual({ amount: 1500000, currency: 'UZS' });
  });
  it('reads plain numbers and space thousands separators', () => {
    expect(parseAmount('12 500')).toEqual({ amount: 12500, currency: 'UZS' });
    expect(parseAmount('45000')).toEqual({ amount: 45000, currency: 'UZS' });
  });
  it('reads dollars', () => {
    expect(parseAmount('$20')).toEqual({ amount: 20, currency: 'USD' });
    expect(parseAmount('20.5 dollar')).toEqual({ amount: 20.5, currency: 'USD' });
    expect(parseAmount('20 доллар')).toEqual({ amount: 20, currency: 'USD' });
  });
  it('rejects text that is not a single amount', () => {
    expect(parseAmount('yesterday lunch')).toBeNull();
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('taxi 20k')).toBeNull();
  });
});

describe('formatMoney', () => {
  it('formats UZS without decimals and USD with two', () => {
    expect(formatMoney(45000, 'UZS')).toBe('45,000 UZS');
    expect(formatMoney(20.5, 'USD')).toBe('20.50 USD');
  });
});
