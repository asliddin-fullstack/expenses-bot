import { useEffect, useMemo, useState } from 'react';
import type { Transaction } from '../../shared/types';
import { api, dayLabel, money } from '../api';
import { Icon } from '../icons';
import { Chips, Empty, EntryRow, MonthSwitcher, type Books } from './common';

const TYPES = [
  { id: '', label: 'All' },
  { id: 'expense', label: 'Spending' },
  { id: 'income', label: 'Income' },
  { id: 'transfer', label: 'Transfers' },
];

export function Entries({ month, setMonth, books, version, categoryId, setCategoryId, onOpen, onDelete }: {
  month: string;
  setMonth: (m: string) => void;
  books: Books;
  version: number;
  categoryId: string;
  setCategoryId: (id: string) => void;
  onOpen: (t: Transaction) => void;
  onDelete: (t: Transaction) => void;
}) {
  const [search, setSearch] = useState('');
  const [type, setType] = useState(categoryId ? 'expense' : '');
  const [list, setList] = useState<Transaction[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      api.entries({ month, search: search.trim(), type, categoryId })
        .then((l) => live && setList(l))
        .catch((e) => live && setError(e.message));
    }, search ? 250 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [month, search, type, categoryId, version]);

  const days = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const e of list ?? []) map.set(e.occurredOn, [...(map.get(e.occurredOn) ?? []), e]);
    return [...map].map(([day, entries]) => ({ day, entries, spent: entries.filter((e) => e.type === 'expense').reduce((s, e) => s + e.amountUzs, 0) }));
  }, [list]);
  const cats = books.categories.filter((c) => !c.hidden && (!type || type === c.type));
  const filtered = !!(search || type || categoryId);

  return (
    <>
      <div className="top">
        <h1>Entries</h1>
        <MonthSwitcher month={month} setMonth={setMonth} />
      </div>
      <label className="search">
        <Icon name="search" size={18} />
        <input type="search" placeholder="Search notes" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search notes" />
      </label>
      <Chips label="Type" value={type} onChange={(v) => { setType(v); setCategoryId(''); }} options={TYPES} />
      {type !== 'transfer' && cats.length > 0 && (
        <Chips label="Category" value={categoryId} onChange={(id) => setCategoryId(categoryId === id ? '' : id)} options={cats.map((c) => ({ id: c.id, label: c.name }))} />
      )}
      {error && <p className="error">Could not load entries. {error}</p>}
      {list && list.length === 0 &&
        (filtered ? (
          <Empty icon="search" title="Nothing matches">Try another word or clear the filters.</Empty>
        ) : (
          <Empty icon="list" title="No entries this month">Tap Add to record what you spent or earned.</Empty>
        ))}
      {days.map(({ day, entries, spent }) => (
        <section key={day} className="day-group">
          <div className="day">
            <span>{dayLabel(day)}</span>
            {spent > 0 && <span>{money(spent)}</span>}
          </div>
          <ul className="rows">
            {entries.map((e) => <EntryRow key={e.id} t={e} books={books} onOpen={() => onOpen(e)} onDelete={() => onDelete(e)} />)}
          </ul>
        </section>
      ))}
      {list && list.length > 0 && <p className="hint">Swipe an entry to the left to delete it.</p>}
    </>
  );
}
