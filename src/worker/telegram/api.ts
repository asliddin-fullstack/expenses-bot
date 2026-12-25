import type { WebAppButton } from './webhook';

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** Minimal Telegram Bot API client. Never sends parse_mode: every message is plain text. */
export class TelegramApi {
  constructor(private token: string, private fetchFn: FetchFn = (u, i) => fetch(u, i)) {}

  async call<T>(method: string, body: object): Promise<T> {
    const res = await this.fetchFn(`https://api.telegram.org/bot${this.token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as { ok: boolean; result?: T; description?: string };
    if (!json.ok) throw new Error(`telegram ${method}: ${json.description ?? res.status}`);
    return json.result as T;
  }

  sendMessage(chatId: number, text: string, keyboard?: WebAppButton[][]): Promise<{ message_id: number }> {
    return this.call('sendMessage', {
      chat_id: chatId,
      text,
      link_preview_options: { is_disabled: true },
      ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
    });
  }
}
