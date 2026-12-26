export type Currency = 'UZS' | 'USD';
export type TxType = 'expense' | 'income' | 'transfer';
export type AccountKind = 'spending' | 'savings' | 'investment';

/** Dates are YYYY-MM-DD strings; timestamps are ISO strings. */
export type Language = 'en' | 'ru' | 'uz';
export const LANGUAGES: Language[] = ['en', 'ru', 'uz'];

export interface User {
  /** Telegram user id. */
  id: number;
  firstName: string;
  onboarded: boolean;
  /** Null until the user picks one. */
  language: Language | null;
  createdAt: string;
}

export interface Account {
  id: string;
  name: string;
  currency: Currency;
  kind: AccountKind;
  openingBalance: number;
  openingDate: string;
  isDefault: boolean;
  hidden: boolean;
  currentValue: number | null;
}

export interface Category {
  id: string;
  name: string;
  type: 'expense' | 'income';
  icon: string;
  hidden: boolean;
  sort: number;
}

export interface Transaction {
  id: string;
  type: TxType;
  amount: number;
  currency: Currency;
  /** Value in UZS on the entry's date. */
  amountUzs: number;
  rate: number | null;
  accountId: string;
  toAccountId: string | null;
  toAmount: number | null;
  toCurrency: Currency | null;
  categoryId: string | null;
  description: string;
  occurredOn: string;
  deletedAt: string | null;
  createdAt: string;
}

/** A repeating expense or income. Every due date up to today becomes an ordinary entry. */
export interface Recurring {
  id: string;
  type: 'expense' | 'income';
  amount: number;
  accountId: string;
  categoryId: string | null;
  description: string;
  every: import('./recurring').Every;
  /** The first date; month and year steps keep its day of the month. */
  startOn: string;
  /** The next date not yet turned into an entry. */
  nextOn: string;
}
