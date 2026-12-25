import type { Account, Category, Language } from '../../shared/types';

export const SEED_ACCOUNTS: Omit<Account, 'id'>[] = [
  { name: 'Cash', currency: 'UZS', kind: 'spending', openingBalance: 0, openingDate: '2026-01-01', isDefault: true, hidden: false, currentValue: null },
  { name: 'Card', currency: 'UZS', kind: 'spending', openingBalance: 0, openingDate: '2026-01-01', isDefault: false, hidden: false, currentValue: null },
  { name: 'Dollars', currency: 'USD', kind: 'spending', openingBalance: 0, openingDate: '2026-01-01', isDefault: false, hidden: false, currentValue: null },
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

/** Starter names in each language, in the same order as SEED_ACCOUNTS and SEED_CATEGORIES. */
export const SEED_NAMES: Record<Language, { accounts: string[]; categories: string[] }> = {
  en: { accounts: SEED_ACCOUNTS.map((a) => a.name), categories: SEED_CATEGORIES.map((c) => c.name) },
  ru: {
    accounts: ['Наличные', 'Карта', 'Доллары', 'Накопления', 'Инвестиции'],
    categories: ['Еда', 'Продукты', 'Транспорт', 'Дом', 'Счета', 'Здоровье', 'Покупки', 'Образование', 'Развлечения', 'Подарки', 'Другое', 'Зарплата', 'Фриланс', 'Подарок', 'Другой доход'],
  },
  uz: {
    accounts: ['Naqd pul', 'Karta', 'Dollar', 'Jamgʻarma', 'Investitsiyalar'],
    categories: ['Ovqat', 'Oziq-ovqat', 'Transport', 'Uy', 'Toʻlovlar', 'Salomatlik', 'Xaridlar', 'Taʼlim', 'Dam olish', 'Sovgʻalar', 'Boshqa', 'Maosh', 'Frilans', 'Sovgʻa', 'Boshqa daromad'],
  },
};

/** The starter name `name` would have in `lang`, or null if it is not a starter name. */
export function starterName(kind: 'accounts' | 'categories', name: string, lang: Language): string | null {
  for (const names of Object.values(SEED_NAMES)) {
    const i = names[kind].indexOf(name);
    if (i >= 0) return SEED_NAMES[lang][kind][i];
  }
  return null;
}
