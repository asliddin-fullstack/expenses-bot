import type { Currency } from '../shared/types';

const THOUSAND = ['k', 'ming', 'минг', 'тыс', 'тысяч', 'тысячи', 'тысяча'];
const MILLION = ['mln', 'million', 'млн', 'миллион', 'миллиона', 'миллионов'];
const USD = ['usd', 'dollar', 'dollars', 'доллар', 'долларов', 'доллара'];

/** Reads a message that is exactly one amount ("45 ming", "1,5 mln", "$20"); otherwise null. */
export function parseAmount(input: string): { amount: number; currency: Currency } | null {
  let s = input.trim().toLowerCase();
  if (!s) return null;
  let currency: Currency = 'UZS';
  if (s.startsWith('$')) {
    currency = 'USD';
    s = s.slice(1).trim();
  } else if (s.endsWith('$')) {
    currency = 'USD';
    s = s.slice(0, -1).trim();
  }
  const m = s.match(/^(\d{1,3}(?: \d{3})+|\d+)(?:[.,](\d{1,2}))?\s*([\p{L}]+)?(?:\s+([\p{L}]+))?$/u);
  if (!m) return null;
  let amount = Number(m[1].replace(/ /g, '') + (m[2] ? '.' + m[2] : ''));
  for (const word of [m[3], m[4]]) {
    if (!word) continue;
    if (THOUSAND.includes(word)) amount *= 1000;
    else if (MILLION.includes(word)) amount *= 1_000_000;
    else if (USD.includes(word)) currency = 'USD';
    else return null;
  }
  return { amount: Math.round(amount * 100) / 100, currency };
}

export function formatMoney(amount: number, currency: Currency): string {
  const digits = currency === 'USD' ? 2 : 0;
  const n = amount.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${n} ${currency}`;
}
