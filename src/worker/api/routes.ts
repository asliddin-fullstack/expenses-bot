import type { Account, Category, Currency, Transaction } from '../../shared/types';
import { accountBalances, monthStats, totals } from '../balances';
import type { Repo } from '../db/repo';
import { verifyInitData } from '../telegram/init-data';

export interface ApiDeps {
  repo: Repo;
  botToken: string;
  ownerId: number;
  channelId: number;
  rate: (d: string) => Promise<number>;
  today: () => string;
  /** Dev only (DEV_FAKE_USER): skip the Telegram check. */
  devFakeUser?: boolean;
}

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

function pick<T extends object>(body: Body, rules: Record<string, (v: any) => boolean>): Partial<T> {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'body must be a JSON object');
  const out: Body = {};
  for (const [key, ok] of Object.entries(rules)) {
    if (!(key in body)) continue;
    if (!ok(body[key])) throw new HttpError(400, `invalid ${key}`);
    out[key] = typeof body[key] === 'string' ? body[key].trim() : body[key];
  }
  return out as Partial<T>;
}

const isStr = (v: any) => typeof v === 'string' && v.trim().length > 0 && v.length <= 200;
const isNum = (v: any) => typeof v === 'number' && Number.isFinite(v);
const isPos = (v: any) => isNum(v) && v > 0;
const orNull = (f: (v: any) => boolean) => (v: any) => v === null || f(v);
const isBool = (v: any) => typeof v === 'boolean';
const isCur = (v: any) => CURRENCIES.includes(v);

