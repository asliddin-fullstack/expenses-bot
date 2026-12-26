import type { Transaction } from '../../shared/types';
import { api, money, monthIndex, plain, shiftMonth, shortDate, today } from '../api';
import { useLoad } from '../cache';
import { T } from '../i18n';
import { Donut, SLICE_COLORS, TileStar } from '../charts';
import { Icon } from '../icons';
import { Empty, EntryRow, MonthSwitcher, type Books } from './common';

function Comparison({ now, before, month }: { now: number; before: number; month: string }) {
  const last = monthIndex(shiftMonth(month, -1));
  if (!before) return null;
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return <p className="compare">{T.sameAs(last)}</p>;
  const less = pct < 0;
  return (
    <p className={`compare ${less ? 'good' : 'bad'}`}>
      <Icon name={less ? 'arrow-down' : 'arrow-up'} size={16} />
      {(less ? T.lessThan : T.moreThan)(Math.abs(pct), last, money(before))}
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
  const { data, error } = useLoad(`overview:${month}`, () => api.overview(month), version);

  return (
    <>
      <div className="top">
        <div className="hello">
          {name && <span className="avatar" aria-hidden="true">{[...name][0].toUpperCase()}</span>}
          <span><b>{T.hi(name)}</b><small>{shortDate(today())}</small></span>
        </div>
        <MonthSwitcher month={month} setMonth={setMonth} compact />
      </div>
      {error && <p className="error">{T.overviewError} {error}</p>}
      {!data && !error && <div className="skeleton home-skeleton" aria-label={T.loading} />}
      {data && (
        <>
          <section className="hero" aria-label={T.spendingThisMonth}>
            <TileStar />
            <span className="hero-label">{T.spentIn(monthIndex(month))}</span>
            <span className="hero-number">{plain(data.expense)}<small>{T.som}</small></span>
            <Comparison now={data.expense} before={data.lastMonthExpense} month={month} />
            <dl className="facts">
              <div><dt>{T.available}</dt><dd>{money(data.available)}</dd></div>
              <div><dt>{T.netWorth}</dt><dd>{money(data.netWorth)}</dd></div>
              <div><dt>{T.earned}</dt><dd>{money(data.income)}</dd></div>
              <div><dt>{T.putAside}</dt><dd>{money(data.toSavings)}</dd></div>
            </dl>
          </section>

          <section>
            <h2>{T.whereItWent}</h2>
            {data.byCategory.length === 0 ? (
              <Empty icon="overview" title={T.noSpendingIn(monthIndex(month))}>{T.noSpendingHint}</Empty>
            ) : (
              <div className={data.byCategory.length > 5 ? 'spend stack' : 'spend'}>
                <div className="ring">
                  <Donut values={data.byCategory.map((c) => c.amountUzs)} label={data.byCategory.map((c) => `${c.name} ${Math.round((c.amountUzs / data.expense) * 100)}%`).join(', ')} />
                  <div className="ring-total"><b>{Math.round((data.byCategory[0].amountUzs / data.expense) * 100)}%</b><span>{data.byCategory[0].name}</span></div>
                </div>
                <ul className="legend">
                  {data.byCategory.map((c, i) => (
                    <li key={c.categoryId}>
                      <button onClick={() => onCategory(c.categoryId)}>
                        <i style={{ background: SLICE_COLORS[i % SLICE_COLORS.length] }} />
                        <b>{c.name}</b>
                        <span>{plain(c.amountUzs)}</span>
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
                <h2>{T.latest}</h2>
                <button className="link" onClick={onAll}>{T.allEntries}</button>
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
