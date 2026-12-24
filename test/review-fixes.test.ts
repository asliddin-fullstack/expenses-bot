import { describe, expect, it, vi } from 'vitest';
import { accountBalances } from '../src/worker/balances';
import { handlePrivate } from '../src/worker/bot/private';
import { MemoryRepo } from '../src/worker/db/memory-repo';
import { parseAmount } from '../src/worker/money';
import { processPost, toNewTransactions } from '../src/worker/pipeline/process-post';
import { usdRate } from '../src/worker/rates';
import { handleQueueMessage } from '../src/worker/queue';
import { parseNumberInput } from '../src/shared/number';
import { handleApi } from '../src/worker/api/routes';
import { ex, job, OWNER, pipeline, CHANNEL } from './helpers/fakes';
import { tx } from './helpers/fixtures';
import { signInitData } from './helpers/telegram';

const RATE = 12850;
async function accs(repo: MemoryRepo) {
  const list = await repo.listAccounts();
  const by = (n: string) => list.find((a) => a.name === n)!;
  return { cashUzs: by('Cash UZS'), card: by('Card UZS'), cashUsd: by('Cash USD'), savings: by('Savings') };
}
const rows = (repo: MemoryRepo, e: Parameters<typeof ex>[0]) =>
  toNewTransactions([ex(e)], { postId: null, repo, rate: async () => RATE, imported: false });

describe('C1 currencies and accounts', () => {
  it('a dollar entry with no account goes to a dollar account', async () => {
    const repo = new MemoryRepo();
    const { cashUsd } = await accs(repo);
    const [row] = await rows(repo, { amount: 20, currency: 'USD', account: null });
    expect(row.accountId).toBe(cashUsd.id);
  });

  it('does not copy a sum into an account of another currency', async () => {
    const repo = new MemoryRepo();
    const [row] = await rows(repo, { type: 'transfer', amount: 1270000, currency: 'UZS', account: 'Card UZS', toAccount: 'Cash USD', toCurrency: 'UZS', toAmount: null, category: null });
    expect(row).toMatchObject({ toAmount: null, toCurrency: 'USD', status: 'pending' });
  });

  it('lending dollars uses a dollar Lent / Borrowed account', async () => {
    const repo = new MemoryRepo();
    const [row] = await rows(repo, { type: 'transfer', amount: 100, currency: 'USD', account: 'Cash USD', toAccount: 'Lent / Borrowed', category: null });
    const lent = (await repo.listAccounts()).find((a) => a.id === row.toAccountId)!;
    expect(lent.currency).toBe('USD');
    expect(row).toMatchObject({ toAmount: 100, status: 'saved' });
  });

  it('balances convert entries made in another currency', async () => {
    const repo = new MemoryRepo();
    const { cashUzs, cashUsd } = await accs(repo);
    const list = await repo.insertTransactions([
      tx({ accountId: cashUzs.id, amount: 20, currency: 'USD', amountUzs: 257000, rate: RATE }),
      tx({ accountId: cashUsd.id, amount: 128500, currency: 'UZS', amountUzs: 128500, rate: RATE }),
    ]);
    const b = accountBalances(await repo.listAccounts(), list);
    expect(b.find((x) => x.account.id === cashUzs.id)!.balance).toBe(-257000);
    expect(b.find((x) => x.account.id === cashUsd.id)!.balance).toBe(-10);
  });
});

describe('I9 zero and negative amounts', () => {
  it('are not saved', async () => {
    const repo = new MemoryRepo();
    expect((await rows(repo, { amount: 0 }))[0].status).toBe('pending');
    expect((await rows(repo, { amount: -5 }))[0].status).toBe('pending');
  });
});

