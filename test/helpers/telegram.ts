import { createHmac } from 'node:crypto';

/** Builds Mini App initData signed the way Telegram signs it (independent of the code under test). */
export function signInitData(token: string, userId: number, authDate: number): string {
  const fields: Record<string, string> = {
    auth_date: String(authDate),
    query_id: 'AAE123',
    user: JSON.stringify({ id: userId, first_name: 'Owner' }),
  };
  const check = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = createHmac('sha256', secret).update(check).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}

export const TEST_ENV = {
  TELEGRAM_BOT_TOKEN: '123:abc',
  TELEGRAM_WEBHOOK_SECRET: 'hook-secret',
  OWNER_ID: '42',
  CHANNEL_ID: '-1001234567890',
  ANTHROPIC_API_KEY: 'x',
  ELEVENLABS_API_KEY: 'x',
  SUPABASE_URL: 'http://localhost',
  SUPABASE_SERVICE_KEY: 'x',
};
