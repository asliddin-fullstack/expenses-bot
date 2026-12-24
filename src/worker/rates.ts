import type { Repo } from './db/repo';

/** Official CBU USD→UZS rate for a date; cached in the repo; falls back to the latest earlier cached rate. */
export type FetchUrl = (url: string) => Promise<Response>;

export async function usdRate(repo: Repo, date: string, fetchFn: FetchUrl = (u) => fetch(u)): Promise<number> {
  const cached = await repo.getRate(date);
  if (cached !== null) return cached;
  try {
    const res = await fetchFn(`https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/${date}/`);
    if (!res.ok) throw new Error(`cbu ${res.status}`);
    const body = (await res.json()) as { Rate?: string }[];
    const rate = Number(body[0]?.Rate);
    if (!Number.isFinite(rate) || rate <= 0) throw new Error('cbu: bad rate');
    await repo.putRate(date, rate);
    return rate;
  } catch {
    const fallback = await repo.latestRateOnOrBefore(date);
    if (fallback !== null) return fallback;
    throw new Error('no USD rate');
  }
}
