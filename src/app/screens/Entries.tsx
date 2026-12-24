import { useEffect, useMemo, useState } from 'react';
import { api, dayLabel, type Entry } from '../api';
import { Icon } from '../icons';
import { EntryRow, MonthSwitcher, type ScreenProps } from './common';

const TYPES = [
  { id: '', label: 'All' },
  { id: 'expense', label: 'Expenses' },
  { id: 'income', label: 'Income' },
  { id: 'transfer', label: 'Transfers' },
];

export function Entries({ month, setMonth, accounts, categories, version, onOpen }: ScreenProps) {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [list, setList] = useState<Entry[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      api.entries({ month, search: search.trim(), type, categoryId }).then(setList).catch((e) => setError(e.message));
    }, search ? 250 : 0);
    return () => clearTimeout(t);
  }, [month, search, type, categoryId, version]);

  const days = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const e of list ?? []) map.set(e.occurredOn, [...(map.get(e.occurredOn) ?? []), e]);
    return [...map];
  }, [list]);
  const visibleCats = categories.filter((c) => !c.hidden && (!type || type === c.type));

  return (
    <>
      <MonthSwitcher month={month} setMonth={setMonth} />
      <label className="search">
        <Icon name="search" size={18} />
        <input type="search" placeholder="Search entries" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search entries" />
      </label>
      <div className="chips" role="group" aria-label="Type">
        {TYPES.map((t) => (
          <button key={t.id} className="chip" aria-pressed={type === t.id} onClick={() => { setType(t.id); setCategoryId(''); }}>
            {t.label}
          </button>
        ))}
      </div>
      {type !== 'transfer' && (
        <div className="chips" role="group" aria-label="Category">
          {visibleCats.map((c) => (
            <button key={c.id} className="chip" aria-pressed={categoryId === c.id} onClick={() => setCategoryId(categoryId === c.id ? '' : c.id)}>
              {c.name}
            </button>
          ))}
        </div>
      )}
      {error && <p className="error">Could not load entries: {error}</p>}
      {list && list.length === 0 && <p className="empty">{search || type || categoryId ? 'Nothing matches these filters.' : 'No entries this month yet.'}</p>}
      {days.map(([day, entries]) => (
        <div key={day}>
          <div className="day">{dayLabel(day)}</div>
          <ul className="rows">
            {entries.map((e) => (
              <EntryRow key={e.id} t={e} accounts={accounts} categories={categories} onOpen={() => onOpen(e)} />
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}
