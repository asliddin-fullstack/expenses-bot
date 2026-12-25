# Expenses & Income bot

A Telegram bot and Mini App for the "Expenses & Income" channel.

- Post in the channel the way you already do: typed text in any language, a voice message, or a photo of a receipt or a purchase.
- The bot reads each post, turns it into one or more entries in English (amount, currency, category, account, date) and sends a confirmation to your private chat with Edit and Delete buttons.
- If an amount is missing it asks "How much was it?". Reply with a number such as `30k`, `45 ming` or `$20`.
- Editing a channel post updates its entries. If you changed those entries by hand, the bot asks before replacing them.
- Every Sunday at 20:00 (Tashkent) you get a short weekly summary.
- The Mini App (menu button in the bot chat) shows money available now, net worth, the month's income and spending by category, every entry with search and filters, and your accounts and categories. Everything there can be edited.

How it is built: one Cloudflare Worker (Telegram webhook, a queue for the slow work, the Mini App and its API), a Supabase Postgres database, Claude Opus 5.5 for reading posts and photos, and ElevenLabs Scribe for voice messages. Only your Telegram account and your channel are accepted; everyone else is ignored.

## Setup

You need a Cloudflare account, a Supabase account, an Anthropic Console account and an ElevenLabs account.

1. **Bot.** In Telegram, open @BotFather, send `/newbot`, and keep the token it gives you.
2. **Channel.** Add the bot to your channel as an administrator. Telegram only sends channel posts to bots that are admins. It needs no special rights beyond that.
3. **Your ids.** Send `/start` to your new bot. Then open `https://api.telegram.org/bot<token>/getUpdates` in a browser:
   - `OWNER_ID` is `message.from.id` of your `/start` message.
   - `CHANNEL_ID` is `channel_post.chat.id` after you post anything in the channel (it starts with `-100`).
   Do this before step 8: once the webhook is set, `getUpdates` stops returning anything.
4. **Keys.** Create an API key in the Anthropic Console (console.anthropic.com) and one in ElevenLabs (Developers, API keys; it needs Speech to Text access).
5. **Database.** Use a Supabase project (a new one, or an existing one: the tables live in their own `expenses` schema and touch nothing else). In its SQL editor, run `supabase/migrations/0001_init.sql`. Then under Integrations, Data API, Settings, add `expenses` to **Exposed schemas** and save. From Project Settings, API Keys, copy the project URL and the `service_role` (secret) key.
6. **Secrets.** Pick a random webhook secret (letters and digits, for example from `openssl rand -hex 32`). Then:
   ```
   npm install
   npx wrangler login
   npx wrangler queues create expenses-posts
   npx wrangler queues create expenses-posts-dlq
   npx wrangler secret put TELEGRAM_BOT_TOKEN
   npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
   npx wrangler secret put OWNER_ID
   npx wrangler secret put CHANNEL_ID
   npx wrangler secret put ANTHROPIC_API_KEY
   npx wrangler secret put ELEVENLABS_API_KEY
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_SERVICE_KEY
   ```
   Also copy `.dev.vars.example` to `.dev.vars` and fill in the same values. The scripts below read it. It is git-ignored; never commit it.
7. **Deploy.** `npm run deploy`. Note the `https://expenses-bot.<name>.workers.dev` address it prints.
8. **Connect Telegram.** `npx tsx scripts/setup-telegram.ts https://expenses-bot.<name>.workers.dev`. It sets the webhook, the Open menu button and the `/start` command, and prints `ok` for each.
9. **Accounts.** Open the Mini App, go to Accounts, and set each account's opening balance and the date it was true on. Rename, hide or add accounts as you like. The account marked default is used when a post names none.

Test it: post `obed 45 ming` in the channel. A confirmation should arrive in the bot chat within a few seconds. To watch the logs, run `npx wrangler tail`.

## Importing old posts

1. In Telegram Desktop, open the channel, choose Export chat history, tick Photos and Voice messages, and pick the JSON format.
2. Make sure `.dev.vars` holds the real secrets (and no `DEV_FAKE_USER` line).
3. Run `npx tsx scripts/import-history.ts "<path to the export folder>"`.

Posts are imported one at a time. At the end you get a report: posts read, entries saved, entries that need review, posts with no transaction found, and failures with the reason. Entries whose amount was unclear are not counted until you fix them in the Mini App, where they appear under "Needs your attention". Running the import again skips posts that were already imported. Import only posts from before the bot was added, or they will be counted twice.

## Development

```
npm test           # unit tests
npm run typecheck
npm run dev        # local Worker on http://localhost:8787
```

For a local look at the Mini App without Telegram, put `DEV_FAKE_USER=1` in `.dev.vars`, run `npm run build:app` and `npm run dev`, and open `http://localhost:8787`. The API then serves sample data from memory and skips the Telegram sign-in check. Never set `DEV_FAKE_USER` as a secret on the deployed Worker: it turns the sign-in check off.

Costs: Cloudflare Workers and Queues and Supabase fit in their free plans for one person. Claude costs roughly 1 to 2 US cents per text post and a few cents per photo (Opus 5.5 at low effort). ElevenLabs bills voice by the minute.
