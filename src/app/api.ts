import type { Account, Category, Transaction } from '../shared/types';
import type { AccountBalance } from '../worker/balances';

export type Entry = Transaction & { postLink: string | null };
export interface Overview {
  month: string;
  available: number;
  netWorth: number;
  income: number;
  expense: number;
  toSavings: number;
  byCategory: { categoryId: string; name: string; icon: string; amountUzs: number }[];
  needsAttention: Transaction[];
}

interface TelegramWebApp {
  initData: string;
  ready(): void;
  expand(): void;
  setHeaderColor?(c: string): void;
  setBackgroundColor?(c: string): void;
  openTelegramLink?(url: string): void;
  HapticFeedback?: { notificationOccurred(t: 'success' | 'error'): void };
}
export const webApp = (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: { Authorization: `tma ${webApp?.initData ?? ''}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

export const api = {
  overview: (month: string) => request<Overview>('GET', `/api/overview?month=${month}`),
  entries: (q: { month: string; search?: string; type?: string; categoryId?: string }) => {
    const p = new URLSearchParams({ month: q.month });
    if (q.search) p.set('search', q.search);
    if (q.type) p.set('type', q.type);
    if (q.categoryId) p.set('categoryId', q.categoryId);
    return request<Entry[]>('GET', `/api/transactions?${p}`);
  },
  createEntry: (fields: Partial<Transaction>) => request<Transaction>('POST', '/api/transactions', fields),
  updateEntry: (id: string, patch: Partial<Transaction>) => request<Transaction>('PATCH', `/api/transactions/${id}`, patch),
  deleteEntry: (id: string) => request<void>('DELETE', `/api/transactions/${id}`),
  accounts: () => request<AccountBalance[]>('GET', '/api/accounts'),
  createAccount: (a: Partial<Account>) => request<Account>('POST', '/api/accounts', a),
  updateAccount: (id: string, a: Partial<Account>) => request<Account>('PATCH', `/api/accounts/${id}`, a),
  categories: () => request<Category[]>('GET', '/api/categories'),
  createCategory: (c: Partial<Category>) => request<Category>('POST', '/api/categories', c),
  updateCategory: (id: string, c: Partial<Category>) => request<Category>('PATCH', `/api/categories/${id}`, c),
};

export function money(n: number, currency: 'UZS' | 'USD' = 'UZS'): string {
  const d = currency === 'USD' ? 2 : 0;
  return `${n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })} ${currency}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
export function shiftMonth(m: string, by: number): string {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}
export const thisMonth = () => new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 7);
/** Today in Tashkent (UTC+5), as YYYY-MM-DD. */
export const today = () => new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10);
export const dayLabel = (d: string) => {
  const date = new Date(d + 'T00:00:00Z');
  return date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
};
