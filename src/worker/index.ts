import { makeDeps } from './deps';
import type { Env } from './env';
import { postRef } from './pipeline/confirm';
import { choosePhoto, processPost, retryPost, type PipelineDeps } from './pipeline/process-post';
import { TelegramApi } from './telegram/api';
import { handleUpdate, toPostJob, type Job, type PostJob } from './telegram/webhook';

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

/** The stored post's id for a job, so the failure message can offer Retry. */
async function postIdFor(deps: PipelineDeps, job: PostJob): Promise<string> {
  const fileId = job.voice?.fileId ?? (job.photo?.length ? choosePhoto(job.photo) : null);
  const kind = job.voice ? 'voice' : job.photo?.length ? 'photo' : 'text';
  const { post } = await deps.repo.upsertPost({ source: job.source, chatId: job.chatId, messageId: job.messageId, kind, text: job.text, fileId, postedAt: new Date(job.date * 1000).toISOString() });
  return post.id;
}

async function reportFailure(deps: PipelineDeps, job: Job, error: unknown): Promise<void> {
  const reason = (error instanceof Error ? error.message : String(error)).slice(0, 150);
  const postId = job.kind === 'retry' ? job.postId : await postIdFor(deps, job);
  const post = await deps.repo.getPost(postId);
  const ref = post ? postRef(post, deps.channelId) : 'a post';
  await deps.tg.sendMessage(deps.ownerId, `Could not process ${ref}: ${reason}.`, [[{ text: 'Retry', callback_data: `rt:${postId}` }]]);
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'POST' && url.pathname === '/telegram/webhook') return webhook(req, env, ctx);
    return env.ASSETS.fetch(req);
  },

  async queue(batch: MessageBatch<Job>, env: Env): Promise<void> {
    const deps = makeDeps(env);
    for (const message of batch.messages) {
      try {
        if (message.body.kind === 'post') await processPost(message.body, deps);
        else await retryPost(message.body.postId, deps);
        message.ack();
      } catch (e) {
        console.error('queue', e);
        if (message.attempts < 3) {
          message.retry({ delaySeconds: 10 * message.attempts });
          continue;
        }
        await reportFailure(deps, message.body, e).catch((n) => console.error('queue notify', n));
        message.ack();
      }
    }
  },
} satisfies ExportedHandler<Env, Job>;
