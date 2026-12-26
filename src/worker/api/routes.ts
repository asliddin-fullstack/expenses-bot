import { LANGUAGES, type Account, type Category, type Currency, type Language, type Recurring, type Transaction, type TxType } from '../../shared/types';
import { dueDates, EVERY, nextAfter } from '../../shared/recurring';
import { accountBalances, monthStats, totals } from '../balances';
import type { Ledger, NewTransaction, Store } from '../db/repo';
import { SEED_ACCOUNTS, SEED_CATEGORIES, starterName } from '../db/seed';
import { verifyInitData } from '../telegram/init-data';

export interface ApiDeps {
  store: Store;
  botToken: string;
  rate: (d: string) => Promise<number>;
  today: () => string;
  /** Dev only (DEV_FAKE_USER): skip the Telegram check and act as this user. */
  devUser?: { userId: number; firstName: string };
}

/** Per-user ceilings, so one person cannot use up the free database plan for everyone. */
export const LIMITS = { accounts: 20, categories: 60, entriesPerDay: 500, entries: 50_000, recurring: 50 };

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const CURRENCIES: Currency[] = ['UZS', 'USD'];

/* eslint-disable @typescript-eslint/no-explicit-any -- request bodies are validated field by field */
type Body = Record<string, any>;

function lastDay(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}
function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}

function pick<T extends object>(body: Body, rules: Record<string, (v: any) => boolean>): Partial<T> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'body must be a JSON object');
  const out: Body = {};
  for (const [key, ok] of Object.entries(rules)) {
    if (!(key in body)) continue;
    if (!ok(body[key])) throw new HttpError(400, `invalid ${key}`);
    out[key] = typeof body[key] === 'string' ? body[key].trim() : body[key];
  }
  return out as Partial<T>;
}

const isStr = (v: any) => typeof v === 'string' && v.trim().length > 0 && v.length <= 60;
const isNum = (v: any) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e13;
const isPos = (v: any) => isNum(v) && v > 0;
const orNull = (f: (v: any) => boolean) => (v: any) => v === null || f(v);
const isBool = (v: any) => typeof v === 'boolean';
const isDate = (v: any) => typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(v));

const TX_RULES = {
  type: (v: any) => ['expense', 'income', 'transfer'].includes(v),
  amount: isPos,
  accountId: isStr,
  toAccountId: orNull(isStr),
  toAmount: orNull(isPos),
  categoryId: orNull(isStr),
  description: (v: any) => typeof v === 'string' && v.length <= 200,
  occurredOn: isDate,
};
const ACCOUNT_RULES = {
  name: isStr,
  currency: (v: any) => CURRENCIES.includes(v),
  kind: (v: any) => ['spending', 'savings', 'investment'].includes(v),
  openingBalance: isNum,
  openingDate: isDate,
  isDefault: isBool,
  hidden: isBool,
  currentValue: orNull(isNum),
};
const CATEGORY_RULES = {
  name: isStr,
  type: (v: any) => ['expense', 'income'].includes(v),
  icon: isStr,
  hidden: isBool,
  sort: isNum,
};

const RECURRING_RULES = {
  type: (v: any) => ['expense', 'income'].includes(v),
  amount: isPos,
  accountId: isStr,
  categoryId: orNull(isStr),
  description: (v: any) => typeof v === 'string' && v.length <= 200,
  every: (v: any) => EVERY.includes(v),
};

const round = (n: number, c: Currency) => (c === 'USD' ? Math.round(n * 100) / 100 : Math.round(n));

interface Ctx {
  deps: ApiDeps;
  ledger: Ledger;
  userId: number;
}

/**
 * Validates an entry against base and fills in everything derived. The entry is always in its
 * account's currency; a transfer's received amount is the sent amount, or converted at the day's rate.
 */
