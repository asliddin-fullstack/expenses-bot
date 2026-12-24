import { describe, expect, it } from 'vitest';
import { accountBalances, monthStats, totals } from '../src/worker/balances';
import type { Account, Transaction } from '../src/shared/types';

const acc = (over: Partial<Account> & { id: string; name: string }): Account => ({
  currency: 'UZS', kind: 'spending', openingBalance: 0, openingDate: '2026-01-01', isDefault: false, hidden: false, currentValue: null, ...over,
});
const t = (over: Partial<Transaction> & { accountId: string }): Transaction => ({
  id: Math.random().toString(36), postId: null, type: 'expense', amount: 0, currency: 'UZS', amountUzs: 0, rate: null,
  toAccountId: null, toAmount: null, toCurrency: null, categoryId: null, description: '', occurredOn: '2026-12-10',
  status: 'saved', manuallyEdited: false, deletedAt: null, imported: false, questionMessageId: null, createdAt: '2026-12-10T00:00:00Z', ...over,
});

const cash = acc({ id: 'cash', name: 'Cash UZS', openingBalance: 100000 });
const card = acc({ id: 'card', name: 'Card UZS' });
const usd = acc({ id: 'usd', name: 'Cash USD', currency: 'USD' });
const savings = acc({ id: 'sav', name: 'Savings', kind: 'savings' });
const inv = acc({ id: 'inv', name: 'Investments', currency: 'USD', kind: 'investment', currentValue: 1200 });

describe('accountBalances', () => {
  it('adds income and subtracts expenses from the opening balance', () => {
    const [b] = accountBalances([cash], [
      t({ accountId: 'cash', type: 'income', amount: 50000, amountUzs: 50000 }),
      t({ accountId: 'cash', type: 'expense', amount: 30000, amountUzs: 30000 }),
    ]);
    expect(b.balance).toBe(120000);
  });

  it('moves both sides of a currency exchange', () => {
    const res = accountBalances([card, usd], [
      t({ accountId: 'card', type: 'transfer', amount: 1270000, amountUzs: 1270000, toAccountId: 'usd', toAmount: 100, toCurrency: 'USD' }),
    ]);
    expect(res.map((r) => r.balance)).toEqual([-1270000, 100]);
  });

  it('ignores pending, deleted and pre-opening transactions', () => {
    const [b] = accountBalances([acc({ id: 'cash', name: 'Cash UZS', openingDate: '2026-12-01' })], [
      t({ accountId: 'cash', amount: 1, status: 'pending' }),
      t({ accountId: 'cash', amount: 2, deletedAt: '2026-12-11T00:00:00Z' }),
      t({ accountId: 'cash', amount: 4, occurredOn: '2026-11-30' }),
      t({ accountId: 'cash', amount: 8, status: 'review' }),
    ]);
    expect(b.balance).toBe(0);
  });

  it('reports investment gain from the current value', () => {
    const [b] = accountBalances([inv], [t({ accountId: 'card', type: 'transfer', amount: 12850000, toAccountId: 'inv', toAmount: 1000, toCurrency: 'USD' })]);
    expect(b).toMatchObject({ balance: 1000, value: 1200, gain: 200 });
  });
});

describe('totals', () => {
  it('converts USD and keeps savings and investments out of available', () => {
    const res = totals(
      accountBalances([cash, usd, savings, inv], [
        t({ accountId: 'usd', type: 'income', amount: 10, currency: 'USD', amountUzs: 128500 }),
        t({ accountId: 'sav', type: 'income', amount: 500000, amountUzs: 500000 }),
      ]),
      12850,
    );
    expect(res.available).toBe(100000 + 128500);
    expect(res.netWorth).toBe(100000 + 128500 + 500000 + 1200 * 12850);
  });
});

describe('monthStats', () => {
  it('counts transfers into savings separately from expenses', () => {
    const txs = [
      t({ accountId: 'cash', type: 'expense', amount: 30000, amountUzs: 30000, categoryId: 'food' }),
      t({ accountId: 'cash', type: 'expense', amount: 50000, amountUzs: 50000, categoryId: 'bills' }),
      t({ accountId: 'cash', type: 'income', amount: 900000, amountUzs: 900000 }),
      t({ accountId: 'cash', type: 'transfer', amount: 200000, amountUzs: 200000, toAccountId: 'sav', toAmount: 200000, toCurrency: 'UZS' }),
      t({ accountId: 'cash', type: 'transfer', amount: 10000, amountUzs: 10000, toAccountId: 'card', toAmount: 10000, toCurrency: 'UZS' }),
      t({ accountId: 'cash', type: 'expense', amount: 99, amountUzs: 99, occurredOn: '2026-11-30' }),
    ];
    expect(monthStats(txs, [cash, card, savings], '2026-12')).toEqual({
      income: 900000,
      expense: 80000,
      toSavings: 200000,
      byCategory: [
        { categoryId: 'bills', amountUzs: 50000 },
        { categoryId: 'food', amountUzs: 30000 },
      ],
    });
  });
});
