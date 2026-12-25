import { useEffect, useState } from 'react';
import type { Account, AccountKind, Currency } from '../../shared/types';
import type { AccountBalance } from '../../worker/balances';
import { parseNumberInput } from '../../shared/number';
import { api, groupDigits, money, today } from '../api';
import { Icon } from '../icons';
import { Field, Segmented, Sheet } from './common';

const KINDS: { id: AccountKind; label: string }[] = [
  { id: 'spending', label: 'Cash or card' },
  { id: 'savings', label: 'Savings' },
  { id: 'investment', label: 'Investment' },
];
const GROUPS: { kind: AccountKind; title: string }[] = [
  { kind: 'spending', title: 'Cash and cards' },
  { kind: 'savings', title: 'Savings' },
  { kind: 'investment', title: 'Investments' },
];
const num = (s: string) => parseNumberInput(s.replace(/\u202f/g, ''));

function AccountSheet({ account, onClose, onSaved }: { account: Account | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(account?.name ?? '');
  const [currency, setCurrency] = useState<Currency>(account?.currency ?? 'UZS');
  const [kind, setKind] = useState<AccountKind>(account?.kind ?? 'spending');
  const [opening, setOpening] = useState(groupDigits(String(account?.openingBalance ?? '')));
  const [openingDate, setOpeningDate] = useState(account?.openingDate ?? today());
  const [currentValue, setCurrentValue] = useState(account?.currentValue != null ? groupDigits(String(account.currentValue)) : '');
  const [isDefault, setIsDefault] = useState(account?.isDefault ?? false);
  const [hidden, setHidden] = useState(account?.hidden ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    const openingBalance = num(opening) ?? 0;
    const value = num(currentValue);
    if (!name.trim()) return setError('Give the account a name.');
    if (!Number.isFinite(openingBalance) || (value !== null && !Number.isFinite(value))) return setError('Balances must be numbers.');
    const body = { name: name.trim(), currency, kind, openingBalance, openingDate, isDefault, hidden, currentValue: kind === 'investment' ? value : null };
    setBusy(true);
    try {
      if (account) await api.updateAccount(account.id, body);
      else await api.createAccount(body);
      onSaved();
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <Sheet
      title={account ? 'Edit account' : 'New account'}
      onClose={onClose}
      footer={
        <>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy} onClick={save}>{account ? 'Save changes' : 'Add account'}</button>
        </>
      }
    >
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="For example, Humo card" /></Field>
      <Segmented label="Kind" value={kind} options={KINDS} onChange={setKind} />
      <Segmented label="Currency" value={currency} options={[{ id: 'UZS', label: 'So\u2019m' }, { id: 'USD', label: 'Dollars' }]} onChange={setCurrency} />
      <div className="pair">
        <Field label="Balance"><input inputMode="decimal" value={opening} onChange={(e) => setOpening(groupDigits(e.target.value))} placeholder="0" /></Field>
        <Field label="On"><input type="date" value={openingDate} onChange={(e) => setOpeningDate(e.target.value)} /></Field>
      </div>
      {kind === 'investment' && (
        <Field label="What it is worth now" hint="Leave empty to use the balance.">
          <input inputMode="decimal" value={currentValue} onChange={(e) => setCurrentValue(groupDigits(e.target.value))} />
        </Field>
      )}
      <label className="toggle"><span>Choose this account first when adding</span><input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} /></label>
      <label className="toggle"><span>Hide from lists</span><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /></label>
    </Sheet>
  );
}

export function Accounts({ version, onChanged }: { version: number; onChanged: () => void }) {
  const [list, setList] = useState<AccountBalance[] | null>(null);
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.accounts().then(setList).catch((e) => setError(e.message));
  }, [version]);

  return (
    <>
      <div className="top"><h1>Accounts</h1></div>
      <p className="lede">Set each balance once. After that, every entry you add keeps it up to date.</p>
      {error && <p className="error">Could not load accounts. {error}</p>}
      {list &&
        GROUPS.map(({ kind, title }) => {
          const items = list.filter((b) => b.account.kind === kind);
          if (!items.length) return null;
          return (
            <section key={kind}>
              <h2>{title}</h2>
              <ul className="rows">
                {items.map(({ account, balance, value, gain }) => (
                  <li key={account.id}>
                    <button className={`row${account.hidden ? ' dim' : ''}`} onClick={() => setEditing(account)}>
                      <span className="badge"><Icon name={account.kind} /></span>
                      <span className="row-main">
                        <span className="title">{account.name}</span>
                        <span className="sub">{[account.isDefault && 'Chosen first', account.hidden && 'Hidden', account.currency === 'USD' ? 'Dollars' : 'So\u2019m'].filter(Boolean).join(' \u00b7 ')}</span>
                      </span>
                      <span className={`amt${value < 0 ? ' out' : ''}`}>
                        {money(value, account.currency)}
                        {gain !== null && <small className={gain >= 0 ? 'in' : 'out'}>{gain >= 0 ? '+' : '\u2212'}{money(Math.abs(gain), account.currency)} gain</small>}
                        {gain === null && value !== balance && <small>{money(balance, account.currency)}</small>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      <button className="add" onClick={() => setEditing('new')}><Icon name="plus" size={18} /> Add an account</button>
      {editing && <AccountSheet account={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />}
    </>
  );
}
