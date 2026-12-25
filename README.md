# Expenses & Income bot

A Telegram Mini App for tracking personal income, spending and balances, with an optional bot that turns the posts in an "Expenses & Income" channel into entries automatically. A post can be typed text in any language, a voice message or a photo of a receipt. The bot reads it, saves one or more entries in English, and confirms in a private chat. The Mini App shows balances, net worth and monthly spending, and every entry can be edited there.

It is built for one person. Only the owner's Telegram account and channel are accepted, and everything else is ignored.

| | |
|---|---|
| Runtime | One Cloudflare Worker: Telegram webhook, queue consumer, weekly cron, Mini App and its API |
| Database | Cloudflare D1 (SQLite), reachable only through the Worker's binding. There is no database key. |
| Reading posts (optional) | Claude Opus 5.5 (`claude-opus-5-5`), structured JSON output, low effort, server-side refusal fallback |
| Voice | ElevenLabs Scribe v2 speech to text |
| Mini App | React 19 + Vite, served as static assets by the same Worker |
| Tests | Vitest, 141 tests, no network access |
| Language | TypeScript, strict mode, throughout |

## Screenshots

The Mini App inside Telegram, shown with the built-in sample data (`DEV_FAKE_USER=1`), not real figures.

<table>
  <tr>
    <td align="center" valign="top"><img src="docs/screenshots/overview.png" width="200" alt="Overview: money available now, net worth, the month's income and spending, an entry that needs an amount, and spending by category"><br><sub>Overview</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/entries.png" width="200" alt="Entries: every entry of the month grouped by day, with search and type and category filters"><br><sub>Entries</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/add-entry.png" width="200" alt="Adding an entry by hand: amount, currency, account, category, description and date"><br><sub>Add an entry</sub></td>
  </tr>
  <tr>
    <td align="center" valign="top"><img src="docs/screenshots/entry-editor.png" width="200" alt="Editing an entry: type, amount, currency, account, category, description and date"><br><sub>Edit an entry</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/accounts.png" width="200" alt="Accounts: cash, card, dollars, savings and investments with their balances"><br><sub>Accounts</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/categories.png" width="200" alt="Categories: spending and income categories with their icons"><br><sub>Categories</sub></td>
  </tr>
</table>

## What it does

- **Add entries by hand.** The Add button in the app records an expense, income or transfer in a few taps. This works on its own, with no AI and no paid API.
- **Or let the bot read your posts** (optional, needs an Anthropic API key). Any input works: `obed 45 ming`, `taxi 30k`, `зарплата 12 млн`, `$20 coffee`, a voice note, or a receipt photo. Results are stored in English.
- **One post, many entries.** "lunch 45k and taxi 20k" becomes two entries.
- **Confirmation.** Each post gets a confirmation in the bot chat with Edit and Delete buttons. Edit takes a plain-language instruction ("make it 50k, card").
- **Missing amounts.** When an amount is missing, the bot asks "How much was it?". The answer can be `45000`, `45 ming`, `45.000` or `$20`.
- **Edited posts.** Editing a channel post updates its entries. If those entries were changed by hand, the bot asks before replacing them.
- **Two currencies.** UZS and USD. Each entry also stores its UZS value at the Central Bank of Uzbekistan rate for that day.
- **Accounts.** Cash, card, savings and investments, with opening balances. Transfers between them count as neither income nor spending.
- **Weekly summary.** Every Sunday at 20:00 Tashkent time.
- **Import.** Old posts can be brought in from a Telegram Desktop export.

## How it works

```mermaid
flowchart LR
  TG[Telegram] -- webhook --> W[Worker fetch]
  W -- channel post --> Q[(Queue expenses-posts)]
  Q --> C[Worker queue consumer]
  C -- voice --> EL[ElevenLabs Scribe]
  C -- text, transcript, photo --> AI[Claude Opus 5.5]
  C --> DB[(D1)]
  C -- confirmation --> TG
  W -- private chat, buttons --> B[bot handlers] --> DB
  MA[Mini App] -- /api with initData --> W --> DB
  CRON[Cron, Sunday] --> S[weekly summary] --> TG
  Q -. after 6 retries .-> DLQ[(Dead-letter queue)]
```

What happens to a channel post:

