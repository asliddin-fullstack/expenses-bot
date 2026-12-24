import { vi } from 'vitest';
import type { ExtractedTx } from '../../src/worker/ai/extract';
import { MemoryRepo } from '../../src/worker/db/memory-repo';
import type { PipelineDeps } from '../../src/worker/pipeline/process-post';
import type { InlineButton } from '../../src/worker/telegram/api';
import type { PostJob } from '../../src/worker/telegram/webhook';

export interface Sent { chatId: number; text: string; keyboard?: InlineButton[][]; replyTo?: number; messageId: number }

export function fakeTg() {
  let next = 1000;
  const sent: Sent[] = [];
  const edited: { chatId: number; messageId: number; text: string }[] = [];
  const answered: { id: string; text?: string }[] = [];
  const calls: unknown[] = [];
  const tg = {
    sent, edited, answered, calls,
    sendMessage: vi.fn(async (chatId: number, text: string, keyboard?: InlineButton[][], replyTo?: number) => {
      const messageId = ++next;
      sent.push({ chatId, text, keyboard, replyTo, messageId });
      return { message_id: messageId };
    }),
    editMessageText: vi.fn(async (chatId: number, messageId: number, text: string) => void edited.push({ chatId, messageId, text })),
    answerCallback: vi.fn(async (id: string, text?: string) => void answered.push({ id, text })),
    downloadFile: vi.fn(async () => new Uint8Array([1])),
    call: vi.fn(async (...a: unknown[]) => void calls.push(a)),
  };
  return tg;
}

export const ex = (over: Partial<ExtractedTx> = {}): ExtractedTx => ({
  type: 'expense', amount: 45000, currency: 'UZS', account: null, toAccount: null, toAmount: null, toCurrency: null,
  category: 'Food', description: 'Lunch', date: '2026-12-23', uncertain: false, ...over,
});

export const CHANNEL = -1001234567890;
export const OWNER = 42;

export function job(over: Partial<PostJob> = {}): PostJob {
  return { kind: 'post', source: 'channel', chatId: CHANNEL, messageId: 412, edited: false, date: 1766480000, text: 'obed 45 ming', photo: null, voice: null, ...over };
}

export function pipeline(extracted: ExtractedTx[] | (() => ExtractedTx[]) = [ex()]) {
  const repo = new MemoryRepo();
  const tg = fakeTg();
  const extract = vi.fn(async () => (typeof extracted === 'function' ? extracted() : extracted));
  const transcribe = vi.fn(async () => 'obedga qirq besh ming');
  const loadMedia = vi.fn(async (_id: string) => new Uint8Array([65, 66, 67]));
  const deps: PipelineDeps = {
    repo, tg: tg as never, ownerId: OWNER, channelId: CHANNEL, extract, transcribe,
    rate: async () => 12850, loadMedia, now: () => new Date('2026-12-24T07:00:00Z'), notify: true,
  };
  return { repo, tg, extract, transcribe, loadMedia, deps };
}
