import { useRef, useState, type ReactNode } from 'react';
import type { Account, Category, Transaction } from '../../shared/types';
import { money, monthLabel, shiftMonth, thisMonth } from '../api';
import { T } from '../i18n';
import { Icon } from '../icons';
import { haptic, useBackButton } from '../telegram';

export interface Books {
  accounts: Account[];
  categories: Category[];
}

/** compact: a short month name ("Dec 2026"), for headers that share the row with something else. */
export function MonthSwitcher({ month, setMonth, compact }: { month: string; setMonth: (m: string) => void; compact?: boolean }) {
  const atNow = month >= thisMonth();
  return (
    <div className={`month${compact ? ' compact' : ''}`} role="group" aria-label={T.month}>
      <button className="icon-btn" aria-label={T.prevMonth} onClick={() => { haptic.tap(); setMonth(shiftMonth(month, -1)); }}>
        <Icon name="chevron-left" />
      </button>
      <span className="month-name" aria-label={monthLabel(month)}>{compact ? T.monthShort(Number(month.slice(5)) - 1, month.slice(0, 4)) : monthLabel(month)}</span>
      <button className="icon-btn" aria-label={T.nextMonth} disabled={atNow} onClick={() => { haptic.tap(); setMonth(shiftMonth(month, 1)); }}>
        <Icon name="chevron-right" />
      </button>
    </div>
  );
}

export function signed(t: Transaction): { text: string; cls: string } {
  const m = money(t.amount, t.currency);
  if (t.type === 'income') return { text: `+${m}`, cls: 'in' };
  if (t.type === 'expense') return { text: `\u2212${m}`, cls: 'out' };
  return { text: m, cls: 'move' };
}

/** One entry. Tap to edit; on touch screens, swipe left to delete. */
export function EntryRow({ t, books, onOpen, onDelete }: { t: Transaction; books: Books; onOpen: () => void; onDelete?: () => void }) {
  const cat = books.categories.find((c) => c.id === t.categoryId);
  const acc = (id: string | null) => books.accounts.find((a) => a.id === id)?.name ?? '';
  const amt = signed(t);
  const title = t.description || (t.type === 'transfer' ? T.transfer : cat?.name ?? (t.type === 'income' ? T.income : T.expense));
  const sub = t.type === 'transfer' ? `${acc(t.accountId)} \u2192 ${acc(t.toAccountId)}` : t.description ? `${cat?.name ?? T.noCategory} \u00b7 ${acc(t.accountId)}` : acc(t.accountId);
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; swiping: boolean } | null>(null);
  const moved = useRef(false);
  const LIMIT = 96;

  const handlers = onDelete
    ? {
        onTouchStart: (e: React.TouchEvent) => {
          start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, swiping: false };
          moved.current = false;
        },
        onTouchMove: (e: React.TouchEvent) => {
          const s = start.current;
          if (!s) return;
          const x = e.touches[0].clientX - s.x;
          const y = e.touches[0].clientY - s.y;
          if (!s.swiping && Math.abs(x) > 10 && Math.abs(x) > Math.abs(y) * 1.5) s.swiping = true;
          if (s.swiping) {
            moved.current = true;
            setDx(Math.max(-LIMIT * 1.4, Math.min(0, x)));
          }
        },
        onTouchEnd: () => {
          if (dx <= -LIMIT) {
            haptic.success();
            onDelete();
          }
          setDx(0);
          start.current = null;
        },
      }
    : {};

  return (
    <li className="swipe">
      {onDelete && (
        <span className="swipe-under" aria-hidden="true" style={{ opacity: Math.min(1, -dx / LIMIT) }}>
          <Icon name="delete" size={20} /> {T.delete}
        </span>
      )}
      <button className="row" style={dx ? { transform: `translateX(${dx}px)`, transition: 'none' } : undefined} onClick={() => !moved.current && onOpen()} {...handlers}>
        <span className="badge">
          <Icon name={t.type === 'transfer' ? 'transfer' : (cat?.icon ?? 'other')} />
        </span>
        <span className="row-main">
          <span className="title">{title}</span>
          <span className="sub">{sub}</span>
        </span>
        <span className={`amt ${amt.cls}`}>
          {amt.text}
          {t.currency === 'USD' && t.type !== 'transfer' && <small>{money(t.amountUzs)}</small>}
          {t.type === 'transfer' && t.toAmount !== null && t.toCurrency && t.toCurrency !== t.currency && <small>{money(t.toAmount, t.toCurrency)}</small>}
        </span>
      </button>
    </li>
  );
}

export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useBackButton(onClose);
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button className="icon-btn" aria-label={T.close} onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => { haptic.tap(); onChange(o.id); }}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chips<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" className="chip" aria-pressed={value === o.id} onClick={() => { haptic.tap(); onChange(o.id); }}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export interface ToastState {
  text: string;
  action?: { label: string; run: () => void };
}

export function Toast({ toast, onDone }: { toast: ToastState; onDone: () => void }) {
  return (
    <div className="toast" role="status">
      <span>{toast.text}</span>
      {toast.action && (
        <button onClick={() => { toast.action!.run(); onDone(); }}>
          {toast.action.label}
        </button>
      )}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon"><Icon name={icon} size={28} /></span>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}
