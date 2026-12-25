import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Transaction, User } from '../shared/types';
import { api, ApiError, thisMonth } from './api';
import { Icon } from './icons';
import { Accounts } from './screens/Accounts';
import { Toast, type Books, type ToastState } from './screens/common';
import { Entries } from './screens/Entries';
import { EntrySheet } from './screens/EntrySheet';
import { Home } from './screens/Home';
import { More } from './screens/More';
import { Onboarding } from './screens/Onboarding';
import { applyTheme, haptic, inTelegram, webApp } from './telegram';
import './styles.css';

type Tab = 'home' | 'entries' | 'accounts' | 'more';
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'entries', label: 'Entries', icon: 'list' },
  { id: 'accounts', label: 'Accounts', icon: 'wallet' },
  { id: 'more', label: 'More', icon: 'more' },
];

function App({ user, books, reload, onErased }: { user: User; books: Books; reload: () => void; onErased: () => void }) {
  const [tab, setTab] = useState<Tab>('home');
  const [month, setMonth] = useState(thisMonth());
  const [categoryId, setCategoryId] = useState('');
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null);
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  const show = (t: ToastState) => {
    clearTimeout(timer.current);
    setToast(t);
    timer.current = setTimeout(() => setToast(null), 5000);
  };
  const go = (t: Tab) => {
    haptic.tap();
    if (t !== 'entries') setCategoryId('');
    setTab(t);
    window.scrollTo(0, 0);
  };
  async function remove(t: Transaction) {
    setEditing(null);
    try {
      await api.deleteEntry(t.id);
      refresh();
      show({
        text: 'Entry deleted',
        action: { label: 'Undo', run: () => void api.restoreEntry(t.id).then(refresh).catch((e) => show({ text: e.message })) },
      });
    } catch (e) {
      show({ text: e instanceof Error ? e.message : String(e) });
    }
  }

  const canAdd = tab === 'home' || tab === 'entries';
  return (
    <>
      <main className="app">
        {tab === 'home' && (
          <Home
            month={month}
            setMonth={setMonth}
            books={books}
            version={version}
            name={user.firstName}
            onOpen={setEditing}
            onCategory={(id) => {
              setCategoryId(id);
              setTab('entries');
              window.scrollTo(0, 0);
            }}
            onAll={() => go('entries')}
          />
        )}
        {tab === 'entries' && (
          <Entries month={month} setMonth={setMonth} books={books} version={version} categoryId={categoryId} setCategoryId={setCategoryId} onOpen={setEditing} onDelete={remove} />
        )}
        {tab === 'accounts' && (
          <Accounts
            version={version}
            onChanged={() => {
              reload();
              refresh();
            }}
          />
        )}
        {tab === 'more' && <More categories={books.categories} onChanged={reload} onErased={onErased} />}
      </main>
      {canAdd && !editing && (
        <button
          className="fab"
          onClick={() => {
            haptic.tap();
            setEditing('new');
          }}
        >
          <Icon name="plus" size={22} /> Add
        </button>
      )}
      {toast && <Toast toast={toast} onDone={() => setToast(null)} />}
      <nav className="tabs" aria-label="Sections">
        <div>
          {TABS.map((t) => (
            <button key={t.id} className="tab" aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
              <Icon name={t.icon} />
              {t.label}
            </button>
          ))}
        </div>
      </nav>
      {editing && (
        <EntrySheet
          entry={editing === 'new' ? null : editing}
          books={books}
          onClose={() => setEditing(null)}
          onDelete={remove}
          onSaved={(t, created) => {
            setEditing(null);
            if (created && t.occurredOn.slice(0, 7) !== month) setMonth(t.occurredOn.slice(0, 7));
            refresh();
            show({ text: created ? 'Added' : 'Saved' });
          }}
        />
      )}
    </>
  );
}

function Root() {
  const [user, setUser] = useState<User | null>(null);
  const [books, setBooks] = useState<Books | null>(null);
  const [problem, setProblem] = useState<'outside' | 'error' | null>(null);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      const { user } = await api.me();
      const [accounts, categories] = await Promise.all([api.accounts(), api.categories()]);
      setUser(user);
      setBooks({ accounts: accounts.map((b) => b.account), categories });
      setProblem(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setProblem('outside');
      else {
        setProblem('error');
        setMessage(e instanceof Error ? e.message : String(e));
      }
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (problem === 'outside')
    return (
      <main className="onboard">
        <h1>Open this in Telegram</h1>
        <p className="lede">Expenses &amp; Income runs inside Telegram. Open the bot and tap Open app.</p>
      </main>
    );
  if (problem === 'error')
    return (
      <main className="onboard">
        <h1>Could not load</h1>
        <p className="lede">{message}</p>
        <button className="primary wide" onClick={load}>
          Try again
        </button>
      </main>
    );
  if (!user || !books)
    return (
      <main className="app">
        <div className="skeleton" aria-label="Loading" />
      </main>
    );
  if (!user.onboarded)
    return (
      <Onboarding
        name={user.firstName}
        accounts={books.accounts}
        onDone={(u) => {
          setUser(u);
          load();
        }}
      />
    );
  return (
    <App
      user={user}
      books={books}
      reload={load}
      onErased={() => {
        setUser(null);
        setBooks(null);
        load();
      }}
    />
  );
}

applyTheme();
webApp?.ready();
webApp?.expand();
if (inTelegram) {
  webApp?.disableVerticalSwipes?.();
  webApp?.setHeaderColor?.('secondary_bg_color');
  webApp?.setBackgroundColor?.('secondary_bg_color');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
