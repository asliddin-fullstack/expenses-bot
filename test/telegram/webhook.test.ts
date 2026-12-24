import { describe, expect, it, vi } from 'vitest';
import { handleUpdate, type Job } from '../../src/worker/telegram/webhook';
import worker from '../../src/worker/index';
import { TEST_ENV } from '../helpers/telegram';

const env = TEST_ENV as never;
function deps() {
  const jobs: Job[] = [];
  return { jobs, enqueue: vi.fn(async (j: Job) => void jobs.push(j)), onPrivate: vi.fn(async () => {}), onCallback: vi.fn(async () => {}) };
}
const channel = { id: -1001234567890, type: 'channel' };

describe('handleUpdate', () => {
  it('enqueues a channel post from the configured channel', async () => {
    const d = deps();
    await handleUpdate({ channel_post: { message_id: 412, date: 1766000000, chat: channel, text: 'obed 45 ming' } }, env, d);
    expect(d.jobs).toEqual([
      { kind: 'post', source: 'channel', chatId: -1001234567890, messageId: 412, edited: false, date: 1766000000, text: 'obed 45 ming', photo: null, voice: null },
    ]);
  });

  it('marks edited channel posts and uses captions as text', async () => {
    const d = deps();
    await handleUpdate(
      { edited_channel_post: { message_id: 5, date: 1, chat: channel, caption: 'receipt', photo: [{ file_id: 'p1', width: 90, height: 60 }] } },
      env,
      d,
    );
    expect(d.jobs[0]).toMatchObject({ edited: true, text: 'receipt', photo: [{ fileId: 'p1', width: 90, height: 60 }] });
  });

  it('reads voice messages', async () => {
    const d = deps();
    await handleUpdate({ channel_post: { message_id: 6, date: 1, chat: channel, voice: { file_id: 'v1', duration: 12 } } }, env, d);
    expect(d.jobs[0]).toMatchObject({ voice: { fileId: 'v1', duration: 12 }, text: null });
  });

  it('ignores posts from other chats', async () => {
    const d = deps();
    await handleUpdate({ channel_post: { message_id: 1, date: 1, chat: { id: -100999, type: 'channel' }, text: 'x' } }, env, d);
    expect(d.jobs).toEqual([]);
  });

  it('passes owner private messages on and ignores everyone else', async () => {
    const d = deps();
    await handleUpdate({ message: { message_id: 1, date: 1, chat: { id: 42, type: 'private' }, from: { id: 42 }, text: 'hi' } }, env, d);
    await handleUpdate({ message: { message_id: 2, date: 1, chat: { id: 7, type: 'private' }, from: { id: 7 }, text: 'hi' } }, env, d);
    expect(d.onPrivate).toHaveBeenCalledTimes(1);
  });

  it('passes owner button presses on and ignores everyone else', async () => {
    const d = deps();
    await handleUpdate({ callback_query: { id: 'c1', from: { id: 42 }, data: 'dl:x' } }, env, d);
    await handleUpdate({ callback_query: { id: 'c2', from: { id: 7 }, data: 'dl:x' } }, env, d);
    expect(d.onCallback).toHaveBeenCalledTimes(1);
  });
});

describe('webhook endpoint', () => {
  const ctx = { waitUntil: vi.fn(), passThroughOnException: vi.fn() } as never;
  it('rejects requests without the secret header', async () => {
    const res = await worker.fetch(new Request('https://x.dev/telegram/webhook', { method: 'POST', body: '{}' }), env, ctx);
    expect(res.status).toBe(401);
  });
  it('accepts requests with the secret header right away', async () => {
    const req = new Request('https://x.dev/telegram/webhook', {
      method: 'POST',
      body: JSON.stringify({ update_id: 1 }),
      headers: { 'X-Telegram-Bot-Api-Secret-Token': 'hook-secret' },
    });
    const res = await worker.fetch(req, env, ctx);
    expect(res.status).toBe(200);
  });
});
