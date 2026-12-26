import { useState } from 'react';
import type { Category, Recurring } from '../../shared/types';
import { parseNumberInput } from '../../shared/number';
import type { Language } from '../../shared/types';
import { LANGUAGES } from '../../shared/types';
import { api, groupDigits, money, shortDate } from '../api';
import { useLoad } from '../cache';
import { DICTS, language, T } from '../i18n';
import { CATEGORY_ICONS, Icon } from '../icons';
import { confirmAction, haptic } from '../telegram';
import { Field, Segmented, Sheet, type Books } from './common';
import { everyOptions } from './EntrySheet';

function CategorySheet({ category, onClose, onSaved }: { category: Category | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(category?.name ?? '');
  const [type, setType] = useState<Category['type']>(category?.type ?? 'expense');
  const [icon, setIcon] = useState(category?.icon ?? 'other');
  const [hidden, setHidden] = useState(category?.hidden ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!name.trim()) return setError(T.categoryNameNeeded);
    setBusy(true);
    try {
      if (category) await api.updateCategory(category.id, { name: name.trim(), icon, hidden });
      else await api.createCategory({ name: name.trim(), type, icon, hidden });
      onSaved();
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <Sheet
      title={category ? T.editCategory : T.newCategory}
      onClose={onClose}
      footer={
        <>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy} onClick={save}>{category ? T.saveChanges : T.addCategory}</button>
        </>
      }
    >
      {!category && <Segmented label={T.type} value={type} options={[{ id: 'expense', label: T.filterSpending }, { id: 'income', label: T.income }]} onChange={setType} />}
      <Field label={T.name}><input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder={T.categoryPlaceholder} /></Field>
      <div className="field">
        <span>{T.icon}</span>
        <div className="icons" role="radiogroup" aria-label={T.icon}>
          {CATEGORY_ICONS.map((i) => (
            <button key={i} type="button" role="radio" aria-checked={icon === i} aria-label={i.replace('-', ' ')} onClick={() => { haptic.tap(); setIcon(i); }}><Icon name={i} /></button>
          ))}
        </div>
      </div>
      <label className="toggle"><span>{T.hideWhenAdding}</span><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /></label>
    </Sheet>
  );
}

function RecurringSheet({ rule, books, onClose, onSaved }: { rule: Recurring; books: Books; onClose: () => void; onSaved: (stopped: boolean) => void }) {
  const [amount, setAmount] = useState(groupDigits(String(rule.amount)));
  const [every, setEvery] = useState(rule.every);
  const [description, setDescription] = useState(rule.description);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const currency = books.accounts.find((x) => x.id === rule.accountId)?.currency ?? 'UZS';

  async function run(work: () => Promise<unknown>, stopped: boolean) {
    setBusy(true);
    try {
      await work();
      haptic.success();
      onSaved(stopped);
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  const save = () => {
    const a = parseNumberInput(amount.replace(/\u202f/g, ''));
    if (a === null || !Number.isFinite(a) || a <= 0) return setError(T.amountPositive);
    run(() => api.updateRecurring(rule.id, { amount: a, every, description: description.trim() }), false);
  };
  const stop = async () => {
    if (await confirmAction(T.stopConfirm)) run(() => api.deleteRecurring(rule.id), true);
  };

  return (
    <Sheet
      title={T.editRepeating}
      onClose={onClose}
      footer={
        <>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy} onClick={save}>{T.saveChanges}</button>
          <button className="danger" disabled={busy} onClick={stop}><Icon name="delete" size={18} /> {T.stopRepeating}</button>
        </>
      }
    >
      <Field label={`${T.amount}, ${currency === 'USD' ? '$' : T.som}`}><input inputMode="decimal" value={amount} onChange={(e) => setAmount(groupDigits(e.target.value))} /></Field>
      <Segmented label={T.repeat} value={every} options={everyOptions()} onChange={setEvery} />
      <Field label={T.note}><input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} /></Field>
      <p className="hint">{T.nextOn(shortDate(rule.nextOn))}</p>
    </Sheet>
  );
}

