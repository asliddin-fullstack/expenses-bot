import { describe, expect, it } from 'vitest';
import { handleApi, LIMITS } from '../../src/worker/api/routes';
import { MemoryStore } from '../../src/worker/db/memory-repo';
import { signInitData } from '../helpers/telegram';

const TOKEN = '123:abc';
const TODAY = '2026-12-25';

function setup() {
  const store = new MemoryStore();
  let now = TODAY;
  const deps = { store, botToken: TOKEN, rate: async () => 12850, today: () => now };
  const setToday = (d: string) => (now = d);
  const call = async (method: string, path: string, body?: unknown, user = 42, name = 'Aziza') => {
    const res = await handleApi(
      new Request(`https://x.dev${path}`, {
        method,
        headers: { Authorization: `tma ${signInitData(TOKEN, user, Math.floor(Date.now() / 1000) - 60, name)}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      deps,
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test responses are checked field by field
    return { status: res.status, data: (res.status === 204 ? null : await res.json()) as any };
  };
  const accounts = async (user = 42) => (await call('GET', '/api/accounts', undefined, user)).data.map((b: { account: { id: string; name: string } }) => b.account);
  const account = async (name: string, user = 42) => (await accounts(user)).find((a: { name: string }) => a.name === name);
  const category = async (name: string, user = 42) => (await call('GET', '/api/categories', undefined, user)).data.find((c: { name: string }) => c.name === name);
  return { store, call, account, category, setToday };
}

describe('sign-in', () => {
  it('rejects calls without valid Telegram data', async () => {
    const res = await handleApi(new Request('https://x.dev/api/me'), { store: new MemoryStore(), botToken: TOKEN, rate: async () => 1, today: () => TODAY });
    expect(res.status).toBe(401);
  });

  it('creates any new Telegram user on first use, with starter accounts', async () => {
    const { call, store } = setup();
    const me = await call('GET', '/api/me', undefined, 777, 'Bekzod');
    expect(me).toMatchObject({ status: 200, data: { user: { id: 777, firstName: 'Bekzod', onboarded: false } } });
    expect(await store.ledger(777).listAccounts()).toHaveLength(5);
    await call('GET', '/api/me', undefined, 777, 'Bekzod');
    expect(await store.ledger(777).listAccounts()).toHaveLength(5);
  });
});

describe('onboarding', () => {
  it('sets opening balances from today and marks the user onboarded', async () => {
    const { call, account } = setup();
    const cash = await account('Cash');
    const card = await account('Card');
    const res = await call('POST', '/api/me/onboard', { balances: [{ accountId: cash.id, amount: 350000 }, { accountId: card.id, amount: 2000000 }] });
    expect(res.data.user.onboarded).toBe(true);
    expect(await account('Cash')).toMatchObject({ openingBalance: 350000, openingDate: TODAY });
    expect((await call('GET', '/api/overview?month=2026-12')).data.available).toBe(2350000);
  });

  it('refuses balances for someone else\u2019s account', async () => {
    const { call, account } = setup();
    const theirs = await account('Cash', 9);
    expect((await call('POST', '/api/me/onboard', { balances: [{ accountId: theirs.id, amount: 1 }] })).status).toBe(400);
  });
});

describe('entries', () => {
  it('adds an expense in the account\u2019s currency and counts it', async () => {
    const { call, account, category } = setup();
    const cash = await account('Cash');
    const food = await category('Food');
    const res = await call('POST', '/api/transactions', { type: 'expense', amount: 30000, accountId: cash.id, categoryId: food.id, description: ' Lunch ', occurredOn: TODAY });
    expect(res).toMatchObject({ status: 201, data: { amount: 30000, currency: 'UZS', amountUzs: 30000, description: 'Lunch' } });
    const overview = (await call('GET', '/api/overview?month=2026-12')).data;
    expect(overview).toMatchObject({ expense: 30000, byCategory: [{ name: 'Food', amountUzs: 30000 }] });
    expect(overview.recent.map((t: { description: string }) => t.description)).toEqual(['Lunch']);
  });

  it('defaults to today and the default account, and values dollars at the day\u2019s rate', async () => {
    const { call, account } = setup();
    expect((await call('POST', '/api/transactions', { amount: 30000 })).data).toMatchObject({ type: 'expense', occurredOn: TODAY, accountId: (await account('Cash')).id });
    const usd = await account('Dollars');
    expect((await call('POST', '/api/transactions', { amount: 12.345, accountId: usd.id, currency: 'UZS' })).data).toMatchObject({ amount: 12.35, currency: 'USD', rate: 12850, amountUzs: 158698 });
  });

  it('fills the received amount of a transfer', async () => {
    const { call, account } = setup();
    const card = await account('Card');
    const same = await call('POST', '/api/transactions', { type: 'transfer', amount: 1000000, accountId: card.id, toAccountId: (await account('Savings')).id });
    expect(same.data).toMatchObject({ toAmount: 1000000, toCurrency: 'UZS', categoryId: null });
    const exchange = await call('POST', '/api/transactions', { type: 'transfer', amount: 1285000, accountId: card.id, toAccountId: (await account('Dollars')).id });
    expect(exchange.data).toMatchObject({ toAmount: 100, toCurrency: 'USD', rate: 12850 });
    const stated = await call('POST', '/api/transactions', { type: 'transfer', amount: 1300000, accountId: card.id, toAccountId: (await account('Dollars')).id, toAmount: 101 });
    expect(stated.data.toAmount).toBe(101);
  });

  it('rejects bad entries', async () => {
    const { call, account, category } = setup();
    const cash = await account('Cash');
    for (const body of [
      {},
      { amount: 0 },
      { amount: -5 },
      { amount: 'a lot' },
      { amount: 5, accountId: 'nope' },
      { amount: 5, categoryId: 'nope' },
      { amount: 5, categoryId: (await category('Salary')).id },
      { amount: 5, type: 'transfer', accountId: cash.id },
      { amount: 5, type: 'transfer', accountId: cash.id, toAccountId: cash.id },
      { amount: 5, occurredOn: '25.12.2026' },
      { amount: 5, description: 'x'.repeat(201) },
    ]) expect((await call('POST', '/api/transactions', body)).status, JSON.stringify(body)).toBe(400);
  });

  it('edits, deletes and restores an entry', async () => {
    const { call } = setup();
    const t = (await call('POST', '/api/transactions', { amount: 30000 })).data;
    expect((await call('PATCH', `/api/transactions/${t.id}`, { amount: 45000 })).data).toMatchObject({ amount: 45000, amountUzs: 45000 });
    expect((await call('DELETE', `/api/transactions/${t.id}`)).status).toBe(204);
    expect((await call('GET', '/api/overview?month=2026-12')).data.expense).toBe(0);
    expect((await call('POST', `/api/transactions/${t.id}/restore`)).data.id).toBe(t.id);
    expect((await call('GET', '/api/overview?month=2026-12')).data.expense).toBe(45000);
  });

  it('lists a month\u2019s entries with filters', async () => {
    const { call } = setup();
    await call('POST', '/api/transactions', { amount: 1, description: 'Taxi', occurredOn: '2026-12-02' });
    await call('POST', '/api/transactions', { amount: 2, description: 'Bread', occurredOn: '2026-11-30' });
    expect((await call('GET', '/api/transactions?month=2026-12')).data.map((t: { description: string }) => t.description)).toEqual(['Taxi']);
    expect((await call('GET', '/api/transactions?month=2026-11&search=bre')).data).toHaveLength(1);
  });

  it('compares spending with last month', async () => {
    const { call } = setup();
    await call('POST', '/api/transactions', { amount: 400000, occurredOn: '2026-11-10' });
    await call('POST', '/api/transactions', { amount: 300000, occurredOn: '2026-12-10' });
    expect((await call('GET', '/api/overview?month=2026-12')).data).toMatchObject({ expense: 300000, lastMonthExpense: 400000 });
  });
});

describe('privacy between users', () => {
  it('hides and protects every row from other users', async () => {
    const { call, account, category } = setup();
    const mine = (await call('POST', '/api/transactions', { amount: 30000, description: 'Mine' })).data;
    const other = 9;
    expect((await call('GET', '/api/transactions?month=2026-12', undefined, other)).data).toEqual([]);
    expect((await call('GET', '/api/overview?month=2026-12', undefined, other)).data.expense).toBe(0);
    for (const [method, path, body] of [
      ['PATCH', `/api/transactions/${mine.id}`, { amount: 1 }],
      ['DELETE', `/api/transactions/${mine.id}`, undefined],
      ['POST', `/api/transactions/${mine.id}/restore`, undefined],
      ['PATCH', `/api/accounts/${(await account('Cash')).id}`, { name: 'Taken' }],
      ['PATCH', `/api/categories/${(await category('Food')).id}`, { name: 'Taken' }],
    ] as const) expect((await call(method, path, body, other)).status, `${method} ${path}`).toBe(404);
    expect((await call('POST', '/api/transactions', { amount: 5, accountId: (await account('Cash')).id }, other)).status).toBe(400);
    expect((await call('GET', '/api/overview?month=2026-12')).data.expense).toBe(30000);
  });

  it('erases only the caller\u2019s data', async () => {
    const { call, store } = setup();
    await call('POST', '/api/transactions', { amount: 30000 });
    await call('POST', '/api/transactions', { amount: 10 }, 9);
    expect((await call('DELETE', '/api/me')).status).toBe(204);
    expect(await store.getUser(42)).toBeNull();
    expect(await store.ledger(42).countTransactions()).toBe(0);
    expect(await store.ledger(9).countTransactions()).toBe(1);
    expect((await call('GET', '/api/me')).data.user.onboarded).toBe(false);
  });
});

describe('limits', () => {
  it('caps accounts, categories and new entries per day', async () => {
    const { call } = setup();
    for (let i = 5; i < LIMITS.accounts; i++) expect((await call('POST', '/api/accounts', { name: `A${i}`, currency: 'UZS', kind: 'spending' })).status).toBe(201);
    expect((await call('POST', '/api/accounts', { name: 'One too many', currency: 'UZS', kind: 'spending' })).status).toBe(429);
    for (let i = 15; i < LIMITS.categories; i++) expect((await call('POST', '/api/categories', { name: `C${i}`, type: 'expense' })).status).toBe(201);
    expect((await call('POST', '/api/categories', { name: 'One too many', type: 'expense' })).status).toBe(429);
    for (let i = 0; i < LIMITS.entriesPerDay; i++) await call('POST', '/api/transactions', { amount: 1 });
    const res = await call('POST', '/api/transactions', { amount: 1 });
    expect(res.status).toBe(429);
    expect(res.data.error).toMatch(/limit/i);
  }, 30_000); // about 560 signed calls; slow machines need more than the default 5 s

  it('says so when a name is already taken', async () => {
    const { call } = setup();
    expect((await call('POST', '/api/accounts', { name: 'Cash', currency: 'UZS', kind: 'spending' })).status).toBe(409);
  });
});

describe('language', () => {
  it('saves the chosen language and names a new user\u2019s starter books in it', async () => {
    const { call, account, category } = setup();
    expect((await call('GET', '/api/me')).data.user.language).toBeNull();
    const res = await call('PATCH', '/api/me', { language: 'ru' });
    expect(res.data.user.language).toBe('ru');
    expect(await account('Наличные')).toBeTruthy();
    expect(await category('Еда')).toMatchObject({ type: 'expense', icon: 'food' });
    expect(await account('Cash')).toBeUndefined();
    await call('PATCH', '/api/me', { language: 'uz' });
    expect(await account('Naqd pul')).toBeTruthy();
    expect(await category('Oziq-ovqat')).toBeTruthy();
  });

  it('renames starter names later too, but never a name the user typed', async () => {
    const { call, account } = setup();
    const cash = await account('Cash');
    await call('POST', '/api/me/onboard', { balances: [{ accountId: cash.id, amount: 1 }] });
    const card = await account('Card');
    await call('PATCH', `/api/accounts/${card.id}`, { name: 'Humo' });
    await call('PATCH', '/api/me', { language: 'ru' });
    expect(await account('Наличные')).toMatchObject({ openingBalance: 1 });
    expect(await account('Humo')).toBeTruthy();
    expect((await call('GET', '/api/me')).data.user.language).toBe('ru');
  });

  it('refuses an unknown language', async () => {
    const { call } = setup();
    expect((await call('PATCH', '/api/me', { language: 'de' })).status).toBe(400);
  });
});

describe('boot', () => {
  it('returns the user, accounts, categories and this month in one call', async () => {
    const { call } = setup();
    const res = await call('GET', '/api/boot');
    expect(res.status).toBe(200);
    expect(res.data.user.firstName).toBe('Aziza');
    expect(res.data.accounts.length).toBe(5);
    expect(res.data.accounts[0].account.name).toBeTruthy();
    expect(res.data.categories.length).toBe(15);
    expect(res.data.overview.month).toBe(TODAY.slice(0, 7));
    expect(res.data.overview.byCategory).toEqual([]);
  });
});

describe('deleting an account', () => {
  it('removes it and its entries, moves "chosen first" to another account, and counts entries per account', async () => {
    const { call, account } = setup();
    const cash = await account('Cash');
    await call('POST', '/api/transactions', { amount: 5000, accountId: cash.id });
    const before = (await call('GET', '/api/accounts')).data;
    expect(before.find((b: { account: { name: string } }) => b.account.name === 'Cash').entries).toBe(1);
    expect((await call('DELETE', `/api/accounts/${cash.id}`)).status).toBe(204);
    const after = (await call('GET', '/api/accounts')).data;
    expect(after.map((b: { account: { name: string } }) => b.account.name)).not.toContain('Cash');
    expect(after.filter((b: { account: { isDefault: boolean } }) => b.account.isDefault)).toHaveLength(1);
    expect((await call('GET', '/api/transactions')).data).toEqual([]);
    expect((await call('DELETE', `/api/accounts/${cash.id}`)).status).toBe(404);
  });
});

describe('repeating entries', () => {
  const monthly = (accountId: string, startOn: string) => ({ type: 'expense', amount: 50000, accountId, categoryId: null, description: 'Netflix', every: 'month', startOn });

  it('adds every missed date at once, then each new one when the app opens', async () => {
    const { call, account, setToday } = setup();
    const cash = await account('Cash');
    const res = await call('POST', '/api/recurring', monthly(cash.id, '2026-10-25'));
    expect(res.status).toBe(201);
    expect(res.data.rule).toMatchObject({ nextOn: '2027-01-25', every: 'month' });
    expect(res.data.entries.map((t: { occurredOn: string }) => t.occurredOn)).toEqual(['2026-10-25', '2026-11-25', '2026-12-25']);
    setToday('2027-01-26');
    await call('GET', '/api/boot');
    await call('GET', '/api/boot');
    const jan = (await call('GET', '/api/transactions?month=2027-01')).data;
    expect(jan).toHaveLength(1);
    expect(jan[0]).toMatchObject({ description: 'Netflix', amount: 50000, occurredOn: '2027-01-25' });
    expect((await call('GET', '/api/recurring')).data[0].nextOn).toBe('2027-02-25');
  });

  it('changes later entries only, and stopping keeps the ones already made', async () => {
    const { call, account, setToday } = setup();
    const cash = await account('Cash');
    const { rule } = (await call('POST', '/api/recurring', monthly(cash.id, '2026-12-25'))).data;
    expect((await call('PATCH', `/api/recurring/${rule.id}`, { amount: 60000 })).data.amount).toBe(60000);
    setToday('2027-01-25');
    await call('GET', '/api/boot');
    const all = (await call('GET', '/api/transactions')).data.map((t: { amount: number }) => t.amount);
    expect(all.sort()).toEqual([50000, 60000]);
    expect((await call('DELETE', `/api/recurring/${rule.id}`)).status).toBe(204);
    expect((await call('GET', '/api/recurring')).data).toEqual([]);
    expect((await call('GET', '/api/transactions')).data).toHaveLength(2);
  });

  it('refuses transfers, unknown steps and other people\u2019s rules', async () => {
    const { call, account } = setup();
    const cash = await account('Cash');
    expect((await call('POST', '/api/recurring', { ...monthly(cash.id, TODAY), every: 'day' })).status).toBe(400);
    expect((await call('POST', '/api/recurring', { ...monthly(cash.id, TODAY), type: 'transfer' })).status).toBe(400);
    expect((await call('POST', '/api/recurring', { ...monthly(cash.id, '2027-05-01') })).status).toBe(400);
    const { rule } = (await call('POST', '/api/recurring', monthly(cash.id, TODAY))).data;
    expect((await call('DELETE', `/api/recurring/${rule.id}`, undefined, 99)).status).toBe(404);
  });
});

describe('name', () => {
  it('fills in or updates the name from Telegram on each visit', async () => {
    const { store, call } = setup();
    await store.createUser({ id: 42, firstName: '' }, [], []);
    expect((await call('GET', '/api/me')).data.user.firstName).toBe('Aziza');
    expect((await call('GET', '/api/me', undefined, 42, 'Aziza R.')).data.user.firstName).toBe('Aziza R.');
    expect((await call('GET', '/api/me', undefined, 42, '')).data.user.firstName).toBe('Aziza R.');
  });
});
