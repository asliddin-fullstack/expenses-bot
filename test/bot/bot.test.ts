import { describe, expect, it, vi } from 'vitest';
import { handleCallback } from '../../src/worker/bot/callbacks';
import { handlePrivate, type BotDeps } from '../../src/worker/bot/private';
import { processPost } from '../../src/worker/pipeline/process-post';
import type { Job } from '../../src/worker/telegram/webhook';
import { ex, job, OWNER, pipeline } from '../helpers/fakes';

function bot(extracted = [ex()]) {
  const p = pipeline(extracted);
  const jobs: Job[] = [];
  const applyEdit = vi.fn(async (cur: ReturnType<typeof ex>, _instr: string) => ({ ...cur, amount: 50000, category: 'Transport' }));
  const deps: BotDeps = { ...p.deps, enqueue: async (j) => void jobs.push(j), applyEdit };
  return { ...p, jobs, applyEdit, deps };
}
const pm = (text: string, extra: object = {}) => ({ message_id: 900, date: 1766480000, chat: { id: OWNER, type: 'private' }, from: { id: OWNER }, text, ...extra });
const cb = (data: string) => ({ id: 'cb1', from: { id: OWNER }, data, message: { message_id: 1001, chat: { id: OWNER } } });

describe('handlePrivate', () => {
  it('answers /start', async () => {
    const { tg, deps } = bot();
    await handlePrivate(pm('/start'), deps);
    expect(tg.sent[0].text).toBe('This bot saves the money posts from your channel. Open the app with the menu button.');
  });

  it('fills a pending amount from a reply to its question', async () => {
    const { repo, tg, deps } = bot([ex({ amount: null, uncertain: true }), ex({ amount: null, uncertain: true, description: 'Bread' })]);
    const [first] = await processPost(job(), deps);
    const q = (await repo.getTransaction(first.id))!.questionMessageId!;
    await handlePrivate(pm('45 ming', { reply_to_message: { message_id: q } }), deps);
    expect(await repo.getTransaction(first.id)).toMatchObject({ status: 'saved', amount: 45000, amountUzs: 45000, manuallyEdited: true });
    expect(tg.sent.at(-1)!.text).toBe('Saved: Expense · Food · Lunch · 45,000 UZS · Cash UZS');
  });

  it('fills the latest pending entry from a bare number', async () => {
    const { repo, deps } = bot([ex({ amount: null, uncertain: true })]);
    const [t] = await processPost(job(), deps);
    await handlePrivate(pm('$20'), deps);
    expect(await repo.getTransaction(t.id)).toMatchObject({ status: 'saved', amount: 20, currency: 'USD', amountUzs: 257000, rate: 12850 });
  });

  it('applies an edit instruction after the Edit button', async () => {
    const { repo, applyEdit, tg, deps } = bot();
    const [t] = await processPost(job(), deps);
    await handleCallback(cb(`ed:${t.id}`), deps);
    expect(tg.sent.at(-1)!.text).toBe('What should change? For example: 50k, category transport.');
    await handlePrivate(pm('it was 50k, category transport'), deps);
    expect(applyEdit.mock.calls[0][1]).toBe('it was 50k, category transport');
    const updated = (await repo.getTransaction(t.id))!;
    const transport = (await repo.listCategories()).find((c) => c.name === 'Transport')!;
    expect(updated).toMatchObject({ amount: 50000, categoryId: transport.id, manuallyEdited: true });
    expect(await repo.getState('awaiting_edit')).toBeNull();
    expect(tg.sent.at(-1)!.text).toBe('Updated: Expense · Transport · Lunch · 50,000 UZS · Cash UZS');
  });

  it('treats other messages as new entries', async () => {
    const { jobs, deps } = bot();
    await handlePrivate(pm('taxi 20k'), deps);
    expect(jobs).toEqual([expect.objectContaining({ kind: 'post', source: 'private', messageId: 900, text: 'taxi 20k' })]);
  });

  it('treats a bare number as a new entry when nothing is pending', async () => {
    const { jobs, deps } = bot();
    await handlePrivate(pm('50k'), deps);
    expect(jobs).toHaveLength(1);
  });
});

describe('handleCallback', () => {
  it('deletes an entry and marks it as changed by hand', async () => {
    const { repo, tg, deps } = bot();
    const [t] = await processPost(job(), deps);
    await handleCallback(cb(`dl:${t.id}`), deps);
    expect(await repo.getTransaction(t.id)).toMatchObject({ manuallyEdited: true });
    expect((await repo.getTransaction(t.id))!.deletedAt).not.toBeNull();
    expect(tg.sent.at(-1)!.text).toBe('Deleted: Expense · Food · Lunch · 45,000 UZS · Cash UZS');
    expect(tg.answered).toEqual([{ id: 'cb1', text: undefined }]);
  });

  it('replaces hand-edited entries when asked', async () => {
    let amount = 45000;
    const { repo, deps } = bot();
    deps.extract = async () => [ex({ amount })];
    const [old] = await processPost(job(), deps);
    await repo.updateTransaction(old.id, { manuallyEdited: true });
    amount = 50000;
    await processPost(job({ edited: true }), deps);
    const postId = repo.posts[0].id;
    await handleCallback(cb(`rp:${postId}`), deps);
    const live = await repo.listTransactions({});
    expect(live.map((t) => t.amount)).toEqual([50000]);
    expect(await repo.getState(`edit:${postId}`)).toBeNull();
  });

  it('keeps hand-edited entries when asked', async () => {
    const { repo, tg, deps } = bot();
    const [old] = await processPost(job(), deps);
    await repo.setState(`edit:${repo.posts[0].id}`, [ex({ amount: 1 })]);
    await handleCallback(cb(`km:${repo.posts[0].id}`), deps);
    expect(await repo.getState(`edit:${repo.posts[0].id}`)).toBeNull();
    expect((await repo.getTransaction(old.id))!.amount).toBe(45000);
    expect(tg.sent.at(-1)!.text).toBe('Kept your version.');
  });

  it('queues a retry', async () => {
    const { repo, jobs, deps } = bot();
    await processPost(job(), deps);
    await handleCallback(cb(`rt:${repo.posts[0].id}`), deps);
    expect(jobs).toEqual([{ kind: 'retry', postId: repo.posts[0].id }]);
  });

  it('answers when the entry is gone', async () => {
    const { tg, deps } = bot();
    await handleCallback(cb('dl:missing'), deps);
    expect(tg.answered).toEqual([{ id: 'cb1', text: 'This entry no longer exists.' }]);
  });
});
