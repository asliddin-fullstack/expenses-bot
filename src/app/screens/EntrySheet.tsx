import { useEffect, useMemo, useRef, useState } from 'react';
import type { Transaction, TxType } from '../../shared/types';
import { parseNumberInput } from '../../shared/number';
import { api, groupDigits, money, shiftDay, today, type EntryFields } from '../api';
import { Icon } from '../icons';
import { haptic, useMainButton } from '../telegram';
import { Chips, Field, Segmented, Sheet, type Books } from './common';

const TYPES: { id: TxType; label: string }[] = [
  { id: 'expense', label: 'Expense' },
  { id: 'income', label: 'Income' },
  { id: 'transfer', label: 'Transfer' },
];
const USAGE_KEY = 'category-usage';
const usage = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(USAGE_KEY) ?? '{}');
  } catch {
    return {};
  }
};
const countUse = (id: string | null) => {
  if (!id) return;
  const u = usage();
  u[id] = (u[id] ?? 0) + 1;
  localStorage.setItem(USAGE_KEY, JSON.stringify(u));
};
const ungroup = (s: string) => parseNumberInput(s.replace(/\u202f/g, ''));
const toInput = (n: number | null | undefined) => (n == null ? '' : groupDigits(String(n)));

export function EntrySheet({ entry, books, onClose, onSaved, onDelete }: {
  entry: Transaction | null;
  books: Books;
  onClose: () => void;
  onSaved: (t: Transaction, created: boolean) => void;
  onDelete?: (t: Transaction) => void;
}) {
  const visible = books.accounts.filter((a) => !a.hidden || a.id === entry?.accountId || a.id === entry?.toAccountId);
  const fallback = visible.find((a) => a.isDefault) ?? visible[0];
  const [type, setType] = useState<TxType>(entry?.type ?? 'expense');
  const [amount, setAmount] = useState(toInput(entry?.amount));
  const [accountId, setAccountId] = useState(entry?.accountId ?? fallback?.id ?? '');
  const [toAccountId, setToAccountId] = useState(entry?.toAccountId ?? '');
  const [toAmount, setToAmount] = useState(toInput(entry?.toAmount));
  const [toTouched, setToTouched] = useState(!!entry);
  const [categoryId, setCategoryId] = useState(entry?.categoryId ?? '');
  const [description, setDescription] = useState(entry?.description ?? '');
  const [occurredOn, setOccurredOn] = useState(entry?.occurredOn ?? today());
  const [rate, setRate] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const amountRef = useRef<HTMLInputElement>(null);

  const from = visible.find((a) => a.id === accountId);
  const to = visible.find((a) => a.id === toAccountId);
  const exchange = type === 'transfer' && !!from && !!to && from.currency !== to.currency;
  const cats = useMemo(() => {
    const u = usage();
    const kind = type === 'income' ? 'income' : 'expense';
    return books.categories
      .filter((c) => c.type === kind && (!c.hidden || c.id === categoryId))
      .sort((a, b) => (u[b.id] ?? 0) - (u[a.id] ?? 0) || a.sort - b.sort);
  }, [books.categories, type, categoryId]);

  useEffect(() => {
    if (!entry) amountRef.current?.focus();
  }, [entry]);
  useEffect(() => {
    if (exchange) api.rate(occurredOn).then((r) => setRate(r.usdUzs)).catch(() => setRate(null));
  }, [exchange, occurredOn]);
  // Until the user types it, the received amount follows the sent amount at the day's rate.
  useEffect(() => {
    if (!exchange || toTouched || !rate) return;
    const a = ungroup(amount);
    if (a === null || !Number.isFinite(a)) return setToAmount('');
    const v = from!.currency === 'UZS' ? Math.round((a / rate) * 100) / 100 : Math.round(a * rate);
    setToAmount(toInput(v));
  }, [exchange, toTouched, rate, amount, from]);
  useEffect(() => {
    if (categoryId && !cats.some((c) => c.id === categoryId)) setCategoryId('');
  }, [cats, categoryId]);

  async function save() {
    const a = ungroup(amount);
    if (a === null) return fail('Enter the amount.');
    if (!Number.isFinite(a) || a <= 0) return fail('The amount must be a number above zero.');
    if (type === 'transfer' && !toAccountId) return fail('Choose where the money went.');
    const t = exchange ? ungroup(toAmount) : null;
    if (exchange && (t === null || !Number.isFinite(t) || t <= 0)) return fail('Enter how much arrived.');
    const fields: EntryFields = {
      type, amount: a, accountId, description: description.trim(), occurredOn,
      categoryId: type === 'transfer' ? null : categoryId || null,
      toAccountId: type === 'transfer' ? toAccountId : null,
      ...(exchange ? { toAmount: t } : {}),
    };
    setBusy(true);
    setError('');
    try {
      const saved = entry ? await api.updateEntry(entry.id, fields) : await api.createEntry(fields);
      countUse(saved.categoryId);
      haptic.success();
      onSaved(saved, !entry);
    } catch (e) {
      setBusy(false);
      fail(e instanceof Error ? e.message : String(e));
    }
  }
  function fail(message: string) {
    haptic.error();
    setError(message);
  }

  const label = entry ? 'Save changes' : type === 'income' ? 'Add income' : type === 'transfer' ? 'Add transfer' : 'Add expense';
  const native = useMainButton(busy ? 'Saving' : label, save, { busy });
  const yesterday = shiftDay(today(), -1);
  const dateChoice = occurredOn === today() ? 'today' : occurredOn === yesterday ? 'yesterday' : 'other';

  return (
    <Sheet
      title={entry ? 'Edit entry' : 'New entry'}
      onClose={onClose}
      footer={
        <>
          {error && <p className="error" role="alert">{error}</p>}
          {entry && onDelete && (
            <button className="danger" disabled={busy} onClick={() => onDelete(entry)}>
              <Icon name="delete" size={18} /> Delete entry
            </button>
          )}
          {!native && (
            <button className="primary" disabled={busy} onClick={save}>
              {busy ? 'Saving' : label}
            </button>
          )}
        </>
      }
    >
      <Segmented label="Type" value={type} options={TYPES} onChange={setType} />

      <label className={`amount-input ${type}`}>
        <span className="sr">Amount</span>
        <input
          ref={amountRef}
          inputMode="decimal"
          enterKeyHint="done"
          placeholder="0"
          value={amount}
          onChange={(e) => setAmount(groupDigits(e.target.value))}
          aria-describedby="amount-currency"
        />
        <span id="amount-currency" className="amount-currency">{from?.currency === 'USD' ? '$' : 'so\u2019m'}</span>
      </label>

      {type === 'transfer' ? (
        <>
          <div className="pick-label">From</div>
          <Chips label="From account" value={accountId} onChange={(id) => { setAccountId(id); if (id === toAccountId) setToAccountId(''); }} options={visible.map((a) => ({ id: a.id, label: a.name }))} />
          <div className="pick-label">To</div>
          <Chips label="To account" value={toAccountId} onChange={(id) => { setToAccountId(id); setToTouched(false); }} options={visible.filter((a) => a.id !== accountId).map((a) => ({ id: a.id, label: a.name }))} />
          {exchange && (
            <Field label={`Arrived in ${to!.name}`} hint={rate ? `Central Bank rate: $1 = ${money(rate)}` : undefined}>
              <input inputMode="decimal" value={toAmount} onChange={(e) => { setToTouched(true); setToAmount(groupDigits(e.target.value)); }} />
            </Field>
          )}
        </>
      ) : (
        <>
          <div className="cat-grid" role="radiogroup" aria-label="Category">
            {cats.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={categoryId === c.id} className="cat" onClick={() => { haptic.tap(); setCategoryId(categoryId === c.id ? '' : c.id); }}>
                <span className="cat-icon"><Icon name={c.icon} /></span>
                <span className="cat-name">{c.name}</span>
              </button>
            ))}
          </div>
          <div className="pick-label">Account</div>
          <Chips label="Account" value={accountId} onChange={setAccountId} options={visible.map((a) => ({ id: a.id, label: a.name }))} />
        </>
      )}

      <div className="pick-label">Date</div>
      <div className="chips" role="group" aria-label="Date">
        <button type="button" className="chip" aria-pressed={dateChoice === 'today'} onClick={() => setOccurredOn(today())}>Today</button>
        <button type="button" className="chip" aria-pressed={dateChoice === 'yesterday'} onClick={() => setOccurredOn(yesterday)}>Yesterday</button>
        <label className="chip date-chip" data-pressed={dateChoice === 'other'}>
          <Icon name="calendar" size={16} />
          <span>{dateChoice === 'other' ? new Date(occurredOn + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'Other day'}</span>
          <input type="date" max={today()} value={occurredOn} onChange={(e) => e.target.value && setOccurredOn(e.target.value)} aria-label="Pick a date" />
        </label>
      </div>

      <Field label="Note">
        <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} placeholder={type === 'transfer' ? 'For example, monthly saving' : 'For example, lunch with Bekzod'} />
      </Field>
    </Sheet>
  );
}
