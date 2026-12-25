export type WebAppButton = { text: string; web_app: { url: string } };
export type Send = (chatId: number, text: string, keyboard: WebAppButton[][]) => Promise<unknown>;

export const WELCOME = (name: string) =>
  `Hi ${name || 'there'}. Expenses & Income keeps track of what you earn, spend and save, in so'm and dollars. Tap Open app to start. Your entries are private to you.`;

/** The bot has one job: point people to the Mini App. Only private chats get an answer. */
/* eslint-disable @typescript-eslint/no-explicit-any -- raw Telegram update objects */
export async function handleUpdate(update: any, appUrl: string, send: Send): Promise<void> {
  const msg = update?.message;
  if (!msg || msg.chat?.type !== 'private' || typeof msg.chat.id !== 'number') return;
  const name = typeof msg.from?.first_name === 'string' ? msg.from.first_name.slice(0, 64) : '';
  await send(msg.chat.id, WELCOME(name), [[{ text: 'Open app', web_app: { url: appUrl } }]]);
}
