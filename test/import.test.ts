import { describe, expect, it } from 'vitest';
import { exportToJobs, runImport } from '../scripts/import-history';
import { ex, pipeline } from './helpers/fakes';

const EXPORT = {
  name: 'Expenses & Income',
  type: 'private_channel',
  id: 1234567890,
  messages: [
    { id: 1, type: 'service', date_unixtime: '1700000000', action: 'create_channel', text: '' },
    { id: 2, type: 'message', date_unixtime: '1700000100', text: ['obed ', { type: 'bold', text: '45 ming' }] },
    { id: 3, type: 'message', date_unixtime: '1700000200', photo: 'photos/photo_3.jpg', width: 1280, height: 960, text: 'Korzinka' },
    { id: 4, type: 'message', date_unixtime: '1700000300', media_type: 'voice_message', file: 'voice_messages/audio_4.ogg', duration_seconds: 12, text: '' },
    { id: 5, type: 'message', date_unixtime: '1700000400', text: '' },
  ],
};

describe('exportToJobs', () => {
  const items = exportToJobs(EXPORT, 'C:/export');

  it('keeps messages with content and skips service and empty ones', () => {
    expect(items.map((i) => i.job.messageId)).toEqual([2, 3, 4]);
  });

  it('joins text parts and marks the source as import', () => {
    expect(items[0].job).toMatchObject({ kind: 'post', source: 'import', chatId: 1234567890, messageId: 2, date: 1700000100, text: 'obed 45 ming', edited: false, photo: null, voice: null });
  });

  it('maps photos and voice messages to local files', () => {
    const [, photo, voice] = items;
    expect(photo.job.photo).toEqual([{ fileId: 'file:3', width: 1280, height: 960 }]);
    expect(photo.job.text).toBe('Korzinka');
    expect(photo.files['file:3']).toBe('C:/export/photos/photo_3.jpg');
    expect(voice.job.voice).toEqual({ fileId: 'file:4', duration: 12 });
    expect(voice.job.text).toBeNull();
    expect(voice.files['file:4']).toBe('C:/export/voice_messages/audio_4.ogg');
  });
});

describe('runImport', () => {
  it('reports results and does not duplicate on a second run', async () => {
    let call = 0;
    const p = pipeline(() => {
      call++;
      if (call === 1) return [ex()];
      if (call === 2) return [ex({ amount: null, description: 'Korzinka' })];
      return [];
    });
    const items = exportToJobs(EXPORT, 'C:/export');
    const deps = { ...p.deps, notify: false };
    const read: string[] = [];
    const reader = (path: string) => (read.push(path), new Uint8Array([1, 2]));
    const report = await runImport(items, deps, () => {}, reader);
    expect(report).toMatchObject({ read: 3, saved: 1, review: 1, empty: [4], failed: [] });
    expect(p.tg.sent).toHaveLength(0);
    expect(read).toEqual(['C:/export/photos/photo_3.jpg', 'C:/export/voice_messages/audio_4.ogg']);

    const again = await runImport(items, deps, () => {}, reader);
    expect(p.repo.txs).toHaveLength(2);
    expect(again.saved + again.review).toBe(2);
  });

  it('records failures and refuses long voice messages', async () => {
    const p = pipeline(() => {
      throw new Error('model down');
    });
    const items = exportToJobs(
      { id: 1, messages: [
        { id: 7, type: 'message', date_unixtime: '1700000000', text: 'taxi 30k' },
        { id: 8, type: 'message', date_unixtime: '1700000000', media_type: 'voice_message', file: 'v.ogg', duration_seconds: 900, text: '' },
      ] },
      'C:/e',
    );
    const report = await runImport(items, { ...p.deps, notify: false }, () => {});
    expect(report.failed).toEqual([
      { messageId: 7, reason: 'model down' },
      { messageId: 8, reason: 'voice message longer than 10 minutes' },
    ]);
  });
});
