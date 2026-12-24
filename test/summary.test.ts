import { describe, expect, it } from 'vitest';
import { sendWeeklySummary, weeklySummaryText } from '../src/worker/summary';
import { MemoryRepo } from '../src/worker/db/memory-repo';
import { fakeTg, OWNER } from './helpers/fakes';
import { tx } from './helpers/fixtures';

async function fixture() {
  const repo = new MemoryRepo();
  const accounts = await repo.listAccounts();
  const categories = await repo.listCategories();
  const cat = (n: string) => categories.find((c) => c.name === n)!.id;
  const cash = accounts[0].id;
  const sav = accounts.find((a) => a.name === 'Savings')!.id;
  const e = (amount: number, category: string, description: string, occurredOn = '2026-12-16') =>
    tx({ accountId: cash, amount, amountUzs: amount, categoryId: cat(category), description, occurredOn }) as never;
  const txs = [
    tx({ accountId: cash, type: 'income', amount: 8000000, amountUzs: 8000000, categoryId: cat('Salary'), description: 'Salary', occurredOn: '2026-12-15' }),
    e(210000, 'Food', 'Lunch'),
    e(210000, 'Food', 'Dinner'),
    e(260000, 'Groceries', 'Korzinka'),
    e(210000, 'Transport', 'Taxi'),
    e(180000, 'Bills', 'Internet'),
    e(170000, 'Other', 'Haircut'),
    tx({ accountId: cash, type: 'transfer', amount: 500000, amountUzs: 500000, toAccountId: sav, toAmount: 500000, toCurrency: 'UZS', occurredOn: '2026-12-18' }),
  ];
  const prevTxs = [e(1100000, 'Food', 'Groceries', '2026-12-10')];
  return { accounts, categories, txs: txs as never[], prevTxs: prevTxs as never[] };
}

describe('weeklySummaryText', () => {
  it('summarises the week', async () => {
    const f = await fixture();
    expect(weeklySummaryText({ weekStart: '2026-12-14', weekEnd: '2026-12-20', ...f, available: 3150000, netWorth: 24900000 })).toBe(
      [
        'Week 14–20 Dec',
        'In: 8,000,000 UZS (last week 0 UZS)',
        'Out: 1,240,000 UZS (last week 1,100,000 UZS)',
        'To savings/investments: 500,000 UZS',
        'Top: Food 420,000 · Groceries 260,000 · Transport 210,000',
        'Biggest expense: Groceries, Korzinka · 260,000 UZS',
        'Available: 3,150,000 UZS',
        'Net worth: 24,900,000 UZS',
      ].join('\n'),
    );
  });

  it('says when a week had no entries, across a month boundary', async () => {
    const f = await fixture();
    expect(weeklySummaryText({ weekStart: '2026-12-28', weekEnd: '2027-01-03', accounts: f.accounts, categories: f.categories, txs: [], prevTxs: [], available: 10, netWorth: 20 })).toBe(
      'Week 28 Dec–3 Jan: no entries.\nAvailable: 10 UZS\nNet worth: 20 UZS',
    );
  });
});

describe('sendWeeklySummary', () => {
  it('sends the summary for the week ending today to the owner', async () => {
    const repo = new MemoryRepo();
    const tg = fakeTg();
    await sendWeeklySummary({ repo, tg: tg as never, ownerId: OWNER, rate: async () => 12850, now: () => new Date('2026-12-20T15:00:00Z') });
    expect(tg.sent).toHaveLength(1);
    expect(tg.sent[0]).toMatchObject({ chatId: OWNER });
    expect(tg.sent[0].text.startsWith('Week 14–20 Dec: no entries.')).toBe(true);
  });
});
