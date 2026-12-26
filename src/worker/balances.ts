import type { Account, Currency, Transaction } from '../shared/types';
import { convert } from './money';

export interface AccountBalance {
  account: Account;
  balance: number;
  /** currentValue ?? balance */
  value: number;
  /** currentValue - balance for investment accounts with a current value, else null */
  gain: number | null;
  /** Entries from or to this account; deleting the account deletes them too. */
  entries: number;
}

const counts = (t: Transaction) => !t.deletedAt;
const round = (n: number, currency: Account['currency']) => (currency === 'USD' ? Math.round(n * 100) / 100 : Math.round(n));

export function accountBalances(accounts: Account[], txs: Transaction[]): AccountBalance[] {
  const sums = new Map(accounts.map((a) => [a.id, a.openingBalance]));
  const byId = new Map(accounts.map((a) => [a.id, a]));
  /** Adds an amount to an account, converting with the entry's rate when the currencies differ. */
  const add = (id: string | null, value: number | null, currency: Currency | null, t: Transaction, sign: 1 | -1) => {
    const acc = id ? byId.get(id) : undefined;
    if (!acc || value === null || t.occurredOn < acc.openingDate) return;
    const inAccount = currency === 'USD' && acc.currency === 'UZS' && t.amountUzs !== null && value === t.amount ? t.amountUzs : convert(value, currency ?? acc.currency, acc.currency, t.rate);
    if (inAccount === null) return;
    sums.set(acc.id, sums.get(acc.id)! + sign * inAccount);
  };
  for (const t of txs) {
    if (!counts(t)) continue;
    if (t.type === 'income') add(t.accountId, t.amount, t.currency, t, 1);
    else if (t.type === 'expense') add(t.accountId, t.amount, t.currency, t, -1);
    else {
      add(t.accountId, t.amount, t.currency, t, -1);
      add(t.toAccountId, t.toAmount, t.toCurrency, t, 1);
    }
  }
  return accounts.map((account) => {
    const balance = round(sums.get(account.id)!, account.currency);
    const hasValue = account.kind === 'investment' && account.currentValue !== null;
    return {
      account,
      balance,
      value: hasValue ? account.currentValue! : balance,
      gain: hasValue ? round(account.currentValue! - balance, account.currency) : null,
      entries: txs.filter((t) => !t.deletedAt && (t.accountId === account.id || t.toAccountId === account.id)).length,
    };
  });
}

export function totals(balances: AccountBalance[], usdUzs: number): { available: number; netWorth: number } {
  const uzs = (b: AccountBalance) => (b.account.currency === 'USD' ? b.value * usdUzs : b.value);
  return {
    available: Math.round(balances.filter((b) => b.account.kind === 'spending').reduce((s, b) => s + uzs(b), 0)),
    netWorth: Math.round(balances.reduce((s, b) => s + uzs(b), 0)),
  };
}

export function monthStats(
  txs: Transaction[],
  accounts: Account[],
  month: string,
): { income: number; expense: number; toSavings: number; byCategory: { categoryId: string; amountUzs: number }[] } {
  const kind = new Map(accounts.map((a) => [a.id, a.kind]));
  let income = 0;
  let expense = 0;
  let toSavings = 0;
  const cats = new Map<string, number>();
  for (const t of txs) {
    if (!counts(t) || !t.occurredOn.startsWith(month + '-')) continue;
    const uzs = t.amountUzs ?? 0;
    if (t.type === 'income') income += uzs;
    else if (t.type === 'expense') {
      expense += uzs;
      if (t.categoryId) cats.set(t.categoryId, (cats.get(t.categoryId) ?? 0) + uzs);
    } else {
      const dest = t.toAccountId ? kind.get(t.toAccountId) : undefined;
      if (dest === 'savings' || dest === 'investment') toSavings += uzs;
    }
  }
  const byCategory = [...cats].map(([categoryId, amountUzs]) => ({ categoryId, amountUzs })).sort((a, b) => b.amountUzs - a.amountUzs);
  return { income, expense, toSavings, byCategory };
}
