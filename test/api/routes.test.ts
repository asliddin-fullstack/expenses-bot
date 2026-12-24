import { describe, expect, it } from 'vitest';
import { handleApi } from '../../src/worker/api/routes';
import { MemoryRepo } from '../../src/worker/db/memory-repo';
import { CHANNEL, OWNER } from '../helpers/fakes';
import { tx } from '../helpers/fixtures';
import { signInitData } from '../helpers/telegram';

const TOKEN = '123:abc';
const auth = (userId = OWNER) => ({ Authorization: `tma ${signInitData(TOKEN, userId, Math.floor(Date.now() / 1000) - 10)}` });

async function setup() {
  const repo = new MemoryRepo();
  const accounts = await repo.listAccounts();
  const cats = await repo.listCategories();
  const cash = accounts[0];
  await repo.saveAccount({ ...cash, openingBalance: 100000 });
  const { post } = await repo.upsertPost({ source: 'channel', chatId: CHANNEL, messageId: 412, kind: 'text', text: 'x', fileId: null, postedAt: '2026-12-20T00:00:00Z' });
  const [lunch, pending] = await repo.insertTransactions([
    tx({ accountId: cash.id, postId: post.id, amount: 45000, amountUzs: 45000, categoryId: cats[0].id, description: 'Lunch' }),
    tx({ accountId: cash.id, amount: null, amountUzs: null, status: 'pending', description: 'Groceries' }),
    tx({ accountId: cash.id, type: 'income', amount: 500000, amountUzs: 500000, description: 'Salary' }),
  ]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Res = Omit<Response, 'json'> & { json(): Promise<any> };
  const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = auth()): Promise<Res> =>
    handleApi(new Request(`https://x.dev${path}`, { method, headers: { ...headers, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }), {
      repo, botToken: TOKEN, ownerId: OWNER, channelId: CHANNEL, rate: async () => 12850, today: () => '2026-12-24',
    });
  return { repo, call, lunch, pending, cash, cats };
}

describe('handleApi auth', () => {
  it('rejects requests without initData', async () => {
    const { call } = await setup();
    expect((await call('GET', '/api/overview?month=2026-12', undefined, {})).status).toBe(401);
  });
  it('rejects other users', async () => {
    const { call } = await setup();
    expect((await call('GET', '/api/overview?month=2026-12', undefined, auth(7))).status).toBe(403);
  });
});

describe('handleApi', () => {
  it('returns the month overview', async () => {
    const { call, pending, cats } = await setup();
    const res = await call('GET', '/api/overview?month=2026-12');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ month: '2026-12', income: 500000, expense: 45000, toSavings: 0, available: 100000 + 500000 - 45000, netWorth: 555000 });
    expect(body.byCategory).toEqual([{ categoryId: cats[0].id, name: 'Food', icon: 'food', amountUzs: 45000 }]);
    expect(body.needsAttention.map((t: { id: string }) => t.id)).toEqual([pending.id]);
  });

  it('lists transactions with links to channel posts', async () => {
    const { call, lunch } = await setup();
    const list = await (await call('GET', '/api/transactions?month=2026-12&search=lun')).json();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: lunch.id, postLink: 'https://t.me/c/1234567890/412' });
  });

  it('completes a pending entry when its amount is set', async () => {
    const { call, pending } = await setup();
    const res = await call('PATCH', `/api/transactions/${pending.id}`, { amount: 50000 });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'saved', amount: 50000, amountUzs: 50000, manuallyEdited: true });
  });

  it('converts dollars when the currency changes', async () => {
    const { call, lunch } = await setup();
    expect(await (await call('PATCH', `/api/transactions/${lunch.id}`, { amount: 10, currency: 'USD' })).json()).toMatchObject({ amountUzs: 128500, rate: 12850 });
  });

  it('rejects invalid fields', async () => {
    const { call, lunch } = await setup();
    const res = await call('PATCH', `/api/transactions/${lunch.id}`, { currency: 'EUR' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/currency/);
    expect((await call('PATCH', `/api/transactions/${lunch.id}`, { accountId: 'nope' })).status).toBe(400);
    expect((await call('PATCH', '/api/transactions/missing', { amount: 1 })).status).toBe(404);
  });

  it('deletes entries', async () => {
    const { call, lunch } = await setup();
    expect((await call('DELETE', `/api/transactions/${lunch.id}`)).status).toBe(204);
    const list = await (await call('GET', '/api/transactions?month=2026-12')).json();
    expect(list.map((t: { id: string }) => t.id)).not.toContain(lunch.id);
  });

  it('returns account balances and edits accounts', async () => {
    const { call, cash } = await setup();
    const list = await (await call('GET', '/api/accounts')).json();
    expect(list[0]).toMatchObject({ account: { id: cash.id }, balance: 555000 });
    const res = await call('PATCH', `/api/accounts/${cash.id}`, { openingBalance: 200000 });
    expect(await res.json()).toMatchObject({ openingBalance: 200000 });
    const created = await call('POST', '/api/accounts', { name: 'Humo card', currency: 'UZS', kind: 'spending' });
    expect(created.status).toBe(201);
  });

  it('adds and edits categories', async () => {
    const { call, cats } = await setup();
    const res = await call('POST', '/api/categories', { name: 'Pets', type: 'expense', icon: 'other' });
    expect(res.status).toBe(201);
    expect(await (await call('PATCH', `/api/categories/${cats[0].id}`, { name: 'Eating out' })).json()).toMatchObject({ name: 'Eating out' });
    expect((await call('POST', '/api/categories', { name: '', type: 'expense' })).status).toBe(400);
  });

  it('returns 404 for unknown routes', async () => {
    const { call } = await setup();
    expect((await call('GET', '/api/nothing')).status).toBe(404);
  });
});
