import { useState } from 'react';
import type { Account, User } from '../../shared/types';
import { parseNumberInput } from '../../shared/number';
import { api, groupDigits } from '../api';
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
      if (v !== null && !Number.isFinite(v)) return setError(`${a.name}: enter a number, or leave it empty.`);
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
  const native = useMainButton(step === 'hello' ? 'Get started' : busy ? 'Saving' : 'Start tracking', next, { busy });

  return (
    <main className="onboard">
      {step === 'hello' ? (
        <>
          <StarMark />
          <h1>{name ? `Welcome, ${name}` : 'Welcome'}</h1>
          <p className="lede">Keep track of what you earn, spend and save, in so&rsquo;m and dollars. Adding an entry takes a few seconds.</p>
          <ul className="points">
            <li>See where your money goes each month</li>
            <li>Know what you have in cash, on cards and in savings</li>
            <li>Private to you. Free.</li>
          </ul>
        </>
      ) : (
        <>
          <h1>What do you have today?</h1>
          <p className="lede">Rough numbers are fine. You can change them later in Accounts.</p>
          {starters.map((a) => (
            <label className="field big" key={a.id}>
              <span>{a.name}</span>
              <span className="with-unit">
                <input inputMode="decimal" placeholder="0" value={values[a.id] ?? ''} onChange={(e) => setValues({ ...values, [a.id]: groupDigits(e.target.value) })} />
                <span>{a.currency === 'USD' ? '$' : 'so\u2019m'}</span>
              </span>
            </label>
          ))}
          {error && <p className="error" role="alert">{error}</p>}
        </>
      )}
      {!native && (
        <button className="primary wide" disabled={busy} onClick={next}>
          {step === 'hello' ? 'Get started' : busy ? 'Saving' : 'Start tracking'}
        </button>
      )}
    </main>
  );
}
