import { useState } from 'react';
import type { Account, Category, Currency, TxType } from '../../shared/types';
import { parseNumberInput } from '../../shared/number';
import { api, webApp, type Entry } from '../api';
import { Icon } from '../icons';
import { Field, Sheet } from './common';

const num = parseNumberInput;

export function EntryEditor({ entry, accounts, categories, onClose, onSaved }: { entry: Entry; accounts: Account[]; categories: Category[]; onClose: () => void; onSaved: () => void }) {
  const [type, setType] = useState<TxType>(entry.type);
  const [amount, setAmount] = useState(entry.amount?.toString() ?? '');
  const [currency, setCurrency] = useState<Currency>(entry.currency);
  const [accountId, setAccountId] = useState(entry.accountId);
  const [toAccountId, setToAccountId] = useState(entry.toAccountId ?? '');
  const [toAmount, setToAmount] = useState(entry.toAmount?.toString() ?? '');
  const [toCurrency, setToCurrency] = useState<Currency>(entry.toCurrency ?? 'UZS');
  const [categoryId, setCategoryId] = useState(entry.categoryId ?? '');
  const [description, setDescription] = useState(entry.description);
  const [occurredOn, setOccurredOn] = useState(entry.occurredOn);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isNew = !entry.id;
  const cats = categories.filter((c) => c.type === (type === 'income' ? 'income' : 'expense') && (!c.hidden || c.id === categoryId));
  const accs = accounts.filter((a) => !a.hidden || a.id === accountId || a.id === toAccountId);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await action();
      webApp?.HapticFeedback?.notificationOccurred('success');
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  const save = () => {
    const a = num(amount);
    const t = num(toAmount);
    if ((a !== null && !(a > 0)) || (t !== null && !(t > 0))) return setError('Amounts must be numbers above zero.');
    if (isNew && a === null) return setError('Enter the amount.');
    const save = (fields: Parameters<typeof api.updateEntry>[1]) => (isNew ? api.createEntry(fields) : api.updateEntry(entry.id, fields));
    return run(() =>
      save({
        type, amount: a, currency, accountId, description: description.trim(), occurredOn,
        categoryId: type === 'transfer' ? null : categoryId || null,
        toAccountId: type === 'transfer' ? toAccountId || null : null,
        toAmount: type === 'transfer' ? t : null,
        toCurrency: type === 'transfer' ? toCurrency : null,
      }),
    );
  };

  return (
    <Sheet title={isNew ? 'Add entry' : 'Edit entry'} onClose={onClose}>
      <div className="seg" role="group" aria-label="Type">
        {(['expense', 'income', 'transfer'] as TxType[]).map((t) => (
          <button key={t} aria-pressed={type === t} onClick={() => setType(t)}>
            {t === 'expense' ? 'Expense' : t === 'income' ? 'Income' : 'Transfer'}
          </button>
        ))}
      </div>
      <div className="pair">
        <Field label={type === 'transfer' ? 'Amount sent' : 'Amount'}>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="45000" autoFocus={isNew} />
        </Field>
        <Field label="Currency">
          <select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
            <option>UZS</option>
            <option>USD</option>
          </select>
        </Field>
      </div>
      <Field label={type === 'transfer' ? 'From account' : 'Account'}>
        <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          {accs.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </Field>
      {type === 'transfer' ? (
        <>
          <Field label="To account">
            <select value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
              <option value="">Choose an account</option>
              {accs.filter((a) => a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          <div className="pair">
            <Field label="Amount received">
              <input inputMode="decimal" value={toAmount} onChange={(e) => setToAmount(e.target.value)} />
            </Field>
            <Field label="Currency">
              <select value={toCurrency} onChange={(e) => setToCurrency(e.target.value as Currency)}>
                <option>UZS</option>
                <option>USD</option>
              </select>
            </Field>
          </div>
        </>
      ) : (
        <Field label="Category">
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">No category</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
      )}
      <Field label="Description">
        <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} />
      </Field>
      <Field label="Date">
        <input type="date" value={occurredOn} onChange={(e) => setOccurredOn(e.target.value)} />
      </Field>
      {entry.postLink && (
        <p>
          <button className="ghost" onClick={() => (webApp?.openTelegramLink ? webApp.openTelegramLink(entry.postLink!) : window.open(entry.postLink!))}>
            <Icon name="link" size={18} /> Open the channel post
          </button>
        </p>
      )}
      {error && <p className="error">{error}</p>}
      <div className="actions">
        {!isNew && (
          <button className="danger" disabled={busy} onClick={() => run(() => api.deleteEntry(entry.id))}>
            <Icon name="delete" size={18} /> Delete
          </button>
        )}
        <button className="primary" disabled={busy} onClick={save}>
          {isNew ? (busy ? 'Adding' : 'Add entry') : busy ? 'Saving' : 'Save changes'}
        </button>
      </div>
    </Sheet>
  );
}
