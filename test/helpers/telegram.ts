import { createHmac } from 'node:crypto';

/** Builds Mini App initData signed the way Telegram signs it (independent of the code under test). */
export function signInitData(token: string, userId: number, authDate: number, firstName = 'Owner'): string {
  const fields: Record<string, string> = {
    auth_date: String(authDate),
    query_id: 'AAE123',
    user: JSON.stringify({ id: userId, first_name: firstName }),
  };
  const check = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = createHmac('sha256', secret).update(check).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}

export const TEST_ENV = {
  TELEGRAM_BOT_TOKEN: '123:abc',
  TELEGRAM_WEBHOOK_SECRET: 'hook-secret',
  DB: undefined as unknown as D1Database,
};
