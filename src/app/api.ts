import type { Account, Category, Currency, Transaction, User } from '../shared/types';
import type { AccountBalance } from '../worker/balances';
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
    throw new ApiError(0, 'No connection. Check your internet and try again.');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `Something went wrong (${res.status}).`);
  return data as T;
}

export const api = {
  me: () => request<{ user: User }>('GET', '/api/me'),
  onboard: (balances: { accountId: string; amount: number }[]) => request<{ user: User }>('POST', '/api/me/onboard', { balances }),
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
  return currency === 'USD' ? `${sign}$${body}` : `${sign}${body}\u00a0so\u2019m`;
}
/** Groups digits as the user types: "1450000" -> "1 450 000". Keeps a decimal part. */
export function groupDigits(input: string): string {
  const clean = input.replace(/[^\d.,]/g, '');
  const m = /^(\d*)([.,]\d{0,2})?/.exec(clean)!;
  const int = m[1].replace(/^0+(?=\d)/, '');
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f') + (m[2] ?? '');
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthOnly = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1];
export const monthName = (m: string) => `${monthOnly(m)} ${m.slice(0, 4)}`;
export function shiftMonth(m: string, by: number): string {
  return new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + by, 1)).toISOString().slice(0, 7);
}
/** Today in Tashkent (UTC+5), as YYYY-MM-DD. */
export const today = () => new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10);
export const thisMonth = () => today().slice(0, 7);
export const shiftDay = (d: string, by: number) => new Date(Date.parse(d + 'T00:00:00Z') + by * 86400000).toISOString().slice(0, 10);
export function dayLabel(d: string): string {
  if (d === today()) return 'Today';
  if (d === shiftDay(today(), -1)) return 'Yesterday';
  return new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}
