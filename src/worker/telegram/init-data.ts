const enc = new TextEncoder();

async function hmac(key: Uint8Array<ArrayBuffer> | ArrayBuffer, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(data));
}
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Verifies Telegram Mini App initData (signature + age ≤ 24 h). Returns the user or null. */
export async function verifyInitData(initData: string, botToken: string, nowSec = Math.floor(Date.now() / 1000)): Promise<{ userId: number; firstName: string } | null> {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const check = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = await hmac(enc.encode('WebAppData'), botToken);
  if (hex(await hmac(secret, check)) !== hash) return null;
  const authDate = Number(params.get('auth_date'));
  if (!Number.isFinite(authDate) || nowSec - authDate > 86400) return null;
  try {
    const user = JSON.parse(params.get('user') ?? '{}');
    const id = Number(user.id);
    const firstName = typeof user.first_name === 'string' ? user.first_name.slice(0, 64) : '';
    return Number.isSafeInteger(id) && id > 0 ? { userId: id, firstName } : null;
  } catch {
    return null;
  }
}
