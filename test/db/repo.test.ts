import { describe, expect, it } from 'vitest';
import { D1Repo } from '../../src/worker/db/d1-repo';
import { MemoryRepo } from '../../src/worker/db/memory-repo';
import type { Repo } from '../../src/worker/db/repo';
import { testD1 } from '../helpers/d1';
import { tx } from '../helpers/fixtures';

const post = { source: 'channel' as const, chatId: -1001234567890, messageId: 7, kind: 'text' as const, text: 'obed 45 ming', fileId: null, postedAt: '2026-12-20T08:00:00.000Z' };

// The same behaviour is required of the in-memory repo (tests, local dev) and the D1 repo (production).
describe.each<[string, () => Repo]>([
  ['MemoryRepo', () => new MemoryRepo()],
  ['D1Repo', () => new D1Repo(testD1())],
])('%s', (_name, makeRepo) => {
  it('seeds the starter accounts and categories', async () => {
    const repo = makeRepo();
    const accounts = await repo.listAccounts();
    expect(accounts.map((a) => a.name)).toEqual(['Cash UZS', 'Card UZS', 'Cash USD', 'Savings', 'Investments']);
    expect(accounts.filter((a) => a.isDefault).map((a) => a.name)).toEqual(['Cash UZS']);
    expect(accounts[0]).toMatchObject({ currency: 'UZS', kind: 'spending', openingBalance: 0, openingDate: '2026-01-01', hidden: false, currentValue: null });
    const cats = await repo.listCategories();
    expect(cats.find((c) => c.name === 'Other income')).toMatchObject({ type: 'income', icon: 'other-income', hidden: false });
    expect(cats).toHaveLength(15);
    expect(cats[0].name).toBe('Food');
  });

  it('upserts posts by source, chat and message id', async () => {
    const repo = makeRepo();
    const a = await repo.upsertPost(post);
    const b = await repo.upsertPost({ ...post, text: 'obed 50 ming' });
    expect(a.existed).toBe(false);
    expect(b.existed).toBe(true);
    expect(b.post.id).toBe(a.post.id);
    expect(await repo.getPost(a.post.id)).toEqual({ ...post, id: a.post.id, text: 'obed 50 ming' });
    expect(await repo.getPost('missing')).toBeNull();
    expect((await repo.getPosts([a.post.id, 'missing'])).map((p) => p.id)).toEqual([a.post.id]);
    expect(await repo.getPosts([])).toEqual([]);
  });

  it('keeps exactly one default account', async () => {
    const repo = makeRepo();
    const card = (await repo.listAccounts()).find((a) => a.name === 'Card UZS')!;
    await repo.saveAccount({ ...card, isDefault: true });
    const defaults = (await repo.listAccounts()).filter((a) => a.isDefault);
    expect(defaults.map((a) => a.name)).toEqual(['Card UZS']);
  });

  it('adds and edits accounts and categories', async () => {
    const repo = makeRepo();
    const broker = await repo.saveAccount({ name: 'Broker', currency: 'USD', kind: 'investment', openingBalance: 1500.5, openingDate: '2026-03-01', isDefault: false, hidden: false, currentValue: 1720 });
    expect(broker.id).toBeTruthy();
    expect((await repo.listAccounts()).at(-1)).toEqual(broker);
    const hidden = await repo.saveAccount({ ...broker, hidden: true, currentValue: null });
    expect(hidden).toEqual({ ...broker, hidden: true, currentValue: null });
    const pets = await repo.saveCategory({ name: 'Pets', type: 'expense', icon: 'other', hidden: false, sort: 11 });
    expect((await repo.listCategories()).find((c) => c.id === pets.id)).toEqual(pets);
    expect(await repo.saveCategory({ ...pets, hidden: true })).toEqual({ ...pets, hidden: true });
  });

  it('round-trips every transaction field', async () => {
    const repo = makeRepo();
    const [cash, , usd] = await repo.listAccounts();
    const food = (await repo.listCategories())[0];
    const { post: p } = await repo.upsertPost(post);
    const [t] = await repo.insertTransactions([
      tx({ postId: p.id, type: 'transfer', accountId: cash.id, amount: 1285000, amountUzs: 1285000, rate: 12850.5, toAccountId: usd.id, toAmount: 100, toCurrency: 'USD', categoryId: food.id, imported: true, questionMessageId: 42, status: 'review' }),
    ]);
    expect(t).toMatchObject({ manuallyEdited: false, deletedAt: null, imported: true, rate: 12850.5, toAmount: 100, questionMessageId: 42 });
    expect(await repo.getTransaction(t.id)).toEqual(t);
    const edited = await repo.updateTransaction(t.id, { amount: null, manuallyEdited: true, description: 'Dollars', status: 'saved' });
    expect(edited).toEqual({ ...t, amount: null, manuallyEdited: true, description: 'Dollars', status: 'saved' });
    expect(await repo.listTransactionsForPost(p.id)).toEqual([edited]);
    expect(await repo.getTransaction('missing')).toBeNull();
  });

  it('searches descriptions case-insensitively and hides deleted rows', async () => {
    const repo = makeRepo();
    const acc = (await repo.listAccounts())[0];
    const [lunch, taxi] = await repo.insertTransactions([tx({ accountId: acc.id, description: 'Lunch' }), tx({ accountId: acc.id, description: 'Taxi 50%' })]);
    expect((await repo.listTransactions({ search: 'LUNCH' })).map((t) => t.id)).toEqual([lunch.id]);
    expect((await repo.listTransactions({ search: '0%' })).map((t) => t.id)).toEqual([taxi.id]);
    await repo.softDeleteTransactions([taxi.id]);
    expect((await repo.listTransactions({})).map((t) => t.id)).toEqual([lunch.id]);
    expect(await repo.listTransactions({ includeDeleted: true })).toHaveLength(2);
    expect((await repo.getTransaction(taxi.id))?.deletedAt).toBeTruthy();
  });

  it('filters and orders transactions newest first', async () => {
    const repo = makeRepo();
    const acc = (await repo.listAccounts())[0];
    const food = (await repo.listCategories())[0];
    const [a, b, c] = await repo.insertTransactions([
      tx({ accountId: acc.id, occurredOn: '2026-12-01' }),
      tx({ accountId: acc.id, occurredOn: '2026-12-10', categoryId: food.id }),
      tx({ accountId: acc.id, occurredOn: '2026-12-10', type: 'income', status: 'review' }),
    ]);
    expect((await repo.listTransactions({})).map((t) => t.id)).toEqual([c.id, b.id, a.id]);
    expect((await repo.listTransactions({ from: '2026-12-05', to: '2026-12-31' })).map((t) => t.id)).toEqual([c.id, b.id]);
    expect((await repo.listTransactions({ type: 'income' })).map((t) => t.id)).toEqual([c.id]);
    expect((await repo.listTransactions({ categoryId: food.id })).map((t) => t.id)).toEqual([b.id]);
    expect((await repo.listTransactions({ statuses: ['saved'] })).map((t) => t.id)).toEqual([b.id, a.id]);
  });

  it('returns the newest pending transaction and finds one by question message', async () => {
    const repo = makeRepo();
    const acc = (await repo.listAccounts())[0];
    const [, newer] = await repo.insertTransactions([
      tx({ accountId: acc.id, status: 'pending', amount: null, questionMessageId: 11 }),
      tx({ accountId: acc.id, status: 'pending', amount: null, questionMessageId: 12 }),
    ]);
    expect((await repo.latestPending())?.id).toBe(newer.id);
    expect((await repo.findPendingByQuestion(12))?.id).toBe(newer.id);
    expect(await repo.findPendingByQuestion(99)).toBeNull();
  });

  it('falls back to the nearest rate either side', async () => {
    const repo = makeRepo();
    await repo.putRate('2026-12-24', 12850);
    await repo.putRate('2026-12-24', 12860.25);
    await repo.putRate('2026-12-28', 12900);
    expect(await repo.getRate('2026-12-24')).toBe(12860.25);
    expect(await repo.getRate('2026-12-25')).toBeNull();
    expect(await repo.latestRateOnOrBefore('2026-12-25')).toBe(12860.25);
    expect(await repo.latestRateOnOrBefore('2026-12-23')).toBeNull();
    expect(await repo.earliestRateAfter('2026-12-24')).toBe(12900);
    expect(await repo.earliestRateAfter('2026-12-28')).toBeNull();
  });

  it('stores and deletes bot state', async () => {
    const repo = makeRepo();
    await repo.setState('awaiting_edit', { txId: 'x', at: '2026-12-25T10:00:00.000Z' });
    await repo.setState('awaiting_edit', { txId: 'y', at: '2026-12-25T10:01:00.000Z' });
    expect(await repo.getState('awaiting_edit')).toEqual({ txId: 'y', at: '2026-12-25T10:01:00.000Z' });
    await repo.setState('awaiting_edit', null);
    expect(await repo.getState('awaiting_edit')).toBeNull();
  });
});
