import type { PostSource } from '../../shared/types';
import type { Env } from '../env';

export interface PostJob {
  kind: 'post';
  source: PostSource;
  chatId: number;
  messageId: number;
  edited: boolean;
  /** unix seconds */
  date: number;
  text: string | null;
  photo: { fileId: string; width: number; height: number }[] | null;
  voice: { fileId: string; duration: number } | null;
}
export type Job = PostJob | { kind: 'retry'; postId: string };

/* eslint-disable @typescript-eslint/no-explicit-any -- raw Telegram update objects */
export function toPostJob(msg: any, source: PostSource, edited: boolean): PostJob {
  return {
    kind: 'post',
    source,
    chatId: msg.chat.id,
    messageId: msg.message_id,
    edited,
    date: msg.date,
    text: msg.text ?? msg.caption ?? null,
    photo: Array.isArray(msg.photo) ? msg.photo.map((p: any) => ({ fileId: p.file_id, width: p.width, height: p.height })) : null,
    voice: msg.voice ? { fileId: msg.voice.file_id, duration: msg.voice.duration } : null,
  };
}

export async function handleUpdate(
  update: any,
  env: Env,
  deps: { enqueue: (job: Job) => Promise<void>; onPrivate: (msg: any) => Promise<void>; onCallback: (cb: any) => Promise<void> },
): Promise<void> {
  const channelId = Number(env.CHANNEL_ID);
  const ownerId = Number(env.OWNER_ID);
  const post = update.channel_post ?? update.edited_channel_post;
  if (post) {
    if (post.chat?.id === channelId) await deps.enqueue(toPostJob(post, 'channel', Boolean(update.edited_channel_post)));
    return;
  }
  const msg = update.message;
  if (msg) {
    if (msg.chat?.type === 'private' && msg.from?.id === ownerId) await deps.onPrivate(msg);
    return;
  }
  const cb = update.callback_query;
  if (cb && cb.from?.id === ownerId) await deps.onCallback(cb);
}
