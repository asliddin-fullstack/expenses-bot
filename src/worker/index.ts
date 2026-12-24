import type { Env } from './env';
import { TelegramApi } from './telegram/api';
import { handleUpdate, toPostJob } from './telegram/webhook';

async function webhook(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TELEGRAM_WEBHOOK_SECRET) return new Response('unauthorized', { status: 401 });
  const update = await req.json().catch(() => null);
  if (!update) return new Response('bad request', { status: 400 });
  const tg = new TelegramApi(env.TELEGRAM_BOT_TOKEN);
  ctx.waitUntil(
    handleUpdate(update, env, {
      enqueue: async (job) => void (await env.POSTS.send(job)),
      onPrivate: async (msg) => void (await env.POSTS.send(toPostJob(msg, 'private', false))),
      onCallback: async (cb) => tg.answerCallback(cb.id),
    }).catch((e) => console.error('webhook', e)),
  );
  return new Response('ok');
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'POST' && url.pathname === '/telegram/webhook') return webhook(req, env, ctx);
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
