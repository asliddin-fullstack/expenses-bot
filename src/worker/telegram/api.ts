export type InlineButton = { text: string; callback_data: string };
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

  sendMessage(chatId: number, text: string, keyboard?: InlineButton[][], replyTo?: number): Promise<{ message_id: number }> {
    return this.call('sendMessage', {
      chat_id: chatId,
      text,
      link_preview_options: { is_disabled: true },
      ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
      ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
    });
  }

  async editMessageText(chatId: number, messageId: number, text: string, keyboard?: InlineButton[][]): Promise<void> {
    await this.call('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text,
      link_preview_options: { is_disabled: true },
      reply_markup: { inline_keyboard: keyboard ?? [] },
    });
  }

  async answerCallback(id: string, text?: string): Promise<void> {
    await this.call('answerCallbackQuery', { callback_query_id: id, ...(text ? { text } : {}) });
  }

  /** Downloads a file's bytes. The file URL contains the token, so it never leaves this method. */
  async downloadFile(fileId: string): Promise<Uint8Array> {
    const file = await this.call<{ file_path: string }>('getFile', { file_id: fileId });
    const res = await this.fetchFn(`https://api.telegram.org/file/bot${this.token}/${file.file_path}`);
    if (!res.ok) throw new Error(`telegram download: ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }
}
