import { useState } from 'react';
import { LANGUAGES, type Language } from '../../shared/types';
import { DICTS } from '../i18n';
import { StarMark } from '../charts';
import { haptic, useMainButton } from '../telegram';

/** The first screen: pick a language. The page itself switches as you tap, so you see what you get. */
export function LanguagePicker({ initial, onPick }: { initial: Language; onPick: (l: Language) => Promise<void> }) {
  const [lang, setLang] = useState<Language>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const d = DICTS[lang];

  async function go() {
    setBusy(true);
    setError('');
    try {
      await onPick(lang);
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  const native = useMainButton(d.continue, go, { busy });

  return (
    <main className="onboard" lang={lang}>
      <StarMark />
      <h1>{d.chooseLanguage}</h1>
      <div className="languages" role="radiogroup" aria-label={d.language}>
        {LANGUAGES.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={lang === l} className="language" lang={l} onClick={() => { haptic.tap(); setLang(l); }}>
            <span>{DICTS[l].languageName}</span>
            <span className="tick" aria-hidden="true" />
          </button>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {!native && (
        <button className="primary wide" disabled={busy} onClick={go}>
          {d.continue}
        </button>
      )}
    </main>
  );
}
