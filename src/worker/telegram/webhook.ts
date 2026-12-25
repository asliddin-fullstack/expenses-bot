import type { Language } from '../../shared/types';

export type WebAppButton = { text: string; web_app: { url: string } };
export type Send = (chatId: number, text: string, keyboard: WebAppButton[][]) => Promise<unknown>;

const TEXT: Record<Language, { welcome: (name: string) => string; open: string }> = {
  en: {
    welcome: (name) => `Hi ${name || 'there'}. Expenses & Income keeps track of what you earn, spend and save, in so'm and dollars. Tap Open app to start. Your entries are private to you.`,
    open: 'Open app',
  },
  ru: {
    welcome: (name) => `Привет, ${name || 'друг'}. «Расходы и доходы» помогает следить за тем, сколько вы зарабатываете, тратите и откладываете, в сумах и долларах. Нажмите «Открыть», чтобы начать. Ваши записи видите только вы.`,
    open: 'Открыть',
  },
  uz: {
    welcome: (name) => `Salom, ${name || 'doʻstim'}. «Xarajat va daromad» qancha topganingiz, sarflaganingiz va jamgʻarganingizni soʻm va dollarda hisoblab boradi. Boshlash uchun «Ochish» tugmasini bosing. Yozuvlaringizni faqat siz koʻrasiz.`,
    open: 'Ochish',
  },
};

/** Telegram's language_code to one of ours; anything else gets English. */
export const botLanguage = (code: unknown): Language => (code === 'ru' || code === 'uz' ? code : 'en');

export const WELCOME = (name: string, code?: unknown) => TEXT[botLanguage(code)].welcome(name);

/** The bot has one job: point people to the Mini App. Only private chats get an answer. */
/* eslint-disable @typescript-eslint/no-explicit-any -- raw Telegram update objects */
export async function handleUpdate(update: any, appUrl: string, send: Send): Promise<void> {
  const msg = update?.message;
  if (!msg || msg.chat?.type !== 'private' || typeof msg.chat.id !== 'number') return;
  const name = typeof msg.from?.first_name === 'string' ? msg.from.first_name.slice(0, 64) : '';
  const lang = botLanguage(msg.from?.language_code);
  await send(msg.chat.id, TEXT[lang].welcome(name), [[{ text: TEXT[lang].open, web_app: { url: appUrl } }]]);
}
