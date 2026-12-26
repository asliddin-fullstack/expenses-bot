import { describe, expect, it } from 'vitest';
import { D1Store } from '../../src/worker/db/d1-repo';
import { MemoryStore } from '../../src/worker/db/memory-repo';
import type { Store } from '../../src/worker/db/repo';
import { SEED_ACCOUNTS, SEED_CATEGORIES } from '../../src/worker/db/seed';
import { testD1 } from '../helpers/d1';
import { tx } from '../helpers/fixtures';

const A = { id: 101, firstName: 'Aziza' };
const B = { id: 202, firstName: 'Bekzod' };

async function withUsers(store: Store) {
  await store.createUser(A, SEED_ACCOUNTS, SEED_CATEGORIES);
  await store.createUser(B, SEED_ACCOUNTS, SEED_CATEGORIES);
  return { a: store.ledger(A.id), b: store.ledger(B.id) };
}

// The same behaviour is required of the in-memory store (tests, local dev) and the D1 store (production).
describe.each<[string, () => Store]>([
  ['MemoryStore', () => new MemoryStore()],
  ['D1Store', () => new D1Store(testD1())],
])('%s', (_name, makeStore) => {
  it('creates a user once, with the starter accounts and categories', async () => {
    const store = makeStore();
    expect(await store.getUser(A.id)).toBeNull();
    await store.createUser(A, SEED_ACCOUNTS, SEED_CATEGORIES);
    await store.createUser({ ...A, firstName: 'Again' }, SEED_ACCOUNTS, SEED_CATEGORIES);
    expect(await store.getUser(A.id)).toMatchObject({ id: A.id, firstName: 'Aziza', onboarded: false });
    const accounts = await store.ledger(A.id).listAccounts();
    expect(accounts.map((x) => x.name)).toEqual(['Cash', 'Card', 'Dollars', 'Savings', 'Investments']);
    expect(accounts.filter((x) => x.isDefault).map((x) => x.name)).toEqual(['Cash']);
    const cats = await store.ledger(A.id).listCategories();
    expect(cats).toHaveLength(15);
    expect(cats[0].name).toBe('Food');
  });

  it('deletes an account with every entry that touches it, and nothing of another user', async () => {
    const { a, b } = await withUsers(makeStore());
    const [cash, card] = await a.listAccounts();
    const keep = await a.insertTransaction(tx({ accountId: card.id }));
    await a.insertTransaction(tx({ accountId: cash.id }));
    const gone = await a.insertTransaction(tx({ accountId: cash.id }));
    await a.setDeleted(gone.id, true);
    await a.insertTransaction(tx({ type: 'transfer', accountId: card.id, toAccountId: cash.id, toAmount: 1000, toCurrency: 'UZS' }));
    const [bCash] = await b.listAccounts();
    await b.insertTransaction(tx({ accountId: bCash.id }));

    await a.deleteAccount(cash.id);
    expect((await a.listAccounts()).map((x) => x.name)).toEqual(['Card', 'Dollars', 'Savings', 'Investments']);
    expect((await a.listTransactions({})).map((t) => t.id)).toEqual([keep.id]);
    expect(await a.getTransaction(gone.id)).toBeNull();
    expect(await b.listAccounts()).toHaveLength(5);
    expect(await b.listTransactions({})).toHaveLength(1);
    await expect(b.deleteAccount(card.id)).rejects.toThrow(/not found/);
  });

  it('keeps each user\u2019s repeating entries, and drops them with their account', async () => {
    const { a, b } = await withUsers(makeStore());
    const [cash, card] = await a.listAccounts();
    const rule = { type: 'expense' as const, amount: 50000, accountId: cash.id, categoryId: null, description: 'Netflix', every: 'month' as const, startOn: '2026-12-05', nextOn: '2027-01-05' };
    const saved = await a.saveRecurring(rule);
    await a.saveRecurring({ ...rule, accountId: card.id, description: 'Gym' });
    expect(await b.listRecurring()).toEqual([]);
    expect(await a.saveRecurring({ ...saved, nextOn: '2027-02-05' })).toMatchObject({ id: saved.id, nextOn: '2027-02-05' });
    await expect(b.deleteRecurring(saved.id)).rejects.toThrow(/not found/);
    await a.deleteAccount(card.id);
    expect((await a.listRecurring()).map((r) => r.description)).toEqual(['Netflix']);
    await a.deleteRecurring(saved.id);
    expect(await a.listRecurring()).toEqual([]);
  });

  it('updates a user', async () => {
    const store = makeStore();
    await store.createUser(A, SEED_ACCOUNTS, SEED_CATEGORIES);
    expect(await store.updateUser(A.id, { onboarded: true, firstName: 'Aziza R.' })).toMatchObject({ onboarded: true, firstName: 'Aziza R.' });
  });

  it('gives every user their own account and category ids', async () => {
    const { a, b } = await withUsers(makeStore());
    const ids = (xs: { id: string }[]) => new Set(xs.map((x) => x.id));
    const [aa, ba] = [ids(await a.listAccounts()), ids(await b.listAccounts())];
    expect([...aa].some((id) => ba.has(id))).toBe(false);
  });

  it('never shows or changes another user\u2019s rows', async () => {
    const { a, b } = await withUsers(makeStore());
    const [cashA] = await a.listAccounts();
    const [cashB] = await b.listAccounts();
    const mine = await a.insertTransaction(tx({ accountId: cashA.id, description: 'Lunch' }));
    expect(await b.getTransaction(mine.id)).toBeNull();
    expect(await b.listTransactions({})).toEqual([]);
    await expect(b.updateTransaction(mine.id, { amount: 1 })).rejects.toThrow();
    await b.setDeleted(mine.id, true);
    expect((await a.getTransaction(mine.id))!.deletedAt).toBeNull();
    await expect(b.saveAccount({ ...cashA, name: 'Mine now' })).rejects.toThrow();
    expect((await a.listAccounts())[0].name).toBe('Cash');
    const catA = (await a.listCategories())[0];
    await expect(b.saveCategory({ ...catA, name: 'Mine now' })).rejects.toThrow();
    expect((await b.listAccounts())[0].id).toBe(cashB.id);
  });

  it('keeps exactly one default account per user', async () => {
    const { a, b } = await withUsers(makeStore());
    const card = (await a.listAccounts()).find((x) => x.name === 'Card')!;
    await a.saveAccount({ ...card, isDefault: true });
    expect((await a.listAccounts()).filter((x) => x.isDefault).map((x) => x.name)).toEqual(['Card']);
    expect((await b.listAccounts()).filter((x) => x.isDefault).map((x) => x.name)).toEqual(['Cash']);
  });

  it('lets two users use the same account name', async () => {
    const { a, b } = await withUsers(makeStore());
    await a.saveAccount({ ...SEED_ACCOUNTS[0], name: 'Wallet', isDefault: false });
    await b.saveAccount({ ...SEED_ACCOUNTS[0], name: 'Wallet', isDefault: false });
    expect((await a.listAccounts()).map((x) => x.name)).toContain('Wallet');
    expect((await b.listAccounts()).map((x) => x.name)).toContain('Wallet');
  });

  it('lists entries newest first, with filters, search and limit', async () => {
    const { a } = await withUsers(makeStore());
    const [cash] = await a.listAccounts();
    const food = (await a.listCategories()).find((c) => c.name === 'Food')!;
    await a.insertTransaction(tx({ accountId: cash.id, occurredOn: '2026-12-01', description: 'Old 50% off' }));
    await a.insertTransaction(tx({ accountId: cash.id, occurredOn: '2026-12-20', description: 'Plov', categoryId: food.id }));
    await a.insertTransaction(tx({ accountId: cash.id, occurredOn: '2026-12-20', description: 'Salary', type: 'income' }));
    await a.insertTransaction(tx({ accountId: cash.id, occurredOn: '2026-11-30', description: 'Before' }));
    expect((await a.listTransactions({})).map((t) => t.description)).toEqual(['Salary', 'Plov', 'Old 50% off', 'Before']);
    expect((await a.listTransactions({ from: '2026-12-01', to: '2026-12-31' })).length).toBe(3);
    expect((await a.listTransactions({ search: 'plo' })).map((t) => t.description)).toEqual(['Plov']);
    expect((await a.listTransactions({ search: '50%' })).map((t) => t.description)).toEqual(['Old 50% off']);
    expect((await a.listTransactions({ type: 'income' })).map((t) => t.description)).toEqual(['Salary']);
    expect((await a.listTransactions({ categoryId: food.id })).map((t) => t.description)).toEqual(['Plov']);
    expect((await a.listTransactions({ limit: 2 })).map((t) => t.description)).toEqual(['Salary', 'Plov']);
  });

  it('soft-deletes and restores an entry', async () => {
    const { a } = await withUsers(makeStore());
    const [cash] = await a.listAccounts();
    const t = await a.insertTransaction(tx({ accountId: cash.id }));
    await a.setDeleted(t.id, true);
    expect(await a.listTransactions({})).toEqual([]);
    expect((await a.getTransaction(t.id))!.deletedAt).not.toBeNull();
    await a.setDeleted(t.id, false);
    expect((await a.listTransactions({})).map((x) => x.id)).toEqual([t.id]);
  });

  it('updates an entry and returns it', async () => {
    const { a } = await withUsers(makeStore());
    const [cash] = await a.listAccounts();
    const t = await a.insertTransaction(tx({ accountId: cash.id }));
    expect(await a.updateTransaction(t.id, { amount: 2500, amountUzs: 2500, description: 'More' })).toMatchObject({ id: t.id, amount: 2500, description: 'More' });
  });

  it('counts entries in total and since a time', async () => {
    const { a } = await withUsers(makeStore());
    const [cash] = await a.listAccounts();
    const before = new Date(Date.now() - 1000).toISOString();
    const t = await a.insertTransaction(tx({ accountId: cash.id }));
    await a.insertTransaction(tx({ accountId: cash.id }));
    await a.setDeleted(t.id, true);
    expect(await a.countTransactions()).toBe(2);
    expect(await a.countCreatedSince(before)).toBe(2);
    expect(await a.countCreatedSince(new Date(Date.now() + 60000).toISOString())).toBe(0);
  });

  it('erases one user completely and leaves the other alone', async () => {
    const store = makeStore();
    const { a, b } = await withUsers(store);
    const [cashA] = await a.listAccounts();
    const [cashB] = await b.listAccounts();
    await a.insertTransaction(tx({ accountId: cashA.id }));
    await b.insertTransaction(tx({ accountId: cashB.id }));
    await store.eraseUser(A.id);
    expect(await store.getUser(A.id)).toBeNull();
    expect(await a.listAccounts()).toEqual([]);
    expect(await a.listCategories()).toEqual([]);
    expect(await a.countTransactions()).toBe(0);
    expect(await b.countTransactions()).toBe(1);
    expect(await b.listAccounts()).toHaveLength(5);
    await store.createUser(A, SEED_ACCOUNTS, SEED_CATEGORIES);
    expect(await store.ledger(A.id).listAccounts()).toHaveLength(5);
  });

  it('stores and looks up rates', async () => {
    const store = makeStore();
    await store.putRate('2026-12-20', 12800);
    await store.putRate('2026-12-24', 12850);
    await store.putRate('2026-12-24', 12860);
    expect(await store.getRate('2026-12-24')).toBe(12860);
    expect(await store.latestRateOnOrBefore('2026-12-22')).toBe(12800);
    expect(await store.earliestRateAfter('2026-12-21')).toBe(12860);
    expect(await store.getRate('2026-12-01')).toBeNull();
  });
});
