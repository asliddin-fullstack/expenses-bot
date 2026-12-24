export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** ElevenLabs batch speech-to-text model (the API reference's documented id). */
export const SCRIBE_MODEL = 'scribe_v2';

export async function transcribe(apiKey: string, audio: Uint8Array, fetchFn: FetchFn = (u, i) => fetch(u, i)): Promise<string> {
  const form = new FormData();
  form.append('file', new Blob([audio as Uint8Array<ArrayBuffer>], { type: 'audio/ogg' }), 'voice.ogg');
  form.append('model_id', SCRIBE_MODEL);
  const res = await fetchFn('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': apiKey }, body: form });
  if (!res.ok) throw new Error(`transcription failed: ${res.status}`);
  const body = (await res.json()) as { text?: string };
  return (body.text ?? '').trim();
}