async function settle({ deps, ledger }: Ctx, base: NewTransaction, body: Body): Promise<NewTransaction> {
  const patch = pick<Transaction>(body, TX_RULES);
  const [accounts, categories] = [await ledger.listAccounts(), await ledger.listCategories()];
  const next: NewTransaction = { ...base, ...patch };
  const from = accounts.find((a) => a.id === next.accountId);
  if (!from) throw new HttpError(400, 'invalid accountId');
  next.currency = from.currency;
  next.amount = round(next.amount, next.currency);
  if (!(next.amount > 0)) throw new HttpError(400, 'invalid amount');
  const rateNeeded = (to?: Account) => next.currency === 'USD' || to?.currency === 'USD';

  if (next.type === 'transfer') {
    const to = accounts.find((a) => a.id === next.toAccountId);
    if (!to || to.id === from.id) throw new HttpError(400, 'invalid toAccountId');
    next.categoryId = null;
    next.toCurrency = to.currency;
    next.rate = rateNeeded(to) ? await deps.rate(next.occurredOn) : null;
    // A changed sent amount or destination recomputes the received amount unless one is given.
    const keepTo = 'toAmount' in patch || (base.toAccountId === to.id && base.amount === next.amount && base.toAmount !== null);
    if (!keepTo || next.toAmount === null) {
      next.toAmount = from.currency === to.currency ? next.amount : from.currency === 'UZS' ? next.amount / next.rate! : next.amount * next.rate!;
    }
    next.toAmount = round(next.toAmount, to.currency);
  } else {
    Object.assign(next, { toAccountId: null, toAmount: null, toCurrency: null });
    const cat = categories.find((c) => c.id === next.categoryId);
    if (next.categoryId && (!cat || cat.type !== next.type)) throw new HttpError(400, 'invalid categoryId');
    next.rate = rateNeeded() ? await deps.rate(next.occurredOn) : null;
  }
  next.amountUzs = next.currency === 'USD' ? Math.round(next.amount * next.rate!) : next.amount;
  return next;
}

/** The entry a repeating rule makes on one date, checked and filled in like a new entry. */
function fromRule(ctx: Ctx, r: Omit<Recurring, 'id'>, occurredOn: string): Promise<NewTransaction> {
  const base: NewTransaction = {
    type: r.type, amount: r.amount, currency: 'UZS', amountUzs: 0, rate: null, accountId: r.accountId,
    toAccountId: null, toAmount: null, toCurrency: null, categoryId: r.categoryId, description: r.description, occurredOn,
  };
  return settle(ctx, base, {});
}

/** Turns every due date of every rule into an entry. Moves the rule on first, so a second
 *  request arriving at the same time finds nothing due instead of adding the entries twice. */
async function runDue(ctx: Ctx, only?: Recurring): Promise<Transaction[]> {
  const today = ctx.deps.today();
  const rules = only ? [only] : (await ctx.ledger.listRecurring()).filter((r) => r.nextOn <= today);
  const made: Transaction[] = [];
  for (const r of rules) {
    const { dates, next } = dueDates(r.startOn, r.nextOn, r.every, today);
    if (!dates.length) continue;
    await ctx.ledger.saveRecurring({ ...r, nextOn: next });
    for (const d of dates) {
      try {
        made.push(await ctx.ledger.insertTransaction(await fromRule(ctx, r, d)));
      } catch (e) {
        console.error('recurring', r.id, e);
      }
    }
  }
  return made;
}

async function existingTx(ledger: Ledger, id: string): Promise<Transaction> {
  const tx = await ledger.getTransaction(id);
  if (!tx) throw new HttpError(404, 'not found');
  return tx;
}

