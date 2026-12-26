import type { Account, Category, Currency, Language, Transaction, User, Recurring } from '../shared/types';
import type { AccountBalance } from '../worker/balances';
import { T } from './i18n';
import { webApp } from './telegram';

export interface Overview {
  month: string;
  available: number;
  netWorth: number;
  income: number;
  expense: number;
  toSavings: number;
  lastMonthExpense: number;
  byCategory: { categoryId: string; name: string; icon: string; amountUzs: number }[];
  recent: Transaction[];
}
export type EntryFields = Partial<Pick<Transaction, 'type' | 'amount' | 'accountId' | 'toAccountId' | 'toAmount' | 'categoryId' | 'description' | 'occurredOn'>>;

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { Authorization: `tma ${webApp?.initData ?? ''}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, T.noConnection);
  }
  if (res.status === 204) return undefined as T;
  if (!res.ok) throw new ApiError(res.status, errorMessage(res.status));
  return (await res.json()) as T;
}

/** What to tell the person when a call fails. The server's own text is English and meant for logs. */
export function errorMessage(status: number): string {
  if (status === 409) return T.errNameTaken;
  if (status === 429) return T.errLimit;
  if (status === 404) return T.errGone;
  if (status === 400) return T.errInvalid;
  return T.somethingWrong(status);
}

export const api = {
  me: () => request<{ user: User }>('GET', '/api/me'),
  boot: () => request<{ user: User; accounts: AccountBalance[]; categories: Category[]; overview: Overview }>('GET', '/api/boot'),
  onboard: (balances: { accountId: string; amount: number }[]) => request<{ user: User }>('POST', '/api/me/onboard', { balances }),
  setLanguage: (language: Language) => request<{ user: User }>('PATCH', '/api/me', { language }),
  eraseMe: () => request<void>('DELETE', '/api/me'),
  overview: (month: string) => request<Overview>('GET', `/api/overview?month=${month}`),
  rate: (date: string) => request<{ usdUzs: number }>('GET', `/api/rate?date=${date}`),
  entries: (q: { month: string; search?: string; type?: string; categoryId?: string }) => {
    const p = new URLSearchParams({ month: q.month });
    if (q.search) p.set('search', q.search);
    if (q.type) p.set('type', q.type);
    if (q.categoryId) p.set('categoryId', q.categoryId);
    return request<Transaction[]>('GET', `/api/transactions?${p}`);
  },
  createEntry: (fields: EntryFields) => request<Transaction>('POST', '/api/transactions', fields),
  updateEntry: (id: string, fields: EntryFields) => request<Transaction>('PATCH', `/api/transactions/${id}`, fields),
  deleteEntry: (id: string) => request<void>('DELETE', `/api/transactions/${id}`),
  restoreEntry: (id: string) => request<Transaction>('POST', `/api/transactions/${id}/restore`),
  accounts: () => request<AccountBalance[]>('GET', '/api/accounts'),
  createAccount: (a: Partial<Account>) => request<Account>('POST', '/api/accounts', a),
  updateAccount: (id: string, a: Partial<Account>) => request<Account>('PATCH', `/api/accounts/${id}`, a),
  deleteAccount: (id: string) => request<void>('DELETE', `/api/accounts/${id}`),
  recurring: () => request<Recurring[]>('GET', '/api/recurring'),
  createRecurring: (r: Omit<Recurring, 'id' | 'nextOn'>) => request<{ rule: Recurring; entries: Transaction[] }>('POST', '/api/recurring', r),
  updateRecurring: (id: string, r: Partial<Recurring>) => request<Recurring>('PATCH', `/api/recurring/${id}`, r),
  deleteRecurring: (id: string) => request<void>('DELETE', `/api/recurring/${id}`),
  categories: () => request<Category[]>('GET', '/api/categories'),
  createCategory: (c: Partial<Category>) => request<Category>('POST', '/api/categories', c),
  updateCategory: (id: string, c: Partial<Category>) => request<Category>('PATCH', `/api/categories/${id}`, c),
};

/** "1 450 000 so'm", "$12.50". Grouping uses a narrow no-break space so numbers never wrap. */
export function money(n: number, currency: Currency = 'UZS'): string {
  const abs = Math.abs(n);
  const digits = currency === 'USD' ? 2 : 0;
  const body = abs.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace(/,/g, '\u202f');
  const sign = n < 0 ? '\u2212' : '';
  return currency === 'USD' ? `${sign}$${body}` : `${sign}${body}\u00a0${T.som}`;
}
/** Groups digits as the user types: "1450000" -> "1 450 000". Keeps a decimal part. */
/** A so'm amount as grouped digits, no sign or currency: for places that show the currency once.
 *  Full-width non-breaking spaces, because the display font draws narrow ones almost invisibly. */
export function plain(n: number): string {
  return Math.round(Math.abs(n)).toLocaleString('en-US').replace(/,/g, '\u00a0');
}

export function groupDigits(input: string): string {
  const clean = input.replace(/[^\d.,]/g, '');
  const m = /^(\d*)([.,]\d{0,2})?/.exec(clean)!;
  const int = m[1].replace(/^0+(?=\d)/, '');
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f') + (m[2] ?? '');
}

const monthIndex = (m: string) => Number(m.slice(5, 7)) - 1;
/** "December 2026", "Декабрь 2026" */
export const monthLabel = (m: string) => T.monthYear(monthIndex(m), m.slice(0, 4));
export { monthIndex };
export function shiftMonth(m: string, by: number): string {
  return new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + by, 1)).toISOString().slice(0, 7);
}
/** Today in Tashkent (UTC+5), as YYYY-MM-DD. */
export const today = () => new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10);
export const thisMonth = () => today().slice(0, 7);
export const shiftDay = (d: string, by: number) => new Date(Date.parse(d + 'T00:00:00Z') + by * 86400000).toISOString().slice(0, 10);
export function dayLabel(d: string): string {
  if (d === today()) return T.today;
  if (d === shiftDay(today(), -1)) return T.yesterday;
  const date = new Date(d + 'T00:00:00Z');
  return T.longDate(date.getUTCDay(), date.getUTCDate(), date.getUTCMonth());
}
export function shortDate(d: string): string {
  const date = new Date(d + 'T00:00:00Z');
  return T.shortDate(date.getUTCDate(), date.getUTCMonth());
}
