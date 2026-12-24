import type { Currency } from '../shared/types';

const THOUSAND = ['k', 'к', 'ming', 'минг', 'тыс', 'тысяч', 'тысячи', 'тысяча'];
const MILLION = ['mln', 'million', 'млн', 'миллион', 'миллиона', 'миллионов'];
const USD = ['usd', 'dollar', 'dollars', 'доллар', 'долларов', 'доллара'];
const UZS = ['uzs', "so'm", 'som', 'sum', 'сум', 'сўм', 'сом'];

/**
 * Reads a message that is exactly one amount ("45 ming", "1,5 mln", "$20", "45.000 so'm"); otherwise null.
 * currencyStated is false when the message names no currency (the caller decides which one it means).
 */
export function parseAmount(input: string): { amount: number; currency: Currency; currencyStated: boolean } | null {
  let s = input.trim().toLowerCase().replace(/[\u00a0\u202f]/g, ' ').replace(/[\u2018\u2019\u02bb\u02bc`]/g, "'");
  if (!s) return null;
  let currency: Currency = 'UZS';
  let stated = false;
  if (s.startsWith('$')) {
    [currency, stated, s] = ['USD', true, s.slice(1).trim()];
  } else if (s.endsWith('$')) {
    [currency, stated, s] = ['USD', true, s.slice(0, -1).trim()];
  }
  const m = s.match(/^(\d{1,3}(?:[ .,]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*([\p{L}']+)?(?:\s+([\p{L}']+))?(?:\s+([\p{L}']+))?$/u);
  if (!m) return null;
  let amount = Number(m[1].replace(/[ .,]/g, '') + (m[2] ? '.' + m[2] : ''));
  let multiplied = false;
  for (const word of [m[3], m[4], m[5]]) {
    if (!word) continue;
    if (THOUSAND.includes(word) || MILLION.includes(word)) {
      if (multiplied) return null;
      multiplied = true;
      amount *= THOUSAND.includes(word) ? 1000 : 1_000_000;
    } else if (USD.includes(word)) [currency, stated] = ['USD', true];
    else if (UZS.includes(word)) [currency, stated] = ['UZS', true];
    else return null;
  }
  if (!(amount > 0)) return null;
  return { amount: Math.round(amount * 100) / 100, currency, currencyStated: stated };
}

export function formatMoney(amount: number, currency: Currency): string {
  const digits = currency === 'USD' ? 2 : 0;
  const n = amount.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${n} ${currency}`;
}

/** Converts between UZS and USD with a USD→UZS rate; null when a rate is needed but missing. */
export function convert(value: number, from: Currency, to: Currency, rate: number | null): number | null {
  if (from === to) return value;
  if (!rate) return null;
  return from === 'USD' ? value * rate : value / rate;
}