const TX_RULES = {
  type: (v: any) => ['expense', 'income', 'transfer'].includes(v),
  amount: orNull(isPos),
  currency: isCur,
  accountId: isStr,
  toAccountId: orNull(isStr),
  toAmount: orNull(isPos),
  toCurrency: orNull(isCur),
  categoryId: orNull(isStr),
  description: (v: any) => typeof v === 'string' && v.length <= 200,
  occurredOn: (v: any) => typeof v === 'string' && DATE.test(v),
};
const ACCOUNT_RULES = {
  name: isStr,
  currency: isCur,
  kind: (v: any) => ['spending', 'savings', 'investment'].includes(v),
  openingBalance: isNum,
  openingDate: (v: any) => typeof v === 'string' && DATE.test(v),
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

/** Validates a patch against base and fills in everything derived: currencies, rate, UZS value, status. */
async function settle(deps: ApiDeps, base: Omit<Transaction, 'id' | 'createdAt'>, body: Body) {
  const patch = pick<Transaction>(body, TX_RULES);
  const accounts = await deps.repo.listAccounts();
  const categories = await deps.repo.listCategories();
  for (const key of ['accountId', 'toAccountId'] as const) if (patch[key] && !accounts.some((a) => a.id === patch[key])) throw new HttpError(400, `invalid ${key}`);
  if (patch.categoryId && !categories.some((c) => c.id === patch.categoryId)) throw new HttpError(400, 'invalid categoryId');
  const next = { ...base, ...patch };
  if (!accounts.some((a) => a.id === next.accountId)) throw new HttpError(400, 'invalid accountId');
  if (next.type === 'transfer') next.categoryId = null;
  else Object.assign(next, { toAccountId: null, toAmount: null, toCurrency: null });
  // Arriving money is kept in the destination account's own currency.
  if (next.toAccountId) next.toCurrency = accounts.find((a) => a.id === next.toAccountId)!.currency;
  const round = (n: number | null, c: Currency | null) => (n === null ? null : c === 'USD' ? Math.round(n * 100) / 100 : Math.round(n));
  next.amount = round(next.amount, next.currency);
  next.toAmount = round(next.toAmount, next.toCurrency);
  const accountCurrency = accounts.find((a) => a.id === next.accountId)!.currency;
  const usdInvolved = [next.currency, accountCurrency, next.toCurrency].includes('USD');
  next.rate = next.amount !== null && usdInvolved ? await deps.rate(next.occurredOn) : null;
  next.amountUzs = next.amount === null ? null : next.currency === 'USD' ? Math.round(next.amount * next.rate!) : next.amount;
  const complete = next.amount !== null && (next.type !== 'transfer' || (next.toAccountId !== null && next.toAmount !== null));
  next.status = complete ? 'saved' : next.imported ? 'review' : 'pending';
  return { ...next, manuallyEdited: true };
}

async function patchTransaction(deps: ApiDeps, id: string, body: Body): Promise<Transaction> {
  const tx = await deps.repo.getTransaction(id);
  if (!tx || tx.deletedAt) throw new HttpError(404, 'not found');
  const { id: _id, createdAt: _c, ...base } = tx;
  return deps.repo.updateTransaction(id, await settle(deps, base, body));
}

/** An entry typed into the Mini App: no channel post behind it, and it must have an amount. */
async function createTransaction(deps: ApiDeps, body: Body): Promise<Transaction> {
  if (!body || typeof body !== 'object' || !isPos(body.amount)) throw new HttpError(400, 'invalid amount');
  const accounts = await deps.repo.listAccounts();
  const account = accounts.find((a) => a.isDefault) ?? accounts[0];
  const base: Omit<Transaction, 'id' | 'createdAt'> = {
    postId: null, type: 'expense', amount: null, currency: account.currency, amountUzs: null, rate: null,
    accountId: account.id, toAccountId: null, toAmount: null, toCurrency: null, categoryId: null,
    description: '', occurredOn: deps.today(), status: 'pending', manuallyEdited: true, deletedAt: null,
    imported: false, questionMessageId: null,
  };
  const { deletedAt: _d, ...fields } = await settle(deps, base, body);
  const [created] = await deps.repo.insertTransactions([fields]);
  return created;
}

async function route(req: Request, deps: ApiDeps): Promise<Response> {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\//, '').split('/').filter(Boolean);
  const [resource, id] = parts;
  const method = req.method;
  const body = async () => (await req.json().catch(() => null)) as Body;

  if (resource === 'overview' && method === 'GET' && !id) {
    const month = url.searchParams.get('month') ?? deps.today().slice(0, 7);
    if (!MONTH.test(month)) throw new HttpError(400, 'invalid month');
    const [accounts, categories, all] = [await deps.repo.listAccounts(), await deps.repo.listCategories(), await deps.repo.listTransactions({})];
    const stats = monthStats(all, accounts, month);
    const { available, netWorth } = totals(accountBalances(accounts, all), await deps.rate(deps.today()));
    const byCategory = stats.byCategory.map((c) => {
      const cat = categories.find((x) => x.id === c.categoryId);
      return { categoryId: c.categoryId, name: cat?.name ?? 'Other', icon: cat?.icon ?? 'other', amountUzs: c.amountUzs };
    });
    const needsAttention = all.filter((t) => t.status !== 'saved');
    return json({ month, available, netWorth, income: stats.income, expense: stats.expense, toSavings: stats.toSavings, byCategory, needsAttention });
  }

  if (resource === 'transactions') {
    if (method === 'GET' && !id) {
      const month = url.searchParams.get('month');
      if (month && !MONTH.test(month)) throw new HttpError(400, 'invalid month');
      const type = url.searchParams.get('type');
      const list = await deps.repo.listTransactions({
        from: month ? `${month}-01` : undefined,
        to: month ? lastDay(month) : undefined,
        search: url.searchParams.get('search') || undefined,
        type: type === 'expense' || type === 'income' || type === 'transfer' ? type : undefined,
        categoryId: url.searchParams.get('categoryId') || undefined,
      });
      const channel = String(deps.channelId).replace(/^-100/, '');
      const postIds = [...new Set(list.map((t) => t.postId).filter((id): id is string => !!id))];
      const links = new Map((await deps.repo.getPosts(postIds)).map((p) => [p.id, p.source === 'channel' ? `https://t.me/c/${channel}/${p.messageId}` : null]));
      return json(list.map((t) => ({ ...t, postLink: (t.postId && links.get(t.postId)) || null })));
    }
    if (method === 'POST' && !id) return json(await createTransaction(deps, await body()), 201);
    if (method === 'PATCH' && id) return json(await patchTransaction(deps, id, await body()));
    if (method === 'DELETE' && id) {
      const tx = await deps.repo.getTransaction(id);
      if (!tx || tx.deletedAt) throw new HttpError(404, 'not found');
      await deps.repo.updateTransaction(id, { manuallyEdited: true });
      await deps.repo.softDeleteTransactions([id]);
      return new Response(null, { status: 204 });
    }
  }

  if (resource === 'accounts') {
    if (method === 'GET' && !id) return json(accountBalances(await deps.repo.listAccounts(), await deps.repo.listTransactions({})));
    if (method === 'POST' && !id) {
      const fields = pick<Account>(await body(), ACCOUNT_RULES);
      if (!fields.name || !fields.currency || !fields.kind) throw new HttpError(400, 'name, currency and kind are required');
      const created = await deps.repo.saveAccount({ openingBalance: 0, openingDate: deps.today(), isDefault: false, hidden: false, currentValue: null, ...fields } as Omit<Account, 'id'>);
      return json(created, 201);
    }
    if (method === 'PATCH' && id) {
      const existing = (await deps.repo.listAccounts()).find((a) => a.id === id);
      if (!existing) throw new HttpError(404, 'not found');
      return json(await deps.repo.saveAccount({ ...existing, ...pick<Account>(await body(), ACCOUNT_RULES), id }));
    }
  }

  if (resource === 'categories') {
    if (method === 'GET' && !id) return json(await deps.repo.listCategories());
    if (method === 'POST' && !id) {
      const fields = pick<Category>(await body(), CATEGORY_RULES);
      if (!fields.name || !fields.type) throw new HttpError(400, 'name and type are required');
      const created = await deps.repo.saveCategory({ icon: 'other', hidden: false, sort: 50, ...fields } as Omit<Category, 'id'>);
      return json(created, 201);
    }
    if (method === 'PATCH' && id) {
      const existing = (await deps.repo.listCategories()).find((c) => c.id === id);
      if (!existing) throw new HttpError(404, 'not found');
      return json(await deps.repo.saveCategory({ ...existing, ...pick<Category>(await body(), CATEGORY_RULES), id }));
    }
  }

  throw new HttpError(404, 'not found');
}

export async function handleApi(req: Request, deps: ApiDeps): Promise<Response> {
  try {
    if (!deps.devFakeUser) {
      const header = req.headers.get('Authorization') ?? '';
      const user = header.startsWith('tma ') ? await verifyInitData(header.slice(4), deps.botToken) : null;
      if (!user) return json({ error: 'unauthorized' }, 401);
      if (user.userId !== deps.ownerId) return json({ error: 'forbidden' }, 403);
    }
    return await route(req, deps);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error('api', e);
    return json({ error: 'server error' }, 500);
  }
}