1. **Webhook.** Telegram calls `/telegram/webhook`. The Worker checks the `X-Telegram-Bot-Api-Secret-Token` header and the chat id, then puts the post on the queue. It answers Telegram only after the queue accepted it, so a failed enqueue makes Telegram resend the post instead of losing it.
2. **Queue.** The queue consumer handles one post at a time (`max_concurrency: 1`). That keeps each run within the free plan's subrequest limit and stops two deliveries of the same post from racing each other.
3. **Pipeline** (`src/worker/pipeline/process-post.ts`):
   - Store the post, keyed by chat and message id, so a redelivery or an edit updates it instead of duplicating it.
   - Turn voice into text and send photos as base64 (Telegram file URLs contain the bot token, so they never leave the Worker).
   - Ask Claude for structured entries.
   - Resolve accounts and categories, fetch the exchange rate when USD is involved, and save.
4. **Confirmation.** The bot confirms in the private chat, and asks a question for each entry whose amount is unclear.
5. **Failures.** A failed run is retried with growing delays. After the third attempt the owner gets a message with a Retry button. If even that message cannot be sent, the job is kept for a later retry rather than dropped.

## Design decisions

The full design is in [`docs/superpowers/specs/2026-12-21-expenses-bot-design.md`](docs/superpowers/specs/2026-12-21-expenses-bot-design.md) and the task-by-task plan in [`docs/superpowers/plans/2026-12-24-expenses-bot.md`](docs/superpowers/plans/2026-12-24-expenses-bot.md). The calls most worth reviewing:

- **Never guess an amount.** If Claude marks an entry as uncertain, or an amount is missing, zero or negative, the entry is saved as `pending` or `review`. It is left out of every total until the owner answers or fixes it.
- **Balances are money actually held.** Each account has an opening balance and a date. A balance is the opening amount plus entries after that date. Transfers move money between accounts and are not spending. Savings and investment accounts count toward net worth but not "available now".
- **Currencies stay separate.** An entry is booked in its own currency on an account in that currency. When the currencies differ (buying dollars with sums), the destination amount is stored or asked for, never assumed.
- **Rates never block saving.** The fallback order is: the cached rate for the date, then the CBU API (5 s timeout), then the nearest cached rate before or after the date, then a built-in approximate rate. Future dates are not cached.
- **One storage interface.** `Repo` (`src/worker/db/repo.ts`) has two implementations: `MemoryRepo` for tests and local development, and `D1Repo` in production. Both pass the same test suite (`test/db/repo.test.ts`). The D1 version runs it against Node's built-in SQLite with the real migration applied.
- **Security.**
  - The webhook needs the secret header.
  - Every `/api` call carries Telegram `initData`, which is checked with HMAC-SHA256 and rejected after 24 hours. The user id must equal `OWNER_ID`.
  - All secrets are Worker secrets. `.dev.vars` is git-ignored.
  - `DEV_FAKE_USER=1` turns the sign-in check off for local work only. It is never in `wrangler.jsonc`, and the import script refuses to run while it is set.

## Project layout

```
src/
  worker/
    index.ts            fetch, queue and scheduled handlers
    queue.ts            retry policy and failure notices
    pipeline/           process-post.ts (post -> entries), confirm.ts (messages)
    ai/                 extract.ts (Claude prompt + JSON schema), transcribe.ts (Scribe)
    bot/                private chat replies and inline-button callbacks
    api/routes.ts       Mini App API: overview, transactions, accounts, categories
    telegram/           Bot API client, webhook parsing, initData check
    db/                 Repo interface, D1Repo, MemoryRepo, seed and dev sample data
    money.ts            amount parsing ("45 ming", "1,5 млн", "$20") and conversion
    balances.ts         balances, available now, net worth
    rates.ts            USD/UZS rate with fallbacks
    summary.ts          weekly summary text
  app/                  Mini App: screens, SVG icons, donut chart
  shared/               types and number parsing used by both sides
migrations/             D1 schema and starting accounts and categories
scripts/                find-ids, setup-telegram, import-history
test/                   mirrors src/; helpers/ has fakes and the SQLite stand-in for D1
```

## Where to start reading

