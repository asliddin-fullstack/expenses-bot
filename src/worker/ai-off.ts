import type { Job } from './telegram/webhook';

export const NO_AI_REPLY =
  'Reading posts is switched off because no Anthropic API key is set. Open the app with the menu button and tap Add to record an entry.';

/**
 * Queues post-reading jobs only when the bot can read them. Without an Anthropic key the
 * Mini App is the way in: channel posts are skipped quietly, anything sent to the bot gets one hint.
 */
export function makeEnqueue(
  env: { ANTHROPIC_API_KEY?: string },
  send: (job: Job) => Promise<void>,
  tellOwner: (text: string) => Promise<void>,
): (job: Job) => Promise<void> {
  if (env.ANTHROPIC_API_KEY) return send;
  return async (job) => {
    if (job.kind === 'post' && job.source === 'channel') return;
    await tellOwner(NO_AI_REPLY);
  };
}
