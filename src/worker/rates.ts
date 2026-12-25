import type { RateStore } from './db/repo';

export type FetchUrl = (url: string) => Promise<Response>;

/** Last resort when CBU is unreachable and nothing is cached yet, so saving is never blocked. */
export const FALLBACK_USD_UZS = 12850;
const TIMEOUT_MS = 5000;

const today = () => new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10);

/**
 * Official CBU USD→UZS rate for a date, cached in the repo. If CBU fails: the latest cached rate
 * on or before the date, else the nearest later one, else FALLBACK_USD_UZS. Never throws.
 */
export async function usdRate(repo: RateStore, date: string, fetchFn: FetchUrl = (u) => fetch(u, { signal: AbortSignal.timeout(TIMEOUT_MS) })): Promise<number> {
  const cached = await repo.getRate(date).catch(() => null);
  if (cached !== null) return cached;
  try {
    const res = await fetchFn(`https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/${date}/`);
    if (!res.ok) throw new Error(`cbu ${res.status}`);
    const body = (await res.json()) as { Rate?: string }[];
    const rate = Number(body[0]?.Rate);
    if (!Number.isFinite(rate) || rate <= 0) throw new Error('cbu: bad rate');
    // CBU answers future dates with today's rate; caching that would pin it forever.
    if (date <= today()) await repo.putRate(date, rate).catch(() => {});
    return rate;
  } catch {
    const before = await repo.latestRateOnOrBefore(date).catch(() => null);
    if (before !== null) return before;
    const after = await repo.earliestRateAfter(date).catch(() => null);
    return after ?? FALLBACK_USD_UZS;
  }
}
