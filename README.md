<div align="center">

# Expenses & Income

**A Telegram Mini App that keeps track of what you earn, spend and save.**

Add an entry in a few taps, or let the bot read your channel posts: text in any language, voice notes and receipt photos.

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-f38020?logo=cloudflare&logoColor=white)
![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![Tests](https://img.shields.io/badge/tests-141%20passing-2ea44f)
![Cost](https://img.shields.io/badge/runs%20on-free%20plans-555)

<br>

<img src="docs/screenshots/overview.png" width="230" alt="Overview: money available now, net worth, the month's income and spending, an entry that needs an amount, and spending by category">
&nbsp;&nbsp;
<img src="docs/screenshots/add-entry.png" width="230" alt="Adding an entry by hand: amount, currency, account, category, description and date">
&nbsp;&nbsp;
<img src="docs/screenshots/entries.png" width="230" alt="Entries: every entry of the month grouped by day, with search and type and category filters">

<sub>Overview, adding an entry, and the month's entries. Sample data, not real figures.</sub>

</div>

---

## What you get

### In the app

- **Available now and net worth.** Cash and cards you can spend today, and everything you own including savings and investments.
- **Each month at a glance.** Income, spending, money moved to savings, and a chart of where it went by category.
- **Add, edit, delete.** Expenses, income and transfers between accounts in a few taps. No AI and no paid service needed.
- **Search and filter.** Find any entry by text, type or category.
- **Your own accounts and categories.** Opening balances, new accounts and categories, rename, hide.
- **Two currencies.** UZS and USD. Every entry also keeps its UZS value at the Central Bank of Uzbekistan rate for that day.

### With the bot (optional)

Turn it on by adding an Anthropic API key. Without one, the bot stays quiet and the app works on its own.

- **Write it however you like.** `obed 45 ming`, `taxi 30k`, `зарплата 12 млн`, `$20 coffee`, a voice note or a receipt photo. Entries are saved in English.
- **One post, several entries.** "lunch 45k and taxi 20k" becomes two.
- **Confirmation in the bot chat**, with Edit and Delete buttons. Edit takes plain words: "make it 50k, card".
- **It never guesses an amount.** If one is missing, the bot asks "How much was it?" and the entry stays out of the totals until you answer.
- **Edited posts update their entries.** If you changed those entries by hand, the bot asks before replacing them.
- **Weekly summary** every Sunday at 20:00 Tashkent time.
- **History import** from a Telegram Desktop export.

<details>
<summary><b>More screens</b></summary>
<br>

<table>
  <tr>
    <td align="center" valign="top"><img src="docs/screenshots/entry-editor.png" width="200" alt="Editing an entry: type, amount, currency, account, category, description and date"><br><sub>Edit an entry</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/accounts.png" width="200" alt="Accounts: cash, card, dollars, savings and investments with their balances"><br><sub>Accounts</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/categories.png" width="200" alt="Categories: spending and income categories with their icons"><br><sub>Categories</sub></td>
  </tr>
</table>

</details>

## Built with

| Part | What it uses |
|---|---|
| Server | One Cloudflare Worker: Telegram webhook, queue consumer, weekly cron, the Mini App and its API |
| Database | Cloudflare D1 (SQLite), reachable only through the Worker's binding. There is no database key. |
| Mini App | React 19 and Vite, served by the same Worker. Custom SVG icons. |
| Reading posts | Claude Opus 5.5 with structured JSON output and a server-side refusal fallback (optional) |
| Voice | ElevenLabs Scribe v2 (optional) |
| Tests | Vitest, 141 tests, no network access |

It is built for one person: only the owner's Telegram account and channel are accepted.

## Quick start

The free setup is the Mini App with entries added by hand. You need a Cloudflare account and a Telegram bot.

```bash
npm install
npx wrangler login

npx wrangler d1 create expenses          # put the database_id into wrangler.jsonc and scripts/remote-db.jsonc
npx wrangler d1 migrations apply expenses --remote
npx wrangler queues create expenses-posts
npx wrangler queues create expenses-posts-dlq
```

1. **Bot.** Send `/newbot` to @BotFather and keep the token. Add the bot to your channel as an administrator; it needs no extra rights.
2. **Secrets.** Copy `.dev.vars.example` to `.dev.vars` and fill in `TELEGRAM_BOT_TOKEN`. Pick a random `TELEGRAM_WEBHOOK_SECRET` (for example `openssl rand -hex 32`) and save it with `npx wrangler secret put TELEGRAM_WEBHOOK_SECRET`.
3. **Your ids.** Run `npx tsx scripts/find-ids.ts`, press Start in the bot chat and post once in the channel. The script finds both ids and saves them, with the token, as secrets. Do this before the next step, because Telegram stops answering `getUpdates` once a webhook is set.
4. **Deploy.** `npm run deploy`, then `npx tsx scripts/setup-telegram.ts https://expenses-bot.<name>.workers.dev`. This sets the webhook, the menu button that opens the app, and `/start`.
5. **Accounts.** Open the app from the menu button and enter how much is in each account today.

**To have posts read automatically,** save `ANTHROPIC_API_KEY` (and `ELEVENLABS_API_KEY` for voice) with `npx wrangler secret put`. Anthropic Console credits are billed separately from a claude.ai subscription. Then post `obed 45 ming` in the channel; a confirmation should arrive within a few seconds. `npx wrangler tail` shows the logs.

<details>
<summary><b>Importing old posts</b></summary>
<br>

Export the channel from Telegram Desktop as JSON, including photos and voice messages, then run:

```bash
npx tsx scripts/import-history.ts "<export folder>"
```

Posts go through the same pipeline one at a time, with no confirmations. The report at the end lists posts read, entries saved, entries to review, posts with nothing found, and failures with reasons. Running it again skips posts already imported. Import only posts from before the bot joined, or they are counted twice. This needs an Anthropic API key.

</details>

<details>
<summary><b>Local development</b></summary>
<br>

Put `DEV_FAKE_USER=1` in `.dev.vars`, run `npm run build:app` and `npm run dev`, and open `http://localhost:8787`. The API serves sample data from memory and skips the Telegram sign-in check. Never set this flag on the deployed Worker; the import script refuses to run while it is set.

```bash
npm test             # 141 tests
npm run typecheck
npm run build:app
```

</details>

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

Entries added in the app go straight from the Mini App through `/api` to D1. A channel post takes the longer path:

1. **Webhook.** The Worker checks the secret header and the chat id, then queues the post. It answers Telegram only after the queue accepts it, so a failed enqueue makes Telegram resend the post instead of losing it. With no Anthropic key, channel posts are skipped here.
2. **Queue.** One post at a time (`max_concurrency: 1`). This keeps each run within the free plan's subrequest limit and stops two deliveries of the same post from racing.
3. **Pipeline** (`src/worker/pipeline/process-post.ts`). Store the post by chat and message id, so redeliveries and edits update it. Turn voice into text and send photos as base64 (Telegram file URLs contain the bot token, so they never leave the Worker). Ask Claude for structured entries, resolve accounts and categories, fetch the rate when USD is involved, and save.
4. **Confirmation** in the private chat, with a question for each entry whose amount is unclear.
5. **Failures** are retried with growing delays. After the third attempt the owner gets a message with a Retry button. If even that cannot be sent, the job is kept for a later retry.

## For reviewers

The full design is in [`docs/superpowers/specs/2026-12-21-expenses-bot-design.md`](docs/superpowers/specs/2026-12-21-expenses-bot-design.md) and the task-by-task plan is in [`docs/superpowers/plans/2026-12-24-expenses-bot.md`](docs/superpowers/plans/2026-12-24-expenses-bot.md).

<details>
<summary><b>Design decisions worth reviewing</b></summary>
<br>

- **Never guess an amount.** If Claude marks an entry as uncertain, or an amount is missing, zero or negative, the entry is saved as `pending` or `review` and left out of every total until it is answered or fixed.
- **Balances are money actually held.** Each account has an opening balance and a date; its balance is that amount plus the entries after the date. Transfers are not spending. Savings and investments count toward net worth but not "available now".
- **Currencies stay separate.** An entry is booked in its own currency on an account in that currency. When currencies differ (buying dollars with sums), the destination amount is stored or asked for, never assumed.
- **Rates never block saving.** The order is the cached rate for the date, then the CBU API (5 s timeout), then the nearest cached rate, then a built-in approximate rate. Future dates are not cached.
- **One rule set for app and bot.** Entries created or edited in the app go through the same validation and conversion (`settle` in `src/worker/api/routes.ts`).
- **One storage interface.** `Repo` (`src/worker/db/repo.ts`) has `MemoryRepo` for tests and local work and `D1Repo` for production. Both pass the same suite (`test/db/repo.test.ts`); the D1 version runs against Node's built-in SQLite with the real migration applied.
- **Security.** The webhook needs the secret header. Every `/api` call carries Telegram `initData`, which is checked with HMAC-SHA256 and rejected after 24 hours, and its user id must equal `OWNER_ID`. All secrets are Worker secrets, and `.dev.vars` is git-ignored.

</details>

<details>
<summary><b>Where to start reading</b></summary>
<br>

1. `src/worker/pipeline/process-post.ts`: how a post becomes entries and what counts as unclear.
2. `src/worker/ai/extract.ts`: the prompt and output schema sent to Claude.
3. `src/worker/money.ts` and `src/worker/balances.ts`: the money.
4. `src/worker/queue.ts` and `src/worker/index.ts`: failure handling.
5. `test/review-fixes.test.ts`: one regression test per issue the final review found, each written failing first.

Tests never call Telegram, Claude, ElevenLabs or the CBU; each is injected and faked in `test/helpers/fakes.ts`.

</details>

<details>
<summary><b>Project layout</b></summary>
<br>

```
src/
  worker/
    index.ts            fetch, queue and scheduled handlers
    ai-off.ts           skips post reading when no Anthropic key is set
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

</details>

<details>
<summary><b>Known limitations</b></summary>
<br>

These were found in review and left for later. None of them changes a saved amount.

- A date Claude returns in an invalid format becomes today.
- Renaming the "Other" category leaves posts with no clear category uncategorised.
- Editing an uncertain entry in the app marks it saved without a "check this" label.
- Switching an entry between expense and income keeps its old category.
- The bot's Edit instruction cannot move an entry to a hidden account or category.
- Video notes, images sent as files and service messages are not handled specially.
- An edited post whose text did not change is still read again.
- On a slow connection, the Entries screen can briefly show an older search result.
- A photo album becomes one post per photo.

</details>

## Costs

For one person, Cloudflare Workers, Queues and D1 fit in their free plans, so the app with hand-added entries costs nothing. If you turn the bot on, Claude costs roughly 1 to 2 US cents per text post and a few cents per photo, and ElevenLabs bills voice by the minute.
