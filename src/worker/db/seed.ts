import type { Account, Category } from '../../shared/types';

export const SEED_ACCOUNTS: Omit<Account, 'id'>[] = [
  { name: 'Cash UZS', currency: 'UZS', kind: 'spending', openingBalance: 0, openingDate: '2026-01-01', isDefault: true, hidden: false, currentValue: null },
  { name: 'Card UZS', currency: 'UZS', kind: 'spending', openingBalance: 0, openingDate: '2026-01-01', isDefault: false, hidden: false, currentValue: null },
  { name: 'Cash USD', currency: 'USD', kind: 'spending', openingBalance: 0, openingDate: '2026-01-01', isDefault: false, hidden: false, currentValue: null },
  { name: 'Savings', currency: 'UZS', kind: 'savings', openingBalance: 0, openingDate: '2026-01-01', isDefault: false, hidden: false, currentValue: null },
  { name: 'Investments', currency: 'USD', kind: 'investment', openingBalance: 0, openingDate: '2026-01-01', isDefault: false, hidden: false, currentValue: null },
];

const EXPENSE = ['Food', 'Groceries', 'Transport', 'Home', 'Bills', 'Health', 'Shopping', 'Education', 'Fun', 'Gifts', 'Other'];
const INCOME = ['Salary', 'Freelance', 'Gift', 'Other income'];
const icon = (name: string) => name.toLowerCase().replace(/ /g, '-');

export const SEED_CATEGORIES: Omit<Category, 'id'>[] = [
  ...EXPENSE.map((name, i) => ({ name, type: 'expense' as const, icon: icon(name), hidden: false, sort: i })),
  ...INCOME.map((name, i) => ({ name, type: 'income' as const, icon: icon(name), hidden: false, sort: 100 + i })),
];