function RepeatingList({ books, version, onChanged }: { books: Books; version: number; onChanged: (stopped: boolean) => void }) {
  const { data } = useLoad('recurring', () => api.recurring(), version);
  const [open, setOpen] = useState<Recurring | null>(null);
  const label = (e: Recurring['every']) => everyOptions().find((o) => o.id === e)!.label;
  return (
    <section>
      <h2>{T.repeating}</h2>
      {data && !data.length && (
        <div className="note">
          <Icon name="repeat" size={20} />
          <p>{T.repeatingEmpty}</p>
        </div>
      )}
      {!!data?.length && (
        <ul className="rows">
          {data.map((r) => {
            const cat = books.categories.find((c) => c.id === r.categoryId);
            const currency = books.accounts.find((x) => x.id === r.accountId)?.currency ?? 'UZS';
            return (
              <li key={r.id}>
                <button className="row" onClick={() => setOpen(r)}>
                  <span className="badge"><Icon name={cat?.icon ?? 'repeat'} /></span>
                  <span className="row-main">
                    <span className="title">{r.description || cat?.name || (r.type === 'income' ? T.income : T.expense)}</span>
                    <span className="sub">{label(r.every)} · {T.nextOn(shortDate(r.nextOn))}</span>
                  </span>
                  <span className={`amt ${r.type === 'income' ? 'in' : 'out'}`}>{r.type === 'income' ? '+' : '\u2212'}{money(r.amount, currency)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {open && <RecurringSheet rule={open} books={books} onClose={() => setOpen(null)} onSaved={(stopped) => { setOpen(null); onChanged(stopped); }} />}
    </section>
  );
}

export function More({ books, version, onChanged, onErased, onLanguage, onRepeatChanged }: { books: Books; version: number; onChanged: () => void; onErased: () => void; onLanguage: (l: Language) => void; onRepeatChanged: (stopped: boolean) => void }) {
  const categories = books.categories;
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [erasing, setErasing] = useState(false);
  const [error, setError] = useState('');

  async function erase() {
    if (!(await confirmAction(T.eraseConfirm))) return;
    setErasing(true);
    try {
      await api.eraseMe();
      localStorage.clear();
      haptic.success();
      onErased();
    } catch (e) {
      setErasing(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const group = (type: Category['type'], title: string) => (
    <section>
      <h2>{title}</h2>
      <ul className="rows">
        {categories.filter((c) => c.type === type).map((c) => (
          <li key={c.id}>
            <button className={`row${c.hidden ? ' dim' : ''}`} onClick={() => setEditing(c)}>
              <span className="badge"><Icon name={c.icon} /></span>
              <span className="row-main"><span className="title">{c.name}</span>{c.hidden && <span className="sub">{T.hidden}</span>}</span>
              <Icon name="chevron-right" size={18} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <>
      <div className="top"><h1>{T.more}</h1></div>
      <section>
        <h2>{T.language}</h2>
        <Segmented label={T.language} value={language()} options={LANGUAGES.map((l) => ({ id: l, label: DICTS[l].languageName }))} onChange={onLanguage} />
      </section>
      <RepeatingList books={books} version={version} onChanged={onRepeatChanged} />
      {group('expense', T.spendingCategories)}
      {group('income', T.incomeCategories)}
      <button className="add" onClick={() => setEditing('new')}><Icon name="plus" size={18} /> {T.addACategory}</button>

      <section>
        <h2>{T.yourData}</h2>
        <div className="note">
          <Icon name="lock" size={20} />
          <p>{T.privacy}</p>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="danger wide" disabled={erasing} onClick={erase}>
          <Icon name="delete" size={18} /> {erasing ? T.erasing : T.eraseAll}
        </button>
      </section>
      {editing && <CategorySheet category={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />}
    </>
  );
}
