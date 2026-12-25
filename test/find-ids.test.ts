import { describe, expect, it } from 'vitest';
import { idsFromUpdates } from '../scripts/find-ids';

describe('idsFromUpdates', () => {
  it('takes the owner from a private message and the channel from a post or from being made admin', () => {
    expect(idsFromUpdates([{ message: { chat: { id: 555, type: 'private' }, from: { id: 555 } } }])).toEqual({ ownerId: 555 });
    expect(idsFromUpdates([{ channel_post: { chat: { id: -1001234567890, type: 'channel' } } }])).toEqual({ channelId: -1001234567890 });
    expect(idsFromUpdates([{ my_chat_member: { chat: { id: -1009, type: 'channel' }, from: { id: 555 } } }])).toEqual({ channelId: -1009 });
  });

  it('ignores groups and keeps the latest of each', () => {
    const ids = idsFromUpdates([
      { message: { chat: { id: -42, type: 'group' }, from: { id: 1 } } },
      { message: { chat: { id: 555, type: 'private' }, from: { id: 555 } } },
      { channel_post: { chat: { id: -1001, type: 'channel' } } },
      { channel_post: { chat: { id: -1002, type: 'channel' } } },
    ]);
    expect(ids).toEqual({ ownerId: 555, channelId: -1002 });
  });
});
