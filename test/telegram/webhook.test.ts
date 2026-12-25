import { describe, expect, it, vi } from 'vitest';
import worker from '../../src/worker/index';
import { handleUpdate, WELCOME } from '../../src/worker/telegram/webhook';
import { TEST_ENV } from '../helpers/telegram';

const env = TEST_ENV as never;
const APP = 'https://x.dev/';

describe('handleUpdate', () => {
  it("greets in the language of the person's Telegram app", async () => {
    const send = vi.fn(async () => ({}));
    await handleUpdate({ message: { message_id: 1, chat: { id: 7, type: "private" }, from: { id: 7, first_name: "Aziza", language_code: "ru" }, text: "/start" } }, APP, send);
    expect(send).toHaveBeenCalledWith(7, WELCOME("Aziza", "ru"), [[{ text: "Открыть", web_app: { url: APP } }]]);
    expect(WELCOME("Aziza", "ru")).toMatch(/^Привет, Aziza\./);
    expect(WELCOME("Aziza", "uz")).toMatch(/^Salom, Aziza\./);
    expect(WELCOME("", "fr")).toMatch(/^Hi there\./);
  });

  it('answers any private message with a button that opens the app', async () => {
    const send = vi.fn(async () => ({ message_id: 1 }));
    await handleUpdate({ message: { message_id: 1, chat: { id: 7, type: 'private' }, from: { id: 7, first_name: 'Aziza' }, text: '/start' } }, APP, send);
    expect(send).toHaveBeenCalledWith(7, WELCOME('Aziza'), [[{ text: 'Open app', web_app: { url: APP } }]]);
    expect(WELCOME('Aziza')).toMatch(/^Hi Aziza\./);
  });

  it('ignores groups, channels and everything else', async () => {
    const send = vi.fn(async () => ({ message_id: 1 }));
    await handleUpdate({ message: { message_id: 1, chat: { id: -5, type: 'group' }, from: { id: 7 }, text: 'hi' } }, APP, send);
    await handleUpdate({ channel_post: { message_id: 1, chat: { id: -100, type: 'channel' }, text: 'x' } }, APP, send);
    await handleUpdate({ update_id: 3 }, APP, send);
    expect(send).not.toHaveBeenCalled();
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
    expect((await worker.fetch(req, env, ctx)).status).toBe(200);
  });
});
