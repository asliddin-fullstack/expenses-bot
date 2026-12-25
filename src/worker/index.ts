import { handleApi } from './api/routes';
import { DEV_USER, devStore } from './db/dev-seed';
import { D1Store } from './db/d1-repo';
import type { MemoryStore } from './db/memory-repo';
import type { Env } from './env';
import { usdRate } from './rates';
import { TelegramApi } from './telegram/api';
import { handleUpdate } from './telegram/webhook';

/** Dev only (DEV_FAKE_USER=1): sample data kept in memory. */
let devData: Promise<MemoryStore> | undefined;

/** Today in Tashkent (UTC+5), as YYYY-MM-DD. */
export const tashkentDate = (d: Date) => new Date(d.getTime() + 5 * 3600000).toISOString().slice(0, 10);

async function webhook(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TELEGRAM_WEBHOOK_SECRET) return new Response('unauthorized', { status: 401 });
  const update = await req.json().catch(() => null);
  if (!update) return new Response('bad request', { status: 400 });
  const tg = new TelegramApi(env.TELEGRAM_BOT_TOKEN);
  const appUrl = `${new URL(req.url).origin}/`;
  ctx.waitUntil(handleUpdate(update, appUrl, (chat, text, keyboard) => tg.sendMessage(chat, text, keyboard)).catch((e) => console.error('webhook', e)));
  return new Response('ok');
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'POST' && url.pathname === '/telegram/webhook') return webhook(req, env, ctx);
    if (url.pathname.startsWith('/api/')) {
      const dev = env.DEV_FAKE_USER === '1' || env.DEV_FAKE_USER === 'new';
      const store = dev ? await (devData ??= devStore(env.DEV_FAKE_USER === 'new')) : new D1Store(env.DB);
      return handleApi(req, {
        store,
        botToken: env.TELEGRAM_BOT_TOKEN,
        rate: dev ? async () => 12850 : (date) => usdRate(store, date),
        today: () => tashkentDate(new Date()),
        devUser: dev ? DEV_USER : undefined,
      });
    }
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
