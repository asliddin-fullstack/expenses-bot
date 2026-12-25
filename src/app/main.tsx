import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Account, Category } from '../shared/types';
import { api, ApiError, thisMonth, today, webApp, type Entry } from './api';
import { Icon } from './icons';
import { Accounts } from './screens/Accounts';
import { Categories } from './screens/Categories';
import { EntryEditor } from './screens/EntryEditor';
import { Entries } from './screens/Entries';
import { Overview } from './screens/Overview';
import './styles.css';

type Tab = 'overview' | 'entries' | 'accounts' | 'categories';
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'overview', label: 'Overview', icon: 'overview' },
  { id: 'entries', label: 'Entries', icon: 'list' },
  { id: 'accounts', label: 'Accounts', icon: 'wallet' },
  { id: 'categories', label: 'Categories', icon: 'tag' },
];

/** A blank entry for the Add form: today, the default account, nothing else filled in. */
function blankEntry(accounts: Account[]): Entry {
  const account = accounts.find((a) => a.isDefault) ?? accounts[0];
  return {
    id: '', postId: null, type: 'expense', amount: null, currency: account?.currency ?? 'UZS', amountUzs: null, rate: null,
    accountId: account?.id ?? '', toAccountId: null, toAmount: null, toCurrency: null, categoryId: null, description: '',
    occurredOn: today(), status: 'pending', manuallyEdited: true, deletedAt: null, imported: false, questionMessageId: null,
    createdAt: '', postLink: null,
  };
}

function App() {
  const [tab, setTab] = useState<Tab>('overview');
  const [month, setMonth] = useState(thisMonth());
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    api.accounts().then((list) => setAccounts(list.map((b) => b.account))).catch(() => {});
    api.categories().then(setCategories).catch(() => {});
  }, [version]);

  const shared = { month, setMonth, accounts, categories, version, onOpen: setEditing };
  return (
    <>
      <main className="app">
        {tab === 'overview' && <Overview {...shared} />}
        {tab === 'entries' && <Entries {...shared} />}
        {tab === 'accounts' && <Accounts version={version} onChanged={refresh} />}
        {tab === 'categories' && <Categories categories={categories} onChanged={refresh} />}
      </main>
      {(tab === 'overview' || tab === 'entries') && (
        <button className="fab" disabled={!accounts.length} onClick={() => setEditing(blankEntry(accounts))}>
          <Icon name="plus" size={20} /> Add
        </button>
      )}
      <div className="tabs">
        <nav aria-label="Sections">
          {TABS.map((t) => (
            <button key={t.id} className="tab" aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
              <Icon name={t.icon} />
              {t.label}
            </button>
          ))}
        </nav>
      </div>
      {editing && (
        <EntryEditor
          entry={editing}
          accounts={accounts}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
        />
      )}
    </>
  );
}

function Root() {
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    api.categories().catch((e) => {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) setBlocked(true);
    });
  }, []);
  if (blocked) return <p className="notice">Open this app from the menu button in your Telegram bot.</p>;
  return <App />;
}

webApp?.ready();
webApp?.expand();
webApp?.setHeaderColor?.('#141a2e');
webApp?.setBackgroundColor?.('#141a2e');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
