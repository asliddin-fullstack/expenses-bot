import { describe, expect, it } from 'vitest';
import { postRef } from '../../src/worker/pipeline/confirm';

describe('postRef', () => {
  const base = { id: 'p', chatId: -1001234567890, messageId: 412, kind: 'text' as const, text: null, fileId: null, postedAt: '' };
  it('links channel posts', () => {
    expect(postRef({ ...base, source: 'channel' }, -1001234567890)).toBe('post #412 t.me/c/1234567890/412');
  });
  it('names private messages and imported posts', () => {
    expect(postRef({ ...base, source: 'private', chatId: 42 }, -1001234567890)).toBe('message #412');
    expect(postRef({ ...base, source: 'import' }, -1001234567890)).toBe('post #412');
  });
});
