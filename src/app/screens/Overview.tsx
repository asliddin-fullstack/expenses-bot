import { useEffect, useState } from 'react';
import { api, money, type Overview as Data } from '../api';
import { Donut, SLICE_COLORS } from '../charts';
import { EntryRow, MonthSwitcher, type ScreenProps } from './common';

export function Overview({ month, setMonth, accounts, categories, version, onOpen }: ScreenProps) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setError('');
    api.overview(month).then(setData).catch((e) => setError(e.message));
  }, [month, version]);

  return (
    <>
      <MonthSwitcher month={month} setMonth={setMonth} />
      {error && <p className="error">Could not load the overview: {error}</p>}
      {data && (
        <>
          <div className="worth">
            <div className="label">Available now</div>
            <div className="big">
              {data.available.toLocaleString('en-US')}
              <small>UZS</small>
            </div>
            <div className="second">
              Net worth <strong>{money(data.netWorth)}</strong>
            </div>
          </div>

          <div className="flows">
            <div>
              <span>In</span>
              <strong className="in">{data.income.toLocaleString('en-US')}</strong>
            </div>
            <div>
              <span>Out</span>
              <strong className="out">{data.expense.toLocaleString('en-US')}</strong>
            </div>
            <div>
              <span>Saved away</span>
              <strong className="move">{data.toSavings.toLocaleString('en-US')}</strong>
            </div>
          </div>

          {data.needsAttention.length > 0 && (
            <section>
              <h2>Needs your attention</h2>
              <ul className="rows attention">
                {data.needsAttention.map((t) => (
                  <EntryRow key={t.id} t={t} accounts={accounts} categories={categories} onOpen={() => onOpen({ ...t, postLink: null })} />
                ))}
              </ul>
            </section>
          )}

          <section>
            <h2>Where the money went</h2>
            {data.byCategory.length === 0 ? (
              <p className="empty">No expenses this month yet. Post one in your channel and it shows up here.</p>
            ) : (
              <div className="spend">
                <Donut values={data.byCategory.map((c) => c.amountUzs)} />
                <ul className="legend">
                  {data.byCategory.map((c, i) => (
                    <li key={c.categoryId}>
                      <i style={{ background: SLICE_COLORS[i % SLICE_COLORS.length] }} />
                      <b>{c.name}</b>
                      <span>{c.amountUzs.toLocaleString('en-US')}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
