import { MemoryRepo } from './memory-repo';

/** Sample data for local visual checks (DEV_FAKE_USER=1 only). */
export async function devRepo(): Promise<MemoryRepo> {
  const repo = new MemoryRepo();
  const acc = await repo.listAccounts();
  const cat = await repo.listCategories();
  const a = (n: string) => acc.find((x) => x.name === n)!;
  const c = (n: string) => cat.find((x) => x.name === n)!.id;
  await repo.saveAccount({ ...a('Cash UZS'), openingBalance: 1450000 });
  await repo.saveAccount({ ...a('Card UZS'), openingBalance: 6200000 });
  await repo.saveAccount({ ...a('Savings'), openingBalance: 12000000 });
  await repo.saveAccount({ ...a('Investments'), openingBalance: 900, currentValue: 1040 });
  const month = new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 7);
  const d = (day: number) => `${month}-${String(day).padStart(2, '0')}`;
  const base = { postId: null, rate: null, toAccountId: null, toAmount: null, toCurrency: null, imported: false, questionMessageId: null, status: 'saved' as const, currency: 'UZS' as const };
  const e = (day: number, amount: number, category: string, description: string, account = 'Cash UZS') =>
    ({ ...base, type: 'expense' as const, amount, amountUzs: amount, accountId: a(account).id, categoryId: c(category), description, occurredOn: d(day) });
  await repo.insertTransactions([
    { ...base, type: 'income', amount: 9500000, amountUzs: 9500000, accountId: a('Card UZS').id, categoryId: c('Salary'), description: 'December salary', occurredOn: d(1) },
    e(2, 260000, 'Groceries', 'Korzinka groceries', 'Card UZS'),
    e(3, 45000, 'Food', 'Lunch'),
    e(4, 32000, 'Transport', 'Yandex taxi'),
    e(5, 180000, 'Bills', 'Internet and phone', 'Card UZS'),
    e(7, 85000, 'Food', 'Dinner with friends'),
    e(9, 410000, 'Shopping', 'Winter gloves and hat', 'Card UZS'),
    e(11, 120000, 'Health', 'Pharmacy'),
    e(12, 38000, 'Transport', 'Metro card top-up'),
    e(14, 650000, 'Education', 'IELTS mock test', 'Card UZS'),
    e(16, 55000, 'Food', 'Plov at Besh Qozon'),
    { ...base, type: 'transfer', amount: 1000000, amountUzs: 1000000, accountId: a('Card UZS').id, toAccountId: a('Savings').id, toAmount: 1000000, toCurrency: 'UZS', categoryId: null, description: 'Monthly saving', occurredOn: d(2) },
    { ...base, type: 'transfer', amount: 1285000, amountUzs: 1285000, accountId: a('Card UZS').id, toAccountId: a('Cash USD').id, toAmount: 100, toCurrency: 'USD', categoryId: null, description: 'Bought dollars', occurredOn: d(8) },
    { ...base, type: 'expense', amount: 12, currency: 'USD', amountUzs: 154200, rate: 12850, accountId: a('Cash USD').id, categoryId: c('Fun'), description: 'Spotify and Netflix', occurredOn: d(10) },
    { ...base, type: 'expense', amount: null, amountUzs: null, status: 'pending', accountId: a('Cash UZS').id, categoryId: c('Groceries'), description: 'Bazaar vegetables', occurredOn: d(17) },
  ]);
  return repo;
}
