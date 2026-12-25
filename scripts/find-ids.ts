/// <reference types="node" />
/**
 * Finds OWNER_ID and CHANNEL_ID by watching the bot, then saves them and the token.
 *   npx tsx scripts/find-ids.ts
 * Needs TELEGRAM_BOT_TOKEN in .dev.vars. While it runs: send /start to the bot, and add the
 * bot to the channel as an admin (or post in the channel). It writes both ids into .dev.vars
 * and stores TELEGRAM_BOT_TOKEN, OWNER_ID and CHANNEL_ID as Worker secrets.
 * Run it before setup-telegram.ts: once the webhook is set, Telegram stops answering getUpdates.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { readDevVars } from './dev-vars';

interface Chat {
  id: number;
  type: string;
}
export interface Update {
  update_id?: number;
  message?: { chat: Chat; from?: { id: number } };
  channel_post?: { chat: Chat };
  my_chat_member?: { chat: Chat; from: { id: number } };
}

export function idsFromUpdates(updates: Update[]): { ownerId?: number; channelId?: number } {
  const ids: { ownerId?: number; channelId?: number } = {};
  for (const u of updates) {
    if (u.message?.chat.type === 'private' && u.message.from) ids.ownerId = u.message.from.id;
    const channel = u.channel_post?.chat ?? u.my_chat_member?.chat;
    if (channel?.type === 'channel') ids.channelId = channel.id;
  }
  return ids;
}

async function call<T>(token: string, method: string, params: object = {}): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!data.ok) throw new Error(`${method} failed: ${data.description}`);
  return data.result;
}

function saveDevVar(name: string, value: string) {
  const text = readFileSync('.dev.vars', 'utf8');
  const line = `${name}=${value}`;
  const re = new RegExp(`^${name}=.*$`, 'm');
  writeFileSync('.dev.vars', re.test(text) ? text.replace(re, line) : `${text.trimEnd()}\n${line}\n`);
}

function putSecret(name: string, value: string) {
  const r = spawnSync('npx', ['wrangler', 'secret', 'put', name], { input: value, shell: true, encoding: 'utf8' });
  console.log(`secret ${name}: ${r.status === 0 ? 'saved' : `failed\n${r.stderr}`}`);
}

async function main() {
  const token = readDevVars().TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.log('Put TELEGRAM_BOT_TOKEN=<token from BotFather> in .dev.vars first.');
    process.exit(1);
  }
  const me = await call<{ username: string }>(token, 'getMe');
  const hook = await call<{ url: string }>(token, 'getWebhookInfo');
  if (hook.url) {
    console.log(`The bot already has a webhook (${hook.url}), so Telegram holds no messages to read here.`);
    process.exit(1);
  }
  console.log(`Bot: @${me.username}`);
  console.log(`1. Open t.me/${me.username} and press Start (or send any message).`);
  console.log('2. Add the bot to your channel as an administrator, or post in the channel if it already is one.');
  console.log('Waiting up to 10 minutes...');

  let offset = 0;
  let found: { ownerId?: number; channelId?: number } = {};
  const until = Date.now() + 10 * 60_000;
  while (Date.now() < until && !(found.ownerId && found.channelId)) {
    const updates = await call<Update[]>(token, 'getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'channel_post', 'my_chat_member'] });
    for (const u of updates) offset = Math.max(offset, (u.update_id ?? 0) + 1);
    const next = idsFromUpdates(updates);
    if (next.ownerId && next.ownerId !== found.ownerId) console.log(`Found your id: ${next.ownerId}`);
    if (next.channelId && next.channelId !== found.channelId) console.log(`Found the channel id: ${next.channelId}`);
    found = { ...found, ...next };
  }
  if (!found.ownerId || !found.channelId) {
    console.log(`Stopped waiting. Still missing: ${!found.ownerId ? 'your /start message ' : ''}${!found.channelId ? 'the channel' : ''}`);
    process.exit(1);
  }
  saveDevVar('OWNER_ID', String(found.ownerId));
  saveDevVar('CHANNEL_ID', String(found.channelId));
  putSecret('TELEGRAM_BOT_TOKEN', token);
  putSecret('OWNER_ID', String(found.ownerId));
  putSecret('CHANNEL_ID', String(found.channelId));
  console.log('Done.');
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/find-ids.ts')) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
