import { useState } from 'react';
import type { Account, User } from '../../shared/types';
import { parseNumberInput } from '../../shared/number';
import { api, groupDigits } from '../api';
import { T } from '../i18n';
import { StarMark } from '../charts';
import { haptic, useMainButton } from '../telegram';

const num = (s: string) => parseNumberInput(s.replace(/\u202f/g, ''));

export function Onboarding({ name, accounts, onDone }: { name: string; accounts: Account[]; onDone: (u: User) => void }) {
  const [step, setStep] = useState<'hello' | 'balances'>('hello');
  const starters = accounts.filter((a) => a.kind === 'spending' && !a.hidden).slice(0, 3);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function finish() {
    const balances = [];
    for (const a of starters) {
      const v = num(values[a.id] ?? '');
      if (v !== null && !Number.isFinite(v)) return setError(T.enterNumberOrEmpty(a.name));
      balances.push({ accountId: a.id, amount: v ?? 0 });
    }
    setBusy(true);
    try {
      const { user } = await api.onboard(balances);
      haptic.success();
      onDone(user);
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const next = () => (step === 'hello' ? setStep('balances') : finish());
  const native = useMainButton(step === 'hello' ? T.getStarted : busy ? T.saving : T.startTracking, next, { busy });

  return (
    <main className="onboard">
      {step === 'hello' ? (
        <>
          <StarMark />
          <h1>{T.welcome(name)}</h1>
          <p className="lede">{T.welcomeLede}</p>
          <ul className="points">
            <li>{T.point1}</li>
            <li>{T.point2}</li>
            <li>{T.point3}</li>
          </ul>
        </>
      ) : (
        <>
          <h1>{T.whatToday}</h1>
          <p className="lede">{T.roughNumbers}</p>
          {starters.map((a) => (
            <label className="field big" key={a.id}>
              <span>{a.name}</span>
              <span className="with-unit">
                <input inputMode="decimal" placeholder="0" value={values[a.id] ?? ''} onChange={(e) => setValues({ ...values, [a.id]: groupDigits(e.target.value) })} />
                <span>{a.currency === 'USD' ? '$' : T.som}</span>
              </span>
            </label>
          ))}
          {error && <p className="error" role="alert">{error}</p>}
        </>
      )}
      {!native && (
        <button className="primary wide" disabled={busy} onClick={next}>
          {step === 'hello' ? T.getStarted : busy ? T.saving : T.startTracking}
        </button>
      )}
    </main>
  );
}
