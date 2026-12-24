import { describe, expect, it } from 'vitest';
import { formatMoney, parseAmount } from '../src/worker/money';

describe('parseAmount', () => {
  it('reads Uzbek, Russian and English thousands', () => {
    expect(parseAmount('45 ming')).toMatchObject({ amount: 45000, currency: 'UZS' });
    expect(parseAmount('45k')).toMatchObject({ amount: 45000, currency: 'UZS' });
    expect(parseAmount('45 тысяч')).toMatchObject({ amount: 45000, currency: 'UZS' });
  });
  it('reads millions with comma or dot decimals', () => {
    expect(parseAmount('1,5 mln')).toMatchObject({ amount: 1500000, currency: 'UZS' });
    expect(parseAmount('1.5 млн')).toMatchObject({ amount: 1500000, currency: 'UZS' });
  });
  it('reads plain numbers and space thousands separators', () => {
    expect(parseAmount('12 500')).toMatchObject({ amount: 12500, currency: 'UZS' });
    expect(parseAmount('45000')).toMatchObject({ amount: 45000, currency: 'UZS' });
  });
  it('reads dollars', () => {
    expect(parseAmount('$20')).toMatchObject({ amount: 20, currency: 'USD' });
    expect(parseAmount('20.5 dollar')).toMatchObject({ amount: 20.5, currency: 'USD' });
    expect(parseAmount('20 доллар')).toMatchObject({ amount: 20, currency: 'USD' });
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
