import { describe, expect, it, vi } from 'vitest';
import { MemoryStore } from '../src/worker/db/memory-repo';
import { FALLBACK_USD_UZS, usdRate } from '../src/worker/rates';

const ok = (rate: string) => vi.fn(async (_url: string) => new Response(JSON.stringify([{ Ccy: 'USD', Rate: rate, Date: '24.12.2026' }])));

describe('usdRate', () => {
  it('uses the cached rate without fetching', async () => {
    const repo = new MemoryStore();
    await repo.putRate('2026-12-24', 12850);
    const f = ok('1');
    expect(await usdRate(repo, '2026-12-24', f)).toBe(12850);
    expect(f).not.toHaveBeenCalled();
  });

  it('fetches from CBU for the date and caches it', async () => {
    const repo = new MemoryStore();
    const f = ok('12850.11');
    expect(await usdRate(repo, '2026-12-24', f)).toBe(12850.11);
    expect(String(f.mock.calls[0][0])).toBe('https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/2026-12-24/');
    expect(await repo.getRate('2026-12-24')).toBe(12850.11);
  });

  it('falls back to the latest earlier cached rate when CBU fails', async () => {
    const repo = new MemoryStore();
    await repo.putRate('2026-12-20', 12800);
    const f = vi.fn(async () => { throw new Error('network'); });
    expect(await usdRate(repo, '2026-12-24', f)).toBe(12800);
  });

  it('falls back to the built-in rate when there is no rate at all', async () => {
    const repo = new MemoryStore();
    const f = vi.fn(async () => new Response('oops', { status: 500 }));
    expect(await usdRate(repo, '2026-12-24', f)).toBe(FALLBACK_USD_UZS);
  });
});
