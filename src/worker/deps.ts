import Anthropic from '@anthropic-ai/sdk';
import { applyEdit, extractTransactions } from './ai/extract';
import type { BotDeps } from './bot/shared';
import { transcribe } from './ai/transcribe';
import { SupabaseRepo } from './db/supabase-repo';
import type { Env } from './env';
import type { PipelineDeps } from './pipeline/process-post';
import { usdRate } from './rates';
import { TelegramApi } from './telegram/api';

/** Production dependencies built from Worker bindings. */
export function makeDeps(env: Env): PipelineDeps & { claude: Anthropic } {
  const repo = new SupabaseRepo(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY);
  const tg = new TelegramApi(env.TELEGRAM_BOT_TOKEN);
  const claude = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  return {
    repo,
    tg,
    claude,
    ownerId: Number(env.OWNER_ID),
    channelId: Number(env.CHANNEL_ID),
    extract: (input, ctx) => extractTransactions(claude, input, ctx),
    transcribe: (audio) => transcribe(env.ELEVENLABS_API_KEY, audio),
    rate: (date) => usdRate(repo, date),
    loadMedia: (fileId) => tg.downloadFile(fileId),
    now: () => new Date(),
    notify: true,
  };
}

/** Dependencies for private-chat replies and button presses. */
export function makeBotDeps(env: Env): BotDeps {
  const deps = makeDeps(env);
  return {
    ...deps,
    enqueue: async (job) => void (await env.POSTS.send(job)),
    applyEdit: (cur, instruction, ctx) => applyEdit(deps.claude, cur, instruction, ctx),
  };
}