async function createTransaction(ctx: Ctx, body: Body): Promise<Transaction> {
  const { ledger, deps } = ctx;
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  if ((await ledger.countCreatedSince(dayAgo)) >= LIMITS.entriesPerDay) throw new HttpError(429, `Daily limit of ${LIMITS.entriesPerDay} new entries reached. Try again tomorrow.`);
  if ((await ledger.countTransactions()) >= LIMITS.entries) throw new HttpError(429, `Limit of ${LIMITS.entries} entries reached.`);
  if (!body || typeof body !== 'object' || !isPos(body.amount)) throw new HttpError(400, 'invalid amount');
  const accounts = await ledger.listAccounts();
  const account = accounts.find((a) => a.isDefault && !a.hidden) ?? accounts.find((a) => !a.hidden) ?? accounts[0];
  if (!account) throw new HttpError(400, 'add an account first');
  const base: NewTransaction = {
    type: 'expense', amount: 0, currency: account.currency, amountUzs: 0, rate: null, accountId: account.id,
    toAccountId: null, toAmount: null, toCurrency: null, categoryId: null, description: '', occurredOn: deps.today(),
  };
  return ledger.insertTransaction(await settle(ctx, base, body));
}

/** Turns a duplicate-name failure from either store into a 409. */
async function saving<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    if (/exists|UNIQUE/i.test(msg)) throw new HttpError(409, 'That name is already taken.');
    if (/not found/i.test(msg)) throw new HttpError(404, 'not found');
    throw e;
  }
}

