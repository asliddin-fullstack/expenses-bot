import { useState } from 'react';
import type { Account, AccountKind, Currency } from '../../shared/types';
import { parseNumberInput } from '../../shared/number';
import { api, groupDigits, money, today, plain, thisMonth } from '../api';
import { Icon } from '../icons';
import { T } from '../i18n';
import { useLoad } from '../cache';
import { confirmAction, haptic } from '../telegram';
import { Field, Segmented, Sheet } from './common';

const kinds = (): { id: AccountKind; label: string }[] => [
  { id: 'spending', label: T.kindSpending },
  { id: 'savings', label: T.kindSavings },
  { id: 'investment', label: T.kindInvestment },
];
const groups = (): { kind: AccountKind; title: string }[] => [
  { kind: 'spending', title: T.groupSpending },
  { kind: 'savings', title: T.groupSavings },
  { kind: 'investment', title: T.groupInvestment },
];
const num = (s: string) => parseNumberInput(s.replace(/\u202f/g, ''));

function AccountSheet({ account, entries, onClose, onSaved }: { account: Account | null; entries: number; onClose: () => void; onSaved: () => void }) {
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
    if (!name.trim()) return setError(T.accountNameNeeded);
    if (!Number.isFinite(openingBalance) || (value !== null && !Number.isFinite(value))) return setError(T.balancesNumbers);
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

  async function remove() {
    if (!account || !(await confirmAction(T.deleteAccountConfirm(account.name, entries)))) return;
    setBusy(true);
    try {
      await api.deleteAccount(account.id);
      haptic.success();
      onSaved();
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <Sheet
      title={account ? T.editAccount : T.newAccount}
      onClose={onClose}
      footer={
        <>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy} onClick={save}>{account ? T.saveChanges : T.addAccount}</button>
          {account && (
            <button className="danger" disabled={busy} onClick={remove}>
              <Icon name="delete" size={18} /> {T.deleteAccount}
            </button>
          )}
        </>
      }
    >
      <Field label={T.name}><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={T.accountPlaceholder} /></Field>
      <Segmented label={T.kind} value={kind} options={kinds()} onChange={setKind} />
      <Segmented label={T.currency} value={currency} options={[{ id: 'UZS', label: T.soms }, { id: 'USD', label: T.dollars }]} onChange={setCurrency} />
      <div className="pair">
        <Field label={T.balance}><input inputMode="decimal" value={opening} onChange={(e) => setOpening(groupDigits(e.target.value))} placeholder="0" /></Field>
        <Field label={T.on}><input type="date" value={openingDate} onChange={(e) => setOpeningDate(e.target.value)} /></Field>
      </div>
      {kind === 'investment' && (
        <Field label={T.worthNow} hint={T.worthHint}>
          <input inputMode="decimal" value={currentValue} onChange={(e) => setCurrentValue(groupDigits(e.target.value))} />
        </Field>
      )}
      <label className="toggle"><span>{T.chooseFirst}</span><input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} /></label>
      <label className="toggle"><span>{T.hideFromLists}</span><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /></label>
    </Sheet>
  );
}

export function Accounts({ version, onChanged }: { version: number; onChanged: () => void }) {
  const { data: list, error } = useLoad('accounts', () => api.accounts(), version);
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  // Home already loaded this month's overview, so the total usually shows at once.
  const { data: total } = useLoad(`overview:${thisMonth()}`, () => api.overview(thisMonth()), version);

  return (
    <>
      <div className="top"><h1>{T.accounts}</h1></div>
      <p className="lede">{T.accountsLede}</p>
      {total && (
        <section className="total-card" aria-label={T.netWorth}>
          <span>{T.netWorth}</span>
          <b>{plain(total.netWorth)}<small>{T.som}</small></b>
          <p>{T.available}: {money(total.available)}</p>
        </section>
      )}
      {error && <p className="error">{T.accountsError} {error}</p>}
      {list &&
        groups().map(({ kind, title }) => {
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
                        <span className="sub">{[account.isDefault && T.chosenFirst, account.hidden && T.hidden, account.currency === 'USD' ? T.dollars : T.soms].filter(Boolean).join(' \u00b7 ')}</span>
                      </span>
                      <span className={`amt${value < 0 ? ' out' : ''}`}>
                        {money(value, account.currency)}
                        {gain !== null && <small className={gain >= 0 ? 'in' : 'out'}>{T.gain((gain >= 0 ? '+' : '\u2212') + money(Math.abs(gain), account.currency))}</small>}
                        {gain === null && value !== balance && <small>{money(balance, account.currency)}</small>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      <button className="add" onClick={() => setEditing('new')}><Icon name="plus" size={18} /> {T.addAnAccount}</button>
      {editing && <AccountSheet account={editing === 'new' ? null : editing} entries={editing === 'new' ? 0 : list?.find((b) => b.account.id === editing.id)?.entries ?? 0} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />}
    </>
  );
}
