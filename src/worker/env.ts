// Job is typed in Task 4 (telegram/webhook.ts).
type Job = unknown;

export interface Env {
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  OWNER_ID: string;
  CHANNEL_ID: string;
  ANTHROPIC_API_KEY: string;
  ELEVENLABS_API_KEY: string;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_KEY: string;
  /** Dev only: accept every Mini App call as the owner. Never set in production. */
  DEV_FAKE_USER?: string;
  POSTS: Queue<Job>;
  ASSETS: Fetcher;
}
