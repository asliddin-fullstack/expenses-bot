import { describe, expect, it } from 'vitest';
import { SupabaseRepo } from '../../src/worker/db/supabase-repo';

/** Minimal stand-in for the PostgREST builder: serves rows 1000 at a time like the hosted API. */
function fakeDb(total: number) {
  const rows = Array.from({ length: total }, (_, i) => ({ id: `t${i}`, amount: '1', amount_uzs: '1', to_amount: null, rate: null }));
  const builder = () => {
    let range: [number, number] = [0, 999];
    const b = {
      select: () => b, is: () => b, gte: () => b, lte: () => b, ilike: () => b, eq: () => b, in: () => b, order: () => b, limit: () => b,
      range: (from: number, to: number) => ((range = [from, Math.min(to, from + 999)]), b),
      then: (resolve: (v: unknown) => void) => resolve({ data: rows.slice(range[0], range[1] + 1), error: null }),
    };
    return b;
  };
  return { from: () => builder() };
}

describe('SupabaseRepo.listTransactions', () => {
  it('reads every row, not only the first 1000', async () => {
    const repo = new SupabaseRepo('http://localhost:1', 'k');
    (repo as unknown as { db: unknown }).db = fakeDb(2500);
    expect(await repo.listTransactions({})).toHaveLength(2500);
  });
});

describe('SupabaseRepo schema', () => {
  it('reads from the expenses schema, not public', async () => {
    const seen: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      seen.push(new Headers(init?.headers).get('Accept-Profile') ?? 'none');
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    try {
      const repo = new SupabaseRepo('http://localhost:1', 'k');
      await repo.listAccounts();
    } finally {
      globalThis.fetch = realFetch;
    }
    expect(seen).toEqual(['expenses']);
  });
});