describe('C2 and I6 answering the amount question', () => {
  async function pendingWith(over: Parameters<typeof tx>[0]) {
    const p = pipeline();
    const [t] = await p.repo.insertTransactions([tx({ amount: null, amountUzs: null, status: 'pending', questionMessageId: 77, ...over })]);
    const deps = { ...p.deps, enqueue: vi.fn(async () => {}), applyEdit: vi.fn() };
    const answer = (text: string, replyTo = 77) => handlePrivate({ chat: { id: OWNER }, from: { id: OWNER }, message_id: 900, date: 1, text, reply_to_message: replyTo ? { message_id: replyTo } : undefined }, deps);
    return { p, t, deps, answer };
  }

  it('a bare number takes the entry currency', async () => {
    const repo = new MemoryRepo();
    const { cashUsd } = await accs(repo);
    const { p, t, answer } = await pendingWith({ accountId: cashUsd.id, currency: 'USD' });
    await answer('20');
    expect(await p.repo.getTransaction(t.id)).toMatchObject({ amount: 20, currency: 'USD', amountUzs: 257000, status: 'saved' });
  });

  it('a transfer between currencies asks how much arrived', async () => {
    const { p, t, answer } = await pendingWith({ type: 'transfer', accountId: 'id-2', toAccountId: 'id-3', toCurrency: 'USD' });
    const card = (await p.repo.listAccounts()).find((a) => a.name === 'Card UZS')!;
    const usd = (await p.repo.listAccounts()).find((a) => a.name === 'Cash USD')!;
    await p.repo.updateTransaction(t.id, { accountId: card.id, toAccountId: usd.id });
    await answer('1270000');
    expect(await p.repo.getTransaction(t.id)).toMatchObject({ amount: 1270000, toAmount: null, status: 'pending' });
    const q = p.tg.sent.at(-1)!;
    expect(q.text).toMatch(/How much arrived in Cash USD/);
    await answer('100', q.messageId);
    expect(await p.repo.getTransaction(t.id)).toMatchObject({ toAmount: 100, status: 'saved' });
  });

  it('a transfer with no destination is not reported as saved', async () => {
    const { p, t, answer } = await pendingWith({ type: 'transfer', accountId: 'x', toAccountId: null });
    const card = (await p.repo.listAccounts()).find((a) => a.name === 'Card UZS')!;
    await p.repo.updateTransaction(t.id, { accountId: card.id });
    await answer('50000');
    expect((await p.repo.getTransaction(t.id))!.status).toBe('pending');
    expect(p.tg.sent.at(-1)!.text).not.toMatch(/^Saved/);
  });

  it('an unreadable reply to the question asks again instead of making a new entry', async () => {
    const repo = new MemoryRepo();
    const { cashUzs } = await accs(repo);
    const { p, deps, answer } = await pendingWith({ accountId: cashUzs.id });
    await answer('not sure, maybe later');
    expect(deps.enqueue).not.toHaveBeenCalled();
    expect(p.tg.sent.at(-1)!.text).toMatch(/number/);
  });

  it('reads local ways of writing amounts', () => {
    expect(parseAmount("45 ming so'm")).toMatchObject({ amount: 45000, currency: 'UZS' });
    expect(parseAmount('45 000 сум')).toMatchObject({ amount: 45000, currency: 'UZS' });
    expect(parseAmount('45000 som')).toMatchObject({ amount: 45000 });
    expect(parseAmount('45.000')).toMatchObject({ amount: 45000 });
    expect(parseAmount('45,000')).toMatchObject({ amount: 45000 });
    expect(parseAmount('45к')).toMatchObject({ amount: 45000 });
    expect(parseAmount('12\u00a0500')).toMatchObject({ amount: 12500 });
    expect(parseAmount('20')).toMatchObject({ amount: 20, currencyStated: false });
    expect(parseAmount('$20')).toMatchObject({ currencyStated: true });
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('45 ming ming')).toBeNull();
  });
});

describe('I7 waiting for an edit', () => {
  it('expires after 10 minutes', async () => {
    const p = pipeline();
    const deps = { ...p.deps, enqueue: vi.fn(async () => {}), applyEdit: vi.fn() };
    await p.repo.setState('awaiting_edit', { txId: 'x', at: '2026-12-24T06:40:00Z' });
    await handlePrivate({ chat: { id: OWNER }, from: { id: OWNER }, message_id: 5, date: 1, text: 'taxi 20k' }, deps);
    expect(deps.applyEdit).not.toHaveBeenCalled();
    expect(deps.enqueue).toHaveBeenCalled();
  });

  it('stays set when the edit fails', async () => {
    const p = pipeline();
    const cash = (await p.repo.listAccounts())[0];
    const [t] = await p.repo.insertTransactions([tx({ accountId: cash.id })]);
    const deps = { ...p.deps, enqueue: vi.fn(async () => {}), applyEdit: vi.fn(async () => { throw new Error('down'); }) };
    await p.repo.setState('awaiting_edit', { txId: t.id, at: '2026-12-24T06:58:00Z' });
    await expect(handlePrivate({ chat: { id: OWNER }, from: { id: OWNER }, message_id: 5, date: 1, text: 'make it 50k' }, deps)).rejects.toThrow();
    expect(await p.repo.getState('awaiting_edit')).not.toBeNull();
  });
});