1. `src/worker/pipeline/process-post.ts`, the core: how a post becomes entries and what counts as unclear.
2. `src/worker/ai/extract.ts`, the prompt and output schema sent to Claude.
3. `src/worker/money.ts` and `src/worker/balances.ts`, which handle the money.
4. `src/worker/queue.ts` and `src/worker/index.ts`, for failure handling.
5. `test/review-fixes.test.ts`, regression tests for the issues the final review found, one per issue.

## Tests

```
npm test            # 141 tests
npm run typecheck
npm run build:app
```

Tests never call Telegram, Claude, ElevenLabs or the CBU. Each of those is injected and faked in `test/helpers/fakes.ts`. The work followed test-driven development: each fix in `test/review-fixes.test.ts` was written as a failing test first.

## Known limitations

These were found in review and deliberately left for later. None of them changes a saved amount.

- A date Claude returns in an invalid format becomes today.
- Renaming the "Other" category leaves posts with no clear category uncategorised instead of filed under it.
- Editing an uncertain entry in the app marks it saved without a "check this" label.
- Switching an entry between expense and income keeps its old category.
- The bot's Edit instruction cannot move an entry to a hidden account or category.
- Video notes, image files sent as documents and service messages are not handled specially.
- An edited post whose text did not change is still read again.
- On a slow connection, the Entries screen can briefly show an older search result.
- A photo album becomes one post per photo.

## Running your own copy

You need a Cloudflare account. That is enough for the Mini App with entries added by hand. To have the bot read channel posts, also add an Anthropic API key (Console credits are billed separately from a claude.ai subscription), and an ElevenLabs key for voice messages. Without an Anthropic key the bot skips channel posts, and anything sent to the bot gets a short reply pointing to the Add button.

1. **Bot.** In Telegram, send `/newbot` to @BotFather and keep the token. Add the bot to your channel as an administrator. Telegram only sends channel posts to admins, and no extra rights are needed.
2. **Install.** `npm install`, then `npx wrangler login`.
3. **Database and queues.**
   ```
   npx wrangler d1 create expenses        # put the database_id into wrangler.jsonc and scripts/remote-db.jsonc
   npx wrangler d1 migrations apply expenses --remote
   npx wrangler queues create expenses-posts
   npx wrangler queues create expenses-posts-dlq
   ```
4. **Secrets.**
   - Copy `.dev.vars.example` to `.dev.vars` and fill in `TELEGRAM_BOT_TOKEN`, plus `ANTHROPIC_API_KEY` and `ELEVENLABS_API_KEY` if you want posts read automatically.
   - Pick a random `TELEGRAM_WEBHOOK_SECRET` (for example `openssl rand -hex 32`) and save each value with `npx wrangler secret put <NAME>`.
5. **Your ids.** Run `npx tsx scripts/find-ids.ts`, then press Start in the bot chat and post in the channel. The script picks up your id and the channel id, writes them to `.dev.vars`, and saves the token and both ids as secrets. Run it before the next step: once a webhook is set, Telegram no longer answers `getUpdates`.
6. **Deploy and connect.** Run `npm run deploy`, then `npx tsx scripts/setup-telegram.ts https://expenses-bot.<name>.workers.dev`. The second command sets the webhook, the menu button that opens the Mini App, and the `/start` command.
7. **Accounts.** In the Mini App, set each account's opening balance and the date it was true on.

Test it by posting `obed 45 ming` in the channel. A confirmation should arrive within a few seconds. To watch the logs, run `npx wrangler tail`.

### Importing old posts

Export the channel from Telegram Desktop as JSON, including photos and voice messages. Then run `npx tsx scripts/import-history.ts "<export folder>"`. Posts go through the same pipeline one at a time, with no confirmations. At the end you get a report: posts read, entries saved, entries to review, posts with nothing found, and failures with reasons. Running it again skips posts already imported. Import only posts from before the bot joined, or they are counted twice.

### Local development

Put `DEV_FAKE_USER=1` in `.dev.vars`, then run `npm run build:app` and `npm run dev`, and open `http://localhost:8787`. The API serves sample data from memory and skips the Telegram sign-in check. Never set this flag on the deployed Worker.

## Costs

For one person, Cloudflare Workers, Queues and D1 fit in their free plans. Claude costs roughly 1 to 2 US cents per text post and a few cents per photo. ElevenLabs bills voice by the minute.
