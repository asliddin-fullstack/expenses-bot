import { MemoryStore } from './memory-repo';
import { SEED_ACCOUNTS, SEED_CATEGORIES } from './seed';

export const DEV_USER = { userId: 1, firstName: 'Aziza' };

/** Sample data for local visual checks (DEV_FAKE_USER=1 only). Set DEV_FAKE_USER=new for a first-time user. */
export async function devStore(): Promise<MemoryStore> {
  const store = new MemoryStore();
  await store.createUser({ id: DEV_USER.userId, firstName: DEV_USER.firstName }, SEED_ACCOUNTS, SEED_CATEGORIES);
  await store.updateUser(DEV_USER.userId, { onboarded: true });
  const repo = store.ledger(DEV_USER.userId);
  const acc = await repo.listAccounts();
  const cat = await repo.listCategories();
  const a = (n: string) => acc.find((x) => x.name === n)!;
  const c = (n: string) => cat.find((x) => x.name === n)!.id;
  await repo.saveAccount({ ...a('Cash UZS'), openingBalance: 1450000 });
  await repo.saveAccount({ ...a('Card UZS'), openingBalance: 6200000 });
  await repo.saveAccount({ ...a('Savings'), openingBalance: 12000000 });
  await repo.saveAccount({ ...a('Investments'), openingBalance: 900, currentValue: 1040 });
  const now = new Date(Date.now() + 5 * 3600000);
  const month = now.toISOString().slice(0, 7);
  const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  const d = (day: number, m = month) => `${m}-${String(day).padStart(2, '0')}`;
  const base = { rate: null, toAccountId: null, toAmount: null, toCurrency: null, currency: 'UZS' as const };
  const e = (day: number, amount: number, category: string, description: string, account = 'Cash UZS', m = month) =>
    repo.insertTransaction({ ...base, type: 'expense', amount, amountUzs: amount, accountId: a(account).id, categoryId: c(category), description, occurredOn: d(day, m) });
  await e(5, 1900000, 'Groceries', 'Groceries for the month', 'Card UZS', prev);
  await e(12, 700000, 'Bills', 'Utilities', 'Card UZS', prev);
  await repo.insertTransaction({ ...base, type: 'income', amount: 9500000, amountUzs: 9500000, accountId: a('Card UZS').id, categoryId: c('Salary'), description: 'Salary', occurredOn: d(1) });
  await e(2, 260000, 'Groceries', 'Korzinka groceries', 'Card UZS');
  await e(3, 45000, 'Food', 'Lunch');
  await e(4, 32000, 'Transport', 'Yandex taxi');
  await e(5, 180000, 'Bills', 'Internet and phone', 'Card UZS');
  await e(7, 85000, 'Food', 'Dinner with friends');
  await e(9, 410000, 'Shopping', 'Winter gloves and hat', 'Card UZS');
  await e(11, 120000, 'Health', 'Pharmacy');
  await e(12, 38000, 'Transport', 'Metro card top-up');
  await e(14, 650000, 'Education', 'IELTS mock test', 'Card UZS');
  await e(16, 55000, 'Food', 'Plov at Besh Qozon');
  await repo.insertTransaction({ ...base, type: 'transfer', amount: 1000000, amountUzs: 1000000, accountId: a('Card UZS').id, toAccountId: a('Savings').id, toAmount: 1000000, toCurrency: 'UZS', categoryId: null, description: 'Monthly saving', occurredOn: d(2) });
  await repo.insertTransaction({ ...base, type: 'transfer', amount: 1285000, amountUzs: 1285000, rate: 12850, accountId: a('Card UZS').id, toAccountId: a('Cash USD').id, toAmount: 100, toCurrency: 'USD', categoryId: null, description: 'Bought dollars', occurredOn: d(8) });
  await repo.insertTransaction({ ...base, type: 'expense', amount: 12, currency: 'USD', amountUzs: 154200, rate: 12850, accountId: a('Cash USD').id, categoryId: c('Fun'), description: 'Spotify and Netflix', occurredOn: d(10) });
  return store;
}
