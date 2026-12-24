import { postRef } from './pipeline/confirm';
import { choosePhoto, processPost, retryPost, type PipelineDeps } from './pipeline/process-post';
import type { Job, PostJob } from './telegram/webhook';

/** Attempt on which a failing job is reported to the owner. */
export const REPORT_ON_ATTEMPT = 3;

export interface QueueMessage {
  body: Job;
  attempts: number;
  ack(): void;
  retry(opts?: { delaySeconds?: number }): void;
}

/** The stored post's id for a job, so the failure message can offer Retry. */
async function postIdFor(deps: PipelineDeps, job: PostJob): Promise<string> {
  const fileId = job.voice?.fileId ?? (job.photo?.length ? choosePhoto(job.photo) : null);
  const kind = job.voice ? 'voice' : job.photo?.length ? 'photo' : 'text';
  const { post } = await deps.repo.upsertPost({ source: job.source, chatId: job.chatId, messageId: job.messageId, kind, text: job.text, fileId, postedAt: new Date(job.date * 1000).toISOString() });
  return post.id;
}

/** Tells the owner a post failed. Works without the database (no Retry button then). Throws only if Telegram fails. */
async function reportFailure(deps: PipelineDeps, job: Job, error: unknown): Promise<void> {
  const reason = (error instanceof Error ? error.message : String(error)).slice(0, 150);
  try {
    const postId = job.kind === 'retry' ? job.postId : await postIdFor(deps, job);
    const post = await deps.repo.getPost(postId);
    const ref = post ? postRef(post, deps.channelId) : 'a post';
    await deps.tg.sendMessage(deps.ownerId, `Could not process ${ref}: ${reason}.`, [[{ text: 'Retry', callback_data: `rt:${postId}` }]]);
  } catch (dbError) {
    console.error('queue notify (database)', dbError);
    const ref = job.kind === 'post' ? postRef({ source: job.source, messageId: job.messageId, chatId: job.chatId }, deps.channelId) : 'a post';
    await deps.tg.sendMessage(deps.ownerId, `Could not process ${ref}: ${reason}. Post it again once things work.`);
  }
}

export async function handleQueueMessage(message: QueueMessage, deps: PipelineDeps): Promise<void> {
  try {
    if (message.body.kind === 'post') await processPost(message.body, deps);
    else await retryPost(message.body.postId, deps);
    message.ack();
    return;
  } catch (e) {
    console.error('queue', e);
    if (message.attempts < REPORT_ON_ATTEMPT) {
      message.retry({ delaySeconds: 30 * message.attempts });
      return;
    }
    try {
      await reportFailure(deps, message.body, e);
      message.ack();
    } catch (notifyError) {
      // Keep the job rather than drop it silently; the dead-letter queue holds it after the last retry.
      console.error('queue notify', notifyError);
      message.retry({ delaySeconds: 300 });
    }
  }
}
