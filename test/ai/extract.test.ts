import { describe, expect, it, vi } from 'vitest';
import { applyEdit, buildSystemPrompt, extractTransactions, type ExtractContext } from '../../src/worker/ai/extract';
import { MemoryRepo } from '../../src/worker/db/memory-repo';

async function ctx(): Promise<ExtractContext> {
  const repo = new MemoryRepo();
  return { today: '2026-12-24', postDate: '2026-12-23', accounts: await repo.listAccounts(), categories: await repo.listCategories() };
}
const lunch = { type: 'expense', amount: 45000, currency: 'UZS', account: null, toAccount: null, toAmount: null, toCurrency: null, category: 'Food', description: 'Lunch', date: '2026-12-23', uncertain: false };

function fakeClient(reply: object, stop = 'end_turn') {
  const create = vi.fn(async (_p: unknown) => ({ stop_reason: stop, content: [{ type: 'text', text: JSON.stringify(reply) }] }));
  return { client: { beta: { messages: { create } } } as never, create };
}

describe('buildSystemPrompt', () => {
  it('lists every account and category and the dates', async () => {
    const c = await ctx();
    const p = buildSystemPrompt(c);
    for (const a of c.accounts) expect(p).toContain(a.name);
    for (const cat of c.categories) expect(p).toContain(cat.name);
    expect(p).toContain('2026-12-24');
    expect(p).toContain('2026-12-23');
  });
});

describe('extractTransactions', () => {
  it('returns the structured transactions', async () => {
    const { client } = fakeClient({ transactions: [lunch] });
    expect(await extractTransactions(client, { text: 'obed 45 ming', image: null }, await ctx())).toEqual([lunch]);
  });

  it('sends Opus 5.5 at low effort with a JSON schema and fallbacks', async () => {
    const { client, create } = fakeClient({ transactions: [] });
    await extractTransactions(client, { text: 'x', image: null }, await ctx());
    const p = create.mock.calls[0][0] as Record<string, any>;
    expect(p.model).toBe('claude-opus-5-5');
    expect(p.output_config.effort).toBe('low');
    expect(p.output_config.format.type).toBe('json_schema');
    expect(p.fallbacks).toBe('default');
    expect(p.betas).toContain('server-side-fallback-2026-07-01');
  });

  it('sends photos as base64, never as URLs', async () => {
    const { client, create } = fakeClient({ transactions: [] });
    await extractTransactions(client, { text: null, image: { base64: 'QUJD', mediaType: 'image/jpeg' } }, await ctx());
    const p = create.mock.calls[0][0] as Record<string, any>;
    const blocks = p.messages[0].content;
    expect(blocks.find((b: any) => b.type === 'image').source).toEqual({ type: 'base64', media_type: 'image/jpeg', data: 'QUJD' });
    expect(JSON.stringify(p)).not.toMatch(/https?:\/\//);
  });

  it('throws on a refusal', async () => {
    const { client } = fakeClient({}, 'refusal');
    await expect(extractTransactions(client, { text: 'x', image: null }, await ctx())).rejects.toThrow('refused');
  });
});

describe('applyEdit', () => {
  it('returns the edited transaction and sends the instruction', async () => {
    const { client, create } = fakeClient({ ...lunch, amount: 50000, category: 'Transport' });
    const res = await applyEdit(client, lunch as never, 'it was 50k, category transport', await ctx());
    expect(res).toMatchObject({ amount: 50000, category: 'Transport' });
    expect(JSON.stringify(create.mock.calls[0][0])).toContain('it was 50k, category transport');
  });
});
