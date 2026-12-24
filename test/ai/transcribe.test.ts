import { describe, expect, it, vi } from 'vitest';
import { transcribe } from '../../src/worker/ai/transcribe';

describe('transcribe', () => {
  it('posts the audio to ElevenLabs Scribe and returns the text', async () => {
    const f = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ text: 'obedga qirq besh ming' })));
    expect(await transcribe('el-key', new Uint8Array([1, 2, 3]), f)).toBe('obedga qirq besh ming');
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://api.elevenlabs.io/v1/speech-to-text');
    expect((init!.headers as Record<string, string>)['xi-api-key']).toBe('el-key');
    const form = init!.body as FormData;
    expect(form.get('file')).toBeInstanceOf(Blob);
    expect(form.get('model_id')).toBe('scribe_v2');
  });

  it('throws on an error status', async () => {
    const f = vi.fn(async () => new Response('nope', { status: 500 }));
    await expect(transcribe('k', new Uint8Array([1]), f)).rejects.toThrow('500');
  });
});
