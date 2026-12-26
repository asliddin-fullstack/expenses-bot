import { useEffect, useState } from 'react';

/** What each screen last loaded, so going back to it is instant while it refreshes quietly. */
const memory = new Map<string, unknown>();

export function remember<T>(key: string, value: T): T {
  memory.set(key, value);
  return value;
}
export function recall<T>(key: string): T | undefined {
  return memory.get(key) as T | undefined;
}
export function forgetAll() {
  memory.clear();
}

/** Shows the remembered value for `key` at once, then loads a fresh one. `version` bumps force a reload. */
export function useLoad<T>(key: string, load: () => Promise<T>, version: number, delayMs = 0) {
  const [data, setData] = useState<T | null>(() => recall<T>(key) ?? null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setData(recall<T>(key) ?? null);
    setError('');
    const t = setTimeout(() => {
      load()
        .then((v) => live && setData(remember(key, v)))
        .catch((e) => live && setError(e instanceof Error ? e.message : String(e)));
    }, delayMs);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // key captures everything load depends on, so load itself is left out of the dependencies
  }, [key, version]);
  return { data, error };
}
