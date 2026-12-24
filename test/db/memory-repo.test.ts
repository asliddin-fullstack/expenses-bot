import { describe, expect, it } from 'vitest';
import { MemoryRepo } from '../../src/worker/db/memory-repo';
import { tx } from '../helpers/fixtures';

const post = { source: 'channel' as const, chatId: -100123, messageId: 7, kind: 'text' as const, text: 'obed 45 ming', fileId: null, postedAt: '2026-12-20T08:00:00.000Z' };

describe('MemoryRepo', () => {
  it('seeds the starter accounts and categories', async () => {
    const repo = new MemoryRepo();
    const accounts = await repo.listAccounts();
    expect(accounts.map((a) => a.name)).toEqual(['Cash UZS', 'Card UZS', 'Cash USD', 'Savings', 'Investments']);
    expect(accounts.filter((a) => a.isDefault).map((a) => a.name)).toEqual(['Cash UZS']);
    const cats = await repo.listCategories();
    expect(cats.find((c) => c.name === 'Other income')).toMatchObject({ type: 'income', icon: 'other-income' });
    expect(cats).toHaveLength(15);
  });

  it('upserts posts by source, chat and message id', async () => {
    const repo = new MemoryRepo();
    const a = await repo.upsertPost(post);
    const b = await repo.upsertPost({ ...post, text: 'obed 50 ming' });
    expect(a.existed).toBe(false);
    expect(b.existed).toBe(true);
    expect(b.post.id).toBe(a.post.id);
    expect((await repo.getPost(a.post.id))?.text).toBe('obed 50 ming');
  });

  it('keeps exactly one default account', async () => {
    const repo = new MemoryRepo();
    const card = (await repo.listAccounts()).find((a) => a.name === 'Card UZS')!;
    await repo.saveAccount({ ...card, isDefault: true });
    const defaults = (await repo.listAccounts()).filter((a) => a.isDefault);
    expect(defaults.map((a) => a.name)).toEqual(['Card UZS']);
  });

  it('searches descriptions case-insensitively and hides deleted rows', async () => {
    const repo = new MemoryRepo();
    const acc = (await repo.listAccounts())[0];
    const [lunch, taxi] = await repo.insertTransactions([tx({ accountId: acc.id, description: 'Lunch' }), tx({ accountId: acc.id, description: 'Taxi' })]);
    expect((await repo.listTransactions({ search: 'LUNCH' })).map((t) => t.id)).toEqual([lunch.id]);
    await repo.softDeleteTransactions([taxi.id]);
    expect((await repo.listTransactions({})).map((t) => t.id)).toEqual([lunch.id]);
    expect(await repo.listTransactions({ includeDeleted: true })).toHaveLength(2);
  });

  it('returns the newest pending transaction and finds one by question message', async () => {
    const repo = new MemoryRepo();
    const acc = (await repo.listAccounts())[0];
    const [, newer] = await repo.insertTransactions([
      tx({ accountId: acc.id, status: 'pending', amount: null, questionMessageId: 11 }),
      tx({ accountId: acc.id, status: 'pending', amount: null, questionMessageId: 12 }),
    ]);
    expect((await repo.latestPending())?.id).toBe(newer.id);
    expect((await repo.findPendingByQuestion(12))?.id).toBe(newer.id);
    expect(await repo.findPendingByQuestion(99)).toBeNull();
  });

  it('falls back to the latest earlier rate', async () => {
    const repo = new MemoryRepo();
    await repo.putRate('2026-12-24', 12850);
    expect(await repo.getRate('2026-12-25')).toBeNull();
    expect(await repo.latestRateOnOrBefore('2026-12-25')).toBe(12850);
    expect(await repo.latestRateOnOrBefore('2026-12-23')).toBeNull();
  });

  it('stores and deletes bot state', async () => {
    const repo = new MemoryRepo();
    await repo.setState('awaiting_edit', { txId: 'x' });
    expect(await repo.getState('awaiting_edit')).toEqual({ txId: 'x' });
    await repo.setState('awaiting_edit', null);
    expect(await repo.getState('awaiting_edit')).toBeNull();
  });
});
