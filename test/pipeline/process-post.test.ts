import { describe, expect, it } from 'vitest';
import { choosePhoto, processPost, retryPost } from '../../src/worker/pipeline/process-post';
import { ex, job, OWNER, pipeline } from '../helpers/fakes';

describe('processPost', () => {
  it('saves a text post on the default account and confirms it', async () => {
    const { repo, tg, deps } = pipeline();
    const txs = await processPost(job(), deps);
    const cash = (await repo.listAccounts()).find((a) => a.name === 'Cash UZS')!;
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({ status: 'saved', accountId: cash.id, amount: 45000, amountUzs: 45000, description: 'Lunch', occurredOn: '2026-12-23' });
    expect(tg.sent).toHaveLength(1);
    expect(tg.sent[0].chatId).toBe(OWNER);
    expect(tg.sent[0].text).toContain('Saved from post #412');
    expect(tg.sent[0].text).toContain('Expense · Food · Lunch · 45,000 UZS · Cash UZS');
    expect(tg.sent[0].keyboard).toEqual([[{ text: 'Edit', callback_data: `ed:${txs[0].id}` }, { text: 'Delete', callback_data: `dl:${txs[0].id}` }]]);
  });

  it('does nothing when the same post arrives twice', async () => {
    const { repo, tg, extract, deps } = pipeline();
    await processPost(job(), deps);
    await processPost(job(), deps);
    expect(await repo.listTransactions({})).toHaveLength(1);
    expect(tg.sent).toHaveLength(1);
    expect(extract).toHaveBeenCalledTimes(1);
  });

  it('converts dollars at the day rate and stores the rate', async () => {
    const { deps } = pipeline([ex({ amount: 20, currency: 'USD', account: 'Cash USD' })]);
    const [t] = await processPost(job(), deps);
    expect(t).toMatchObject({ amount: 20, currency: 'USD', amountUzs: 257000, rate: 12850 });
  });

  it('numbers the buttons when a post has several items', async () => {
    const { tg, deps } = pipeline([ex(), ex({ description: 'Taxi', category: 'Transport', amount: 20000 })]);
    await processPost(job(), deps);
    expect(tg.sent[0].keyboard!.map((r) => r.map((b) => b.text))).toEqual([['Edit 1', 'Delete 1'], ['Edit 2', 'Delete 2']]);
  });

  it('saves transfers between accounts without a category', async () => {
    const { repo, tg, deps } = pipeline([ex({ type: 'transfer', amount: 1270000, account: 'Card UZS', toAccount: 'Cash USD', toAmount: 100, toCurrency: 'USD', category: 'Food' })]);
    const [t] = await processPost(job(), deps);
    const usd = (await repo.listAccounts()).find((a) => a.name === 'Cash USD')!;
    expect(t).toMatchObject({ type: 'transfer', toAccountId: usd.id, toAmount: 100, categoryId: null });
    expect(tg.sent[0].text).toContain('Transfer · Card UZS → Cash USD · 1,270,000 UZS → 100.00 USD');
  });

  it('creates the Lent / Borrowed account on first use', async () => {
    const { repo, deps } = pipeline([ex({ type: 'transfer', amount: 100000, toAccount: 'Lent / Borrowed', toAmount: 100000, toCurrency: 'UZS' })]);
    await processPost(job(), deps);
    expect((await repo.listAccounts()).map((a) => a.name)).toContain('Lent / Borrowed');
  });

  it('falls back to Other when the category is missing', async () => {
    const { repo, deps } = pipeline([ex({ category: null })]);
    const [t] = await processPost(job(), deps);
    expect((await repo.listCategories()).find((c) => c.id === t.categoryId)?.name).toBe('Other');
  });

  it('asks for the amount when it is missing', async () => {
    const { repo, tg, deps } = pipeline([ex({ amount: null, uncertain: true, description: 'Groceries' })]);
    const [t] = await processPost(job(), deps);
    expect(t.status).toBe('pending');
    const question = tg.sent.find((s) => s.text.startsWith('How much was it?'))!;
    expect(question.text).toBe('How much was it? (Groceries)');
    expect((await repo.getTransaction(t.id))?.questionMessageId).toBe(question.messageId);
    expect(tg.sent[0].text).toContain('amount needed');
  });

  it('uses the largest photo that fits 1600 px and sends it as base64', async () => {
    expect(choosePhoto([{ fileId: 's', width: 320, height: 240 }, { fileId: 'm', width: 1280, height: 960 }, { fileId: 'l', width: 2560, height: 1920 }])).toBe('m');
    expect(choosePhoto([{ fileId: 'big', width: 4000, height: 3000 }, { fileId: 'huge', width: 8000, height: 6000 }])).toBe('big');
    const { extract, loadMedia, deps } = pipeline();
    await processPost(job({ text: 'receipt', photo: [{ fileId: 's', width: 320, height: 240 }, { fileId: 'm', width: 1280, height: 960 }] }), deps);
    expect(loadMedia).toHaveBeenCalledWith('m');
    expect(extract.mock.calls[0]).toBeDefined();
    expect((extract.mock.calls[0] as unknown[])[0]).toMatchObject({ text: 'receipt', image: { base64: 'QUJD', mediaType: 'image/jpeg' } });
  });

  it('transcribes voice messages and stores the transcript', async () => {
    const { repo, transcribe, extract, deps } = pipeline();
    await processPost(job({ text: null, voice: { fileId: 'v', duration: 9 } }), deps);
    expect(transcribe).toHaveBeenCalledTimes(1);
    expect((extract.mock.calls[0] as unknown[])[0]).toMatchObject({ text: 'obedga qirq besh ming', image: null });
    const post = repo.posts[0];
    expect(post).toMatchObject({ kind: 'voice', text: 'obedga qirq besh ming', fileId: 'v' });
  });

  it('refuses voice messages longer than 10 minutes', async () => {
    const { tg, transcribe, deps } = pipeline();
    const txs = await processPost(job({ text: null, voice: { fileId: 'v', duration: 700 } }), deps);
    expect(txs).toEqual([]);
    expect(transcribe).not.toHaveBeenCalled();
    expect(tg.sent[0].text).toBe('Voice message is longer than 10 minutes, please split it.');
  });

  it('replaces the entries of an edited post that nobody touched', async () => {
    let amount = 45000;
    const { repo, tg, deps } = pipeline(() => [ex({ amount })]);
    const [old] = await processPost(job(), deps);
    amount = 50000;
    const [fresh] = await processPost(job({ edited: true, text: 'obed 50 ming' }), deps);
    expect((await repo.getTransaction(old.id))?.deletedAt).not.toBeNull();
    expect(fresh.amount).toBe(50000);
    expect(await repo.listTransactions({})).toHaveLength(1);
    expect(tg.sent).toHaveLength(2);
  });

  it('asks before replacing entries the owner changed by hand', async () => {
    let amount = 45000;
    const { repo, tg, deps } = pipeline(() => [ex({ amount })]);
    const [old] = await processPost(job(), deps);
    await repo.updateTransaction(old.id, { amount: 47000, amountUzs: 47000, manuallyEdited: true });
    amount = 50000;
    await processPost(job({ edited: true }), deps);
    expect((await repo.getTransaction(old.id))).toMatchObject({ deletedAt: null, amount: 47000 });
    const msg = tg.sent[1];
    expect(msg.text).toContain('was edited, but you changed its entries by hand');
    expect(msg.text).toContain('47,000 UZS');
    expect(msg.text).toContain('50,000 UZS');
    const postId = repo.posts[0].id;
    expect(msg.keyboard).toEqual([[{ text: 'Replace', callback_data: `rp:${postId}` }, { text: 'Keep mine', callback_data: `km:${postId}` }]]);
    expect(await repo.getState(`edit:${postId}`)).toEqual([ex({ amount: 50000 })]);
  });

  it('says so when a post has no transaction', async () => {
    const { tg, deps } = pipeline([]);
    await processPost(job(), deps);
    expect(tg.sent[0].text).toMatch(/^No transaction found in post #412/);
  });

  it('imports quietly and marks unclear entries for review', async () => {
    const { tg, deps } = pipeline([ex({ uncertain: true })]);
    const [t] = await processPost(job({ source: 'import' }), { ...deps, notify: false });
    expect(t).toMatchObject({ status: 'review', imported: true });
    expect(tg.sent).toHaveLength(0);
  });

  it('keeps special characters in descriptions as they are', async () => {
    const { tg, deps } = pipeline([ex({ description: 'Coffee *_[x]_' })]);
    await processPost(job(), deps);
    expect(tg.sent[0].text).toContain('Coffee *_[x]_');
  });
});

describe('retryPost', () => {
  it('reprocesses a stored post', async () => {
    const { repo, extract, deps } = pipeline([]);
    await processPost(job(), deps);
    extract.mockResolvedValueOnce([ex()]);
    const txs = await retryPost(repo.posts[0].id, deps);
    expect(txs).toHaveLength(1);
  });
});