describe('I8 USD rate', () => {
  const down = async () => { throw new Error('offline'); };
  it('uses a later cached rate when nothing earlier exists', async () => {
    const repo = new MemoryRepo();
    await repo.putRate('2026-12-10', 12900);
    expect(await usdRate(repo, '2026-12-01', down)).toBe(12900);
  });
  it('never throws, even with an empty cache', async () => {
    expect(await usdRate(new MemoryRepo(), '2026-12-01', down)).toBeGreaterThan(10000);
  });
  it('does not cache rates for future dates', async () => {
    const repo = new MemoryRepo();
    const ok = async () => new Response(JSON.stringify([{ Rate: '12850.00' }]));
    await usdRate(repo, '2099-01-01', ok);
    expect(await repo.getRate('2099-01-01')).toBeNull();
  });
});

describe('I3 confirmation lost after saving', () => {
  it('is sent on the retry', async () => {
    const p = pipeline();
    p.tg.sendMessage.mockRejectedValueOnce(new Error('telegram down'));
    await expect(processPost(job(), p.deps)).rejects.toThrow();
    await processPost(job(), p.deps);
    expect(p.repo.txs).toHaveLength(1);
    expect(p.tg.sent.some((m) => m.text.startsWith('Saved from'))).toBe(true);
  });
});

describe('I1 and I10 queue handling', () => {
  const msg = (attempts: number) => ({ body: job(), attempts, ack: vi.fn(), retry: vi.fn() });
  it('retries with growing delays, then reports', async () => {
    const p = pipeline(() => { throw new Error('model down'); });
    const m = msg(1);
    await handleQueueMessage(m, p.deps);
    expect(m.retry).toHaveBeenCalledWith({ delaySeconds: 30 });
    const last = msg(3);
    await handleQueueMessage(last, p.deps);
    expect(last.ack).toHaveBeenCalled();
    expect(p.tg.sent.at(-1)!.text).toMatch(/Could not process post #412/);
  });

  it('still tells the owner when the database is down', async () => {
    const p = pipeline(() => { throw new Error('x'); });
    p.repo.upsertPost = async () => { throw new Error('db down'); };
    p.repo.getPost = async () => { throw new Error('db down'); };
    const m = msg(3);
    await handleQueueMessage(m, p.deps);
    expect(p.tg.sent.at(-1)!.text).toMatch(/Could not process post #412/);
    expect(m.ack).toHaveBeenCalled();
  });

  it('does not drop the message when even the notice fails', async () => {
    const p = pipeline(() => { throw new Error('x'); });
    p.tg.sendMessage.mockRejectedValue(new Error('telegram down'));
    const m = msg(3);
    await handleQueueMessage(m, p.deps);
    expect(m.ack).not.toHaveBeenCalled();
    expect(m.retry).toHaveBeenCalled();
  });
});

describe('C3 entries list', () => {
  it('loads post links in one query', async () => {
    const repo = new MemoryRepo();
    const cash = (await repo.listAccounts())[0];
    const ids = [];
    for (const n of [1, 2, 3]) ids.push((await repo.upsertPost({ source: 'channel', chatId: CHANNEL, messageId: n, kind: 'text', text: 'x', fileId: null, postedAt: '2026-12-20T00:00:00Z' })).post.id);
    await repo.insertTransactions(ids.map((postId) => tx({ accountId: cash.id, postId })));
    const getPost = vi.spyOn(repo, 'getPost');
    const res = await handleApi(new Request('https://x.dev/api/transactions?month=2026-12', { headers: { Authorization: `tma ${signInitData('123:abc', OWNER, Math.floor(Date.now() / 1000))}` } }), {
      repo, botToken: '123:abc', ownerId: OWNER, channelId: CHANNEL, rate: async () => RATE, today: () => '2026-12-24',
    });
    expect((await res.json() as unknown[]).length).toBe(3);
    expect(getPost).not.toHaveBeenCalled();
  });
});

describe('I5 typed numbers in the app', () => {
  it('reads decimal commas and thousand groups', () => {
    expect(parseNumberInput('20,5')).toBe(20.5);
    expect(parseNumberInput('20.50')).toBe(20.5);
    expect(parseNumberInput('45.000')).toBe(45000);
    expect(parseNumberInput('45,000')).toBe(45000);
    expect(parseNumberInput('1 250 000')).toBe(1250000);
    expect(parseNumberInput('1,250,000.5')).toBe(1250000.5);
    expect(parseNumberInput('')).toBeNull();
    expect(parseNumberInput('abc')).toBeNaN();
  });
});
