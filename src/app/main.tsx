import { Fragment, StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Language, Transaction, User } from '../shared/types';
import { api, ApiError, thisMonth } from './api';
import { forgetAll, remember } from './cache';
import { guessLanguage, setLanguage, T } from './i18n';
import { Icon } from './icons';
import { LanguagePicker } from './screens/LanguagePicker';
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
const tabs = (): { id: Tab; label: string; icon: string }[] => [
  { id: 'home', label: T.tabHome, icon: 'home' },
  { id: 'entries', label: T.tabEntries, icon: 'list' },
  { id: 'accounts', label: T.tabAccounts, icon: 'wallet' },
  { id: 'more', label: T.tabMore, icon: 'more' },
];

function App({ user, books, reload, onErased, onLanguage, startTab = 'home' }: { user: User; books: Books; reload: () => void; onErased: () => void; onLanguage: (l: Language) => void; startTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(startTab);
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
        text: T.entryDeleted,
        action: { label: T.undo, run: () => void api.restoreEntry(t.id).then(refresh).catch((e) => show({ text: e.message })) },
      });
    } catch (e) {
      show({ text: e instanceof Error ? e.message : String(e) });
    }
  }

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
            onDelete={remove}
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
        {tab === 'more' && <More books={books} version={version} onChanged={reload} onErased={onErased} onLanguage={onLanguage} onRepeatChanged={(stopped) => { refresh(); show({ text: stopped ? T.stopped : T.saved }); }} />}
      </main>
      {toast && <Toast toast={toast} onDone={() => setToast(null)} />}
      <nav className="tabs" aria-label={T.sections}>
        <div>
          {tabs().map((t, i) => (
            <Fragment key={t.id}>
              {i === 2 &&
                (
                  <button
                    className="fab"
                    aria-label={T.add}
                    disabled={!!editing}
                    onClick={() => {
                      haptic.tap();
                      setEditing('new');
                    }}
                  >
                    <Icon name="plus" size={26} />
                  </button>
                )}
              <button className="tab" aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
                <Icon name={t.icon} />
                {t.label}
              </button>
            </Fragment>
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
            show({ text: created ? T.added : T.saved });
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
  const [lang, setLang] = useState<Language>(() => {
    const guess = guessLanguage(webApp?.initDataUnsafe?.user?.language_code);
    setLanguage(guess);
    return guess;
  });
  const [switched, setSwitched] = useState(false);
  const applyLanguage = (l: Language) => {
    setLanguage(l);
    setLang(l);
  };

  const load = useCallback(async () => {
    try {
      const { user, accounts, categories, overview } = await api.boot();
      if (user.language) applyLanguage(user.language);
      remember('accounts', accounts);
      remember(`overview:${overview.month}`, overview);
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
        <h1>{T.openInTelegram}</h1>
        <p className="lede">{T.runsInTelegram}</p>
      </main>
    );
  if (problem === 'error')
    return (
      <main className="onboard">
        <h1>{T.couldNotLoad}</h1>
        <p className="lede">{message}</p>
        <button className="primary wide" onClick={load}>
          {T.tryAgain}
        </button>
      </main>
    );
  if (!user || !books)
    return (
      <main className="app">
        <div className="skeleton" aria-label={T.loading} />
      </main>
    );
  if (!user.language)
    return (
      <LanguagePicker
        initial={lang}
        onPick={async (l) => {
          const res = await api.setLanguage(l);
          applyLanguage(l);
          setUser(res.user);
          await load();
        }}
      />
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
      key={lang}
      startTab={switched ? 'more' : 'home'}
      onLanguage={(l) => {
        api.setLanguage(l).then((res) => {
          forgetAll(); // starter names change with the language
          applyLanguage(l);
          setSwitched(true);
          setUser(res.user);
          load();
        });
      }}
      user={user}
      books={books}
      reload={load}
      onErased={() => {
        forgetAll();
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
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
