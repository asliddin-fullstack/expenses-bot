export interface Env {
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  DB: D1Database;
  /** Dev only: accept every Mini App call as a sample user with sample data. Never set in production. */
  DEV_FAKE_USER?: string;
  ASSETS: Fetcher;
}
