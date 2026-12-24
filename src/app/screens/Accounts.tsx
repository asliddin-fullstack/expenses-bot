import { useEffect, useState } from 'react';
import type { Account, AccountKind, Currency } from '../../shared/types';
import type { AccountBalance } from '../../worker/balances';
import { parseNumberInput } from '../../shared/number';
import { api, money } from '../api';
import { Icon } from '../icons';
import { Field, Sheet } from './common';

const KINDS: { id: AccountKind; label: string }[] = [
  { id: 'spending', label: 'Cash or card' },
  { id: 'savings', label: 'Savings' },
  { id: 'investment', label: 'Investment' },
];
const today = () => new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10);

function AccountSheet({ account, onClose, onSaved }: { account: Account | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(account?.name ?? '');
  const [currency, setCurrency] = useState<Currency>(account?.currency ?? 'UZS');
  const [kind, setKind] = useState<AccountKind>(account?.kind ?? 'spending');
  const [opening, setOpening] = useState(String(account?.openingBalance ?? 0));
  const [openingDate, setOpeningDate] = useState(account?.openingDate ?? today());
  const [currentValue, setCurrentValue] = useState(account?.currentValue?.toString() ?? '');
  const [isDefault, setIsDefault] = useState(account?.isDefault ?? false);
  const [hidden, setHidden] = useState(account?.hidden ?? false);
  const [error, setError] = useState('');

  async function save() {
    const openingBalance = parseNumberInput(opening) ?? 0;
    const value = parseNumberInput(currentValue);
    if (!name.trim()) return setError('Give the account a name.');
    if (!Number.isFinite(openingBalance) || (value !== null && !Number.isFinite(value))) return setError('Balances must be numbers.');
    const body = { name: name.trim(), currency, kind, openingBalance, openingDate, isDefault, hidden, currentValue: kind === 'investment' ? value : null };
    try {
      if (account) await api.updateAccount(account.id, body);
      else await api.createAccount(body);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <Sheet title={account ? 'Edit account' : 'New account'} onClose={onClose}>
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></Field>
      <div className="seg" role="group" aria-label="Kind">
        {KINDS.map((k) => <button key={k.id} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>{k.label}</button>)}
      </div>
      <div className="pair">
        <Field label="Opening balance"><input inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} /></Field>
        <Field label="Currency">
          <select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}><option>UZS</option><option>USD</option></select>
        </Field>
      </div>
      <Field label="Balance was this on"><input type="date" value={openingDate} onChange={(e) => setOpeningDate(e.target.value)} /></Field>
      {kind === 'investment' && (
        <Field label="Current value (leave empty to use the balance)"><input inputMode="decimal" value={currentValue} onChange={(e) => setCurrentValue(e.target.value)} /></Field>
      )}
      <label className="toggle"><span>Use when a post names no account</span><input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} /></label>
      <label className="toggle"><span>Hide from the bot and lists</span><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /></label>
      {error && <p className="error">{error}</p>}
      <div className="actions"><button className="primary" onClick={save}>{account ? 'Save changes' : 'Add account'}</button></div>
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
      <div className="month"><h1>Accounts</h1></div>
      {error && <p className="error">Could not load accounts: {error}</p>}
      <ul className="rows">
        {list?.map(({ account, balance, value, gain }) => (
          <li key={account.id}>
            <button className="row" onClick={() => setEditing(account)}>
              <span className="badge"><Icon name={account.kind} /></span>
              <span style={{ minWidth: 0 }}>
                <div className="title">{account.name}</div>
                <div className="sub">
                  {account.hidden ? 'Hidden' : KINDS.find((k) => k.id === account.kind)!.label}
                  {account.isDefault ? ', default' : ''}
                </div>
              </span>
              <span className="amt">
                {money(value, account.currency)}
                {gain !== null && <small className={gain >= 0 ? 'gain-up' : 'gain-down'}>{gain >= 0 ? '+' : '−'}{money(Math.abs(gain), account.currency)} since you put it in</small>}
                {gain === null && value !== balance && <small>{money(balance, account.currency)}</small>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button className="add" onClick={() => setEditing('new')}><Icon name="plus" size={18} /> Add an account</button>
      {editing && (
        <AccountSheet
          account={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); onChanged(); }}
        />
      )}
    </>
  );
}