async function route(req: Request, ctx: Ctx): Promise<Response> {
  const { deps, ledger, userId } = ctx;
  const url = new URL(req.url);
  const [resource, id, action] = url.pathname.replace(/^\/api\//, '').split('/').filter(Boolean);
  const method = req.method;
  const body = async () => (await req.json().catch(() => null)) as Body;

  // Everything the app needs to open, in one round trip: slow mobile links pay for every request.
  if (resource === 'boot' && method === 'GET' && !id) {
    await runDue(ctx);
    const get = async (path: string) => (await route(new Request(new URL(path, url)), ctx)).json();
    const [me, accounts, categories, overview] = await Promise.all([get('/api/me'), get('/api/accounts'), get('/api/categories'), get('/api/overview')]);
    return json({ user: (me as { user: unknown }).user, accounts, categories, overview });
  }

  if (resource === 'recurring') {
    if (method === 'GET' && !id) return json(await ledger.listRecurring());
    if (method === 'POST' && !id) {
      const b = await body();
      const fields = pick<Recurring>(b, RECURRING_RULES);
      const startOn = b?.startOn;
      if (!fields.type || !fields.amount || !fields.accountId || !fields.every) throw new HttpError(400, 'type, amount, accountId and every are required');
      if (!isDate(startOn) || startOn > deps.today()) throw new HttpError(400, 'invalid startOn');
      if ((await ledger.listRecurring()).length >= LIMITS.recurring) throw new HttpError(429, `Limit of ${LIMITS.recurring} repeating entries reached.`);
      const draft = { categoryId: null, description: '', ...fields, startOn, nextOn: startOn } as Omit<Recurring, 'id'>;
      const checked = await fromRule(ctx, draft, startOn);
      const rule = await ledger.saveRecurring({ ...draft, amount: checked.amount, categoryId: checked.categoryId });
      const entries = await runDue(ctx, rule);
      return json({ rule: (await ledger.listRecurring()).find((r) => r.id === rule.id), entries }, 201);
    }
    const existing = id ? (await ledger.listRecurring()).find((r) => r.id === id) : undefined;
    if (id && !existing) throw new HttpError(404, 'not found');
    if (method === 'PATCH' && existing) {
      const fields = pick<Recurring>(await body(), RECURRING_RULES);
      const next = { ...existing, ...fields };
      // A new step starts counting from the next date after today.
      if (fields.every && fields.every !== existing.every) next.nextOn = nextAfter(existing.startOn, next.every, deps.today());
      const checked = await fromRule(ctx, next, deps.today());
      return json(await ledger.saveRecurring({ ...next, amount: checked.amount, categoryId: checked.categoryId }));
    }
    if (method === 'DELETE' && existing) {
      await ledger.deleteRecurring(existing.id);
      return new Response(null, { status: 204 });
    }
  }

  if (resource === 'me') {
    if (method === 'GET' && !id) return json({ user: await deps.store.getUser(userId) });
    if (method === 'POST' && id === 'onboard') {
      const b = await body();
      const balances = Array.isArray(b?.balances) ? b.balances : null;
      if (!balances || balances.length > LIMITS.accounts) throw new HttpError(400, 'invalid balances');
      const accounts = await ledger.listAccounts();
      for (const item of balances) if (!accounts.some((a) => a.id === item?.accountId) || !isNum(item?.amount)) throw new HttpError(400, 'invalid balances');
      for (const item of balances) {
        const a = accounts.find((x) => x.id === item.accountId)!;
        await ledger.saveAccount({ ...a, openingBalance: round(item.amount, a.currency), openingDate: deps.today() });
      }
      return json({ user: await deps.store.updateUser(userId, { onboarded: true }) });
    }
    if (method === 'PATCH' && !id) {
      const b = await body();
      const language = b?.language;
      if (!LANGUAGES.includes(language as Language)) throw new HttpError(400, 'invalid language');
      // Starter names the user never changed follow the language; names they typed stay as they are.
      {
        for (const a of await ledger.listAccounts()) {
          const name = starterName('accounts', a.name, language as Language);
          if (name && name !== a.name) await ledger.saveAccount({ ...a, name });
        }
        for (const c of await ledger.listCategories()) {
          const name = starterName('categories', c.name, language as Language);
          if (name && name !== c.name) await ledger.saveCategory({ ...c, name });
        }
      }
      return json({ user: await deps.store.updateUser(userId, { language: language as Language }) });
    }
    if (method === 'DELETE' && !id) {
      await deps.store.eraseUser(userId);
      return new Response(null, { status: 204 });
    }
  }

  if (resource === 'overview' && method === 'GET' && !id) {
    const month = url.searchParams.get('month') ?? deps.today().slice(0, 7);
    if (!MONTH.test(month)) throw new HttpError(400, 'invalid month');
    const [accounts, categories, all, rate] = await Promise.all([ledger.listAccounts(), ledger.listCategories(), ledger.listTransactions({}), deps.rate(deps.today())]);
    const stats = monthStats(all, accounts, month);
    const last = monthStats(all, accounts, prevMonth(month));
    const { available, netWorth } = totals(accountBalances(accounts, all), rate);
    const byCategory = stats.byCategory.map((c) => {
      const cat = categories.find((x) => x.id === c.categoryId);
      return { categoryId: c.categoryId, name: cat?.name ?? 'Other', icon: cat?.icon ?? 'other', amountUzs: c.amountUzs };
    });
    const recent = all.filter((t) => t.occurredOn.startsWith(month)).slice(0, 5);
    return json({ month, available, netWorth, income: stats.income, expense: stats.expense, toSavings: stats.toSavings, lastMonthExpense: last.expense, byCategory, recent });
  }

  if (resource === 'rate' && method === 'GET' && !id) {
    const date = url.searchParams.get('date') ?? deps.today();
    if (!isDate(date)) throw new HttpError(400, 'invalid date');
    return json({ date, usdUzs: await deps.rate(date) });
  }

  if (resource === 'transactions') {
    if (method === 'GET' && !id) {
      const month = url.searchParams.get('month');
      if (month && !MONTH.test(month)) throw new HttpError(400, 'invalid month');
      const type = url.searchParams.get('type') as TxType | null;
      return json(
        await ledger.listTransactions({
          from: month ? `${month}-01` : undefined,
          to: month ? lastDay(month) : undefined,
          search: url.searchParams.get('search')?.slice(0, 100) || undefined,
          type: type === 'expense' || type === 'income' || type === 'transfer' ? type : undefined,
          categoryId: url.searchParams.get('categoryId') || undefined,
        }),
      );
    }
    if (method === 'POST' && !id) return json(await createTransaction(ctx, await body()), 201);
    if (method === 'PATCH' && id && !action) {
      const tx = await existingTx(ledger, id);
      if (tx.deletedAt) throw new HttpError(404, 'not found');
      const { id: _i, createdAt: _c, deletedAt: _d, ...base } = tx;
      return json(await ledger.updateTransaction(id, await settle(ctx, base, await body())));
    }
    if (method === 'DELETE' && id && !action) {
      await existingTx(ledger, id);
      await ledger.setDeleted(id, true);
      return new Response(null, { status: 204 });
    }
    if (method === 'POST' && id && action === 'restore') {
      await existingTx(ledger, id);
      await ledger.setDeleted(id, false);
      return json(await ledger.getTransaction(id));
    }
  }

  if (resource === 'accounts') {
    if (method === 'GET' && !id) return json(accountBalances(await ledger.listAccounts(), await ledger.listTransactions({})));
    if (method === 'POST' && !id) {
      const fields = pick<Account>(await body(), ACCOUNT_RULES);
      if (!fields.name || !fields.currency || !fields.kind) throw new HttpError(400, 'name, currency and kind are required');
      if ((await ledger.listAccounts()).length >= LIMITS.accounts) throw new HttpError(429, `Limit of ${LIMITS.accounts} accounts reached.`);
      const created = await saving(() => ledger.saveAccount({ openingBalance: 0, openingDate: deps.today(), isDefault: false, hidden: false, currentValue: null, ...fields } as Omit<Account, 'id'>));
      return json(created, 201);
    }
    if (method === 'PATCH' && id) {
      const existing = (await ledger.listAccounts()).find((a) => a.id === id);
      if (!existing) throw new HttpError(404, 'not found');
      const fields = pick<Account>(await body(), ACCOUNT_RULES);
      return json(await saving(() => ledger.saveAccount({ ...existing, ...fields, id })));
    }
    if (method === 'DELETE' && id) {
      const existing = (await ledger.listAccounts()).find((a) => a.id === id);
      if (!existing) throw new HttpError(404, 'not found');
      await ledger.deleteAccount(id);
      // New entries start from the "chosen first" account, so another one takes that role.
      const [next] = await ledger.listAccounts();
      if (existing.isDefault && next) await ledger.saveAccount({ ...next, isDefault: true });
      return new Response(null, { status: 204 });
    }
  }

  if (resource === 'categories') {
    if (method === 'GET' && !id) return json(await ledger.listCategories());
    if (method === 'POST' && !id) {
      const fields = pick<Category>(await body(), CATEGORY_RULES);
      if (!fields.name || !fields.type) throw new HttpError(400, 'name and type are required');
      if ((await ledger.listCategories()).length >= LIMITS.categories) throw new HttpError(429, `Limit of ${LIMITS.categories} categories reached.`);
      const created = await saving(() => ledger.saveCategory({ icon: 'other', hidden: false, sort: 50, ...fields } as Omit<Category, 'id'>));
      return json(created, 201);
    }
    if (method === 'PATCH' && id) {
      const existing = (await ledger.listCategories()).find((c) => c.id === id);
      if (!existing) throw new HttpError(404, 'not found');
      const fields = pick<Category>(await body(), CATEGORY_RULES);
      return json(await saving(() => ledger.saveCategory({ ...existing, ...fields, id })));
    }
  }

  throw new HttpError(404, 'not found');
}

export async function handleApi(req: Request, deps: ApiDeps): Promise<Response> {
  try {
    let user = deps.devUser ?? null;
    if (!user) {
      const header = req.headers.get('Authorization') ?? '';
      user = header.startsWith('tma ') ? await verifyInitData(header.slice(4), deps.botToken) : null;
    }
    if (!user) return json({ error: 'unauthorized' }, 401);
    // Every verified Telegram user has books; the first call creates them.
    const known = await deps.store.getUser(user.userId);
    if (!known) await deps.store.createUser({ id: user.userId, firstName: user.firstName }, SEED_ACCOUNTS, SEED_CATEGORIES);
    // Telegram sends the current name every time: fill in a missing one and follow renames.
    else if (user.firstName && user.firstName !== known.firstName) await deps.store.updateUser(user.userId, { firstName: user.firstName });
    return await route(req, { deps, ledger: deps.store.ledger(user.userId), userId: user.userId });
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error('api', e);
    return json({ error: 'server error' }, 500);
  }
}
