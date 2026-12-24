import type { ReactNode } from 'react';
import type { Account, Category, Transaction } from '../../shared/types';
import { money, monthName, shiftMonth, type Entry } from '../api';
import { Icon } from '../icons';

export interface ScreenProps {
  month: string;
  setMonth: (m: string) => void;
  accounts: Account[];
  categories: Category[];
  version: number;
  onOpen: (e: Entry) => void;
}

export function MonthSwitcher({ month, setMonth }: Pick<ScreenProps, 'month' | 'setMonth'>) {
  return (
    <div className="month">
      <button className="icon-btn" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
        <Icon name="chevron-left" />
      </button>
      <h1>{monthName(month)}</h1>
      <button className="icon-btn" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>
        <Icon name="chevron-right" />
      </button>
    </div>
  );
}

export function signed(t: Transaction): { text: string; cls: string } {
  if (t.amount === null) return { text: 'Amount needed', cls: 'move' };
  const m = money(t.amount, t.currency);
  if (t.type === 'income') return { text: `+${m}`, cls: 'in' };
  if (t.type === 'expense') return { text: `−${m}`, cls: 'out' };
  return { text: m, cls: 'move' };
}

export function EntryRow({ t, accounts, categories, onOpen }: { t: Transaction; accounts: Account[]; categories: Category[]; onOpen: () => void }) {
  const cat = categories.find((c) => c.id === t.categoryId);
  const acc = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? '';
  const amt = signed(t);
  const pending = t.status !== 'saved';
  const sub = t.type === 'transfer' ? `${acc(t.accountId)} to ${acc(t.toAccountId)}` : `${cat?.name ?? 'No category'}, ${acc(t.accountId)}`;
  return (
    <li>
      <button className="row" onClick={onOpen}>
        <span className={`badge${pending ? ' warn' : ''}`}>
          <Icon name={pending ? 'alert' : t.type === 'transfer' ? 'transfer' : (cat?.icon ?? 'other')} />
        </span>
        <span style={{ minWidth: 0 }}>
          <div className="title">{t.description || 'No description'}</div>
          <div className="sub">{sub}</div>
        </span>
        <span className={`amt ${amt.cls}`}>
          {amt.text}
          {t.currency === 'USD' && t.amountUzs !== null && <small>{money(t.amountUzs)}</small>}
          {t.type === 'transfer' && t.toAmount !== null && t.toCurrency && t.toCurrency !== t.currency && <small>{money(t.toAmount, t.toCurrency)}</small>}
        </span>
      </button>
    </li>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
