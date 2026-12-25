import { useEffect, useState } from 'react';
import type { Transaction } from '../../shared/types';
import { api, money, monthOnly, shiftMonth, type Overview } from '../api';
import { Donut, SLICE_COLORS } from '../charts';
import { Icon } from '../icons';
import { Empty, EntryRow, MonthSwitcher, type Books } from './common';

function Comparison({ now, before, month }: { now: number; before: number; month: string }) {
  const last = monthOnly(shiftMonth(month, -1));
  if (!before) return <p className="compare">Nothing recorded for {last} to compare with.</p>;
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return <p className="compare">About the same as {last}.</p>;
  const less = pct < 0;
  return (
    <p className={`compare ${less ? 'good' : 'bad'}`}>
      <Icon name={less ? 'arrow-down' : 'arrow-up'} size={16} />
      {Math.abs(pct)}% {less ? 'less' : 'more'} than {last} ({money(before)})
    </p>
  );
}

export function Home({ month, setMonth, books, version, name, onOpen, onCategory, onAll }: {
  month: string;
  setMonth: (m: string) => void;
  books: Books;
  version: number;
  name: string;
  onOpen: (t: Transaction) => void;
  onCategory: (categoryId: string) => void;
  onAll: () => void;
}) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setError('');
    api.overview(month).then(setData).catch((e) => setError(e.message));
  }, [month, version]);

  return (
    <>
      <div className="top">
        <span className="hello">{name ? `Hi, ${name}` : 'Hi'}</span>
        <MonthSwitcher month={month} setMonth={setMonth} />
      </div>
      {error && <p className="error">Could not load your overview. {error}</p>}
      {!data && !error && <div className="skeleton" aria-label="Loading" />}
      {data && (
        <>
          <section className="hero" aria-label="Spending this month">
            <span className="hero-label">Spent in {monthOnly(month)}</span>
            <span className="hero-number">{money(data.expense)}</span>
            <Comparison now={data.expense} before={data.lastMonthExpense} month={month} />
          </section>

          <dl className="facts">
            <div><dt>Available now</dt><dd>{money(data.available)}</dd></div>
            <div><dt>Net worth</dt><dd>{money(data.netWorth)}</dd></div>
            <div><dt>Earned</dt><dd className="in">{money(data.income)}</dd></div>
            <div><dt>Put aside</dt><dd className="move">{money(data.toSavings)}</dd></div>
          </dl>

          <section>
            <h2>Where it went</h2>
            {data.byCategory.length === 0 ? (
              <Empty icon="overview" title={`No spending in ${monthOnly(month)} yet`}>Tap Add to record an expense. It shows up here by category.</Empty>
            ) : (
              <div className="spend">
                <Donut values={data.byCategory.map((c) => c.amountUzs)} />
                <ul className="legend">
                  {data.byCategory.map((c, i) => (
                    <li key={c.categoryId}>
                      <button onClick={() => onCategory(c.categoryId)}>
                        <i style={{ background: SLICE_COLORS[i % SLICE_COLORS.length] }} />
                        <b>{c.name}</b>
                        <span>{money(c.amountUzs)}</span>
                        <em>{Math.round((c.amountUzs / data.expense) * 100)}%</em>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {data.recent.length > 0 && (
            <section>
              <div className="section-head">
                <h2>Latest</h2>
                <button className="link" onClick={onAll}>All entries</button>
              </div>
              <ul className="rows">
                {data.recent.map((t) => <EntryRow key={t.id} t={t} books={books} onOpen={() => onOpen(t)} />)}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}
