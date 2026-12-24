import { handleApi } from './api/routes';
import { handleCallback } from './bot/callbacks';
import { handlePrivate } from './bot/private';
import { devRepo } from './db/dev-seed';
import type { MemoryRepo } from './db/memory-repo';
import { makeBotDeps, makeDeps } from './deps';
import type { Env } from './env';
import { tashkentDate } from './pipeline/process-post';
import { handleQueueMessage } from './queue';
import { sendWeeklySummary } from './summary';
import { handleUpdate, type Job } from './telegram/webhook';

/** Dev only (DEV_FAKE_USER=1): sample data kept in memory. */
let devData: Promise<MemoryRepo> | undefined;

async function webhook(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TELEGRAM_WEBHOOK_SECRET) return new Response('unauthorized', { status: 401 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw Telegram update
  const update: any = await req.json().catch(() => null);
  if (!update) return new Response('bad request', { status: 400 });
  const bot = makeBotDeps(env);
  if (update.channel_post || update.edited_channel_post) {
    try {
      await handleUpdate(update, env, { enqueue: async (job) => void (await env.POSTS.send(job)), onPrivate: async () => {}, onCallback: async () => {} });
      return new Response('ok');
    } catch (e) {
      console.error('webhook enqueue', e);
      return new Response('enqueue failed', { status: 500 });
    }
  }
  ctx.waitUntil(
    handleUpdate(update, env, {
      enqueue: async (job) => void (await env.POSTS.send(job)),
      onPrivate: (msg) => handlePrivate(msg, bot),
      onCallback: (cb) => handleCallback(cb, bot),
    }).catch(async (e) => {
      console.error('webhook', e);
      if (update.message || update.callback_query) {
        const reason = (e instanceof Error ? e.message : String(e)).slice(0, 150);
        await bot.tg.sendMessage(bot.ownerId, `Something went wrong: ${reason}. Please try again.`).catch(() => {});
      }
    }),
  );
  return new Response('ok');
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'POST' && url.pathname === '/telegram/webhook') return webhook(req, env, ctx);
    if (url.pathname.startsWith('/api/')) {
      const dev = env.DEV_FAKE_USER === '1';
      const deps = makeDeps(env);
      return handleApi(req, {
        repo: dev ? await (devData ??= devRepo()) : deps.repo,
        botToken: env.TELEGRAM_BOT_TOKEN,
        ownerId: deps.ownerId,
        channelId: deps.channelId,
        rate: dev ? async () => 12850 : deps.rate,
        today: () => tashkentDate(new Date()),
        devFakeUser: dev,
      });
    }
    return env.ASSETS.fetch(req);
  },

  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    const deps = makeDeps(env);
    await sendWeeklySummary(deps);
  },

  async queue(batch: MessageBatch<Job>, env: Env): Promise<void> {
    const deps = makeDeps(env);
    for (const message of batch.messages) await handleQueueMessage(message, deps);
  },
} satisfies ExportedHandler<Env, Job>;
