import { describe, expect, it } from 'vitest';
import { makeEnqueue, NO_AI_REPLY } from '../src/worker/ai-off';

const job = (source: 'channel' | 'private') => ({ kind: 'post', source, chatId: 1, messageId: 2 }) as never;

describe('makeEnqueue', () => {
  it('queues jobs when an Anthropic key is set', async () => {
    const sent: unknown[] = [];
    const notes: string[] = [];
    const enqueue = makeEnqueue({ ANTHROPIC_API_KEY: 'sk-ant-x' }, async (j) => void sent.push(j), async (t) => void notes.push(t));
    await enqueue(job('channel'));
    expect(sent).toHaveLength(1);
    expect(notes).toEqual([]);
  });

  it('without a key, skips channel posts silently and explains private messages', async () => {
    const sent: unknown[] = [];
    const notes: string[] = [];
    const enqueue = makeEnqueue({ ANTHROPIC_API_KEY: '' }, async (j) => void sent.push(j), async (t) => void notes.push(t));
    await enqueue(job('channel'));
    await enqueue(job('private'));
    expect(sent).toEqual([]);
    expect(notes).toEqual([NO_AI_REPLY]);
    expect(NO_AI_REPLY).toMatch(/Add/);
  });
});
