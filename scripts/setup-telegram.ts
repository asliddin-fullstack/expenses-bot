/// <reference types="node" />
/**
 * Points the bot at the deployed Worker and adds the Mini App menu button.
 *   npx tsx scripts/setup-telegram.ts https://expenses-bot.<you>.workers.dev
 * Reads TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET from .dev.vars.
 */
import { readDevVars } from './dev-vars';

async function call(token: string, method: string, body: object) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as { ok: boolean; description?: string };
  console.log(`${method}: ${data.ok ? 'ok' : `failed (${data.description})`}`);
  return data.ok;
}

async function main() {
  const url = process.argv[2]?.replace(/\/+$/, '');
  if (!url?.startsWith('https://')) {
    console.log('Usage: npx tsx scripts/setup-telegram.ts https://<your-worker-url>');
    process.exit(1);
  }
  const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_WEBHOOK_SECRET: secret } = readDevVars();
  if (!token || !secret) {
    console.log('Put TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET in .dev.vars first.');
    process.exit(1);
  }
  const results = [
    await call(token, 'setWebhook', {
      url: `${url}/telegram/webhook`,
      secret_token: secret,
      allowed_updates: ['message'],
      drop_pending_updates: true,
    }),
    await call(token, 'setChatMenuButton', { menu_button: { type: 'web_app', text: 'Open app', web_app: { url: `${url}/` } } }),
    await call(token, 'setMyName', { name: 'Money Manager' }),
    await call(token, 'setMyShortDescription', { short_description: 'Track what you earn, spend and save, in so’m and dollars.' }),
    await call(token, 'setMyShortDescription', { language_code: 'ru', short_description: 'Доходы, расходы и накопления в сумах и долларах.' }),
    await call(token, 'setMyShortDescription', { language_code: 'uz', short_description: 'Daromad, xarajat va jamgʻarmalar soʻm va dollarda.' }),
    await call(token, 'setMyDescription', { description: 'Keep track of what you earn, spend and save, in so’m and dollars. Tap Start, then Open app. Your entries are private to you.' }),
    await call(token, 'setMyDescription', { language_code: 'ru', description: 'Следите за доходами, расходами и накоплениями в сумах и долларах. Нажмите «Старт», затем «Открыть». Ваши записи видите только вы.' }),
    await call(token, 'setMyDescription', { language_code: 'uz', description: 'Daromad, xarajat va jamgʻarmalaringizni soʻm va dollarda kuzatib boring. «Start»ni, keyin «Ochish»ni bosing. Yozuvlaringizni faqat siz koʻrasiz.' }),
    await call(token, 'setMyCommands', { commands: [{ command: 'start', description: 'Open the app' }] }),
    await call(token, 'setMyCommands', { language_code: 'ru', commands: [{ command: 'start', description: 'Открыть приложение' }] }),
    await call(token, 'setMyCommands', { language_code: 'uz', commands: [{ command: 'start', description: 'Ilovani ochish' }] }),
  ];
  process.exit(results.every(Boolean) ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
