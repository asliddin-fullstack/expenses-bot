<div align="center">

# Money Manager

**A Telegram Mini App for keeping track of what you earn, spend and save, in so'm and dollars. In English, Russian and Uzbek.**

Open [@money_manager_uz_bot](https://t.me/money_manager_uz_bot), tap Open app, and add an entry in a few seconds. Anyone can use it, and each person's books are private to them.

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-f38020?logo=cloudflare&logoColor=white)
![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![Tests](https://img.shields.io/badge/tests-97%20passing-2ea44f)
![Cost](https://img.shields.io/badge/runs%20on-free%20plans-555)

<br>

<img src="docs/screenshots/home.png" width="230" alt="Home: what you spent this month compared with last month, money available now, net worth, income, savings, and spending by category">
&nbsp;&nbsp;
<img src="docs/screenshots/add-entry.png" width="230" alt="Adding an expense: a large amount, a grid of category icons, account chips, and Today or Yesterday">
&nbsp;&nbsp;
<img src="docs/screenshots/entries.png" width="230" alt="Entries: the month's entries grouped by day with each day's spending, search, and filters">

<sub>Home, adding an entry, and the month's entries. Sample data, not real figures.</sub>

</div>

---

## What you get

- **Your language.** The first screen asks for English, Русский or Oʻzbekcha, with Telegram's own language picked already. Change it any time in More. Starter accounts and categories follow the language; names you typed yourself stay as they are. The bot greets people in their Telegram language.
- **Your own private books.** Open the bot and you get accounts and categories ready to use. Nobody else can see or change your entries.
- **A fast Add sheet.** The amount field opens with the keypad, the categories you use most come first, and Today or Yesterday is one tap.
- **This month at a glance.** What you spent compared with last month, money available now, net worth, income, money put aside, and a chart of where it went. Tap a category to see its entries.
- **Swipe to delete, with Undo.** On the Entries tab, swipe an entry left to delete it; Undo puts it back.
- **So'm and dollars.** Every entry uses its account's currency and also keeps its so'm value at the Central Bank of Uzbekistan rate for that day. Buying dollars with so'm fills in the received amount at that rate, and you can correct it.
- **Feels like Telegram.** It follows your Telegram light or dark theme and uses Telegram's own main button, back button and haptics.
- **Erase my data.** One button in More deletes everything you have stored.

<details>
<summary><b>More screens</b></summary>
<br>

<table>
  <tr>
    <td align="center" valign="top"><img src="docs/screenshots/welcome.png" width="200" alt="Welcome screen for a first-time user"><br><sub>First open</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/accounts.png" width="200" alt="Accounts: cash and cards, savings and investments with their balances"><br><sub>Accounts</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/home-light.png" width="200" alt="Home in Telegram's light theme"><br><sub>Light theme</sub></td>
  </tr>
</table>

</details>

## Built with

| Part | What it uses |
|---|---|
| Server | One Cloudflare Worker: the Telegram webhook, the Mini App, and its API |
| Database | Cloudflare D1 (SQLite), reachable only through the Worker's binding. Every row carries its owner's Telegram id. |
| Mini App | React 19 and Vite, served by the same Worker. Custom SVG icons, Manrope and Unbounded fonts, a cobalt and turquoise palette from Rishtan ceramics, light and dark. |
| Bot | Answers private messages with an Open app button. It reads nothing else. |
| Languages | English, Russian, Uzbek (Latin) in `src/app/i18n.ts`, one typed dictionary per language |
| Tests | Vitest, 97 tests, no network access |

## Quick start

You need a Cloudflare account and a Telegram bot. Everything runs on free plans.

```bash
npm install
npx wrangler login
npx wrangler d1 create expenses          # put the database_id into wrangler.jsonc
npx wrangler d1 migrations apply expenses --remote
```

1. **Bot.** Send `/newbot` to @BotFather and keep the token.
2. **Secrets.** Copy `.dev.vars.example` to `.dev.vars`, fill in `TELEGRAM_BOT_TOKEN`, and pick a random `TELEGRAM_WEBHOOK_SECRET` (for example `openssl rand -hex 32`). Save both with `npx wrangler secret put <NAME>`.
3. **Deploy.** `npm run deploy`, then `npx tsx scripts/setup-telegram.ts https://expenses-bot.<name>.workers.dev`. This sets the webhook, the menu button that opens the app, and `/start`.
4. Open the bot in Telegram and tap **Open app**.

<details>
<summary><b>Upgrading from the single-owner version</b></summary>
<br>

The first version accepted only its owner and read a channel with Claude. Migration `0002_users.sql` adds a `users` table and a `user_id` column to accounts, categories and entries, keeps every saved entry, drops posts and entries still waiting for an amount, and puts the old rows under a placeholder user `0`.

1. Back up first: `npx wrangler d1 export expenses --remote --output backup.sql`.
2. `npx wrangler d1 migrations apply expenses --remote`.
3. Move the rows to your Telegram id: insert your `users` row (copying user `0`, with `onboarded = 1`), set `user_id` to your id on `accounts`, `categories` and `transactions`, then remove user `0`.
4. Deploy, run `setup-telegram.ts` again, and remove the secrets and queues that are no longer used (`OWNER_ID`, `CHANNEL_ID`, `ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY`, the `expenses-posts` queues).

</details>

<details>
<summary><b>Local development</b></summary>
<br>

Run `npm run build:app`, then `npx wrangler dev --var DEV_FAKE_USER:1` and open `http://localhost:8787`. The API serves sample data from memory and skips the Telegram sign-in check. `DEV_FAKE_USER:new` starts as a first-time user instead. Never set this flag on the deployed Worker.

```bash
npm test             # 97 tests
npm run typecheck
npm run build:app
```

</details>

## How it works

```mermaid
flowchart LR
  U[Telegram user] -- /start --> TG[Telegram]
  TG -- webhook --> W[Worker]
  W -- Open app button --> TG
  MA[Mini App] -- /api with initData --> W
  W -- user_id on every query --> DB[(D1)]
  W -- USD rate --> CBU[Central Bank of Uzbekistan]
```

1. **Sign-in.** Every `/api` call carries Telegram `initData`. The Worker checks its HMAC-SHA256 signature with the bot token and rejects it after 24 hours. The Telegram user id inside becomes the owner of everything that call reads or writes.
2. **First call.** If the user is new, the Worker creates their books: five accounts and fifteen categories. The insert is insert-or-ignore, so two first calls at once still create one set.
3. **Every query is scoped.** The storage layer hands out a `Ledger` per user, and every query in it filters on `user_id`. Another user's id gives 404, never their data.
4. **Limits.** Because anyone can open it: 20 accounts, 60 categories, 500 new entries a day and 50,000 entries per user. Past a limit the API answers 429.

## For reviewers

The design is in [`docs/superpowers/specs/2026-12-25-public-mini-app-design.md`](docs/superpowers/specs/2026-12-25-public-mini-app-design.md) and the plan in [`docs/superpowers/plans/2026-12-25-public-mini-app.md`](docs/superpowers/plans/2026-12-25-public-mini-app.md). The first, single-owner version's design and plan are next to them.

<details>
<summary><b>Design decisions worth reviewing</b></summary>
<br>

- **One database, a user id on every row.** Chosen over a D1 database or a Durable Object per user: one migration, one backup, and the free plan's limits are shared rather than multiplied. Names are unique per user (`unique(user_id, name)`).
- **Balances are money actually held.** Each account has an opening balance and a date; its balance is that amount plus the entries after the date. Transfers are not spending. Savings and investments count toward net worth but not "available now".
- **The server decides currency.** An entry always uses its account's currency, whatever the app sends, and a category must match the entry type.
- **Rates never block saving.** The cached rate for the date, then the CBU API (5 s timeout), then the nearest cached rate, then a built-in approximate rate.
- **Delete is soft.** Deleting sets `deleted_at`, which is what makes Undo possible; deleted entries are left out of every total. Erase my data removes the rows for real.
- **One storage interface.** `Store` and `Ledger` (`src/worker/db/repo.ts`) have a memory version for tests and local work and a D1 version for production. Both pass the same suite; the D1 one runs against Node's built-in SQLite with every migration applied.

</details>

<details>
<summary><b>Where to start reading</b></summary>
<br>

1. `src/worker/api/routes.ts`: sign-in, first-call setup, limits, and the entry rules (`settle`).
2. `src/worker/db/d1-repo.ts`: how every query is scoped to one user.
3. `test/api/routes.test.ts`: privacy between two users, limits, and Undo.
4. `src/app/screens/EntrySheet.tsx`: the Add sheet.
5. `src/worker/balances.ts`: the money.

</details>

<details>
<summary><b>Project layout</b></summary>
<br>

```
src/
  worker/
    index.ts            webhook and /api routing
    api/routes.ts       Mini App API: me, overview, entries, accounts, categories
    telegram/           Bot API client, webhook reply, initData check
    db/                 Store and Ledger, D1 and memory versions, starter books, dev sample data
    balances.ts         balances, available now, net worth
    rates.ts            USD/UZS rate with fallbacks
  app/
    main.tsx            tabs, Add button, Undo bar, first-open gate
    telegram.ts         theme, main button, back button, haptics
    screens/            Home, Entries, EntrySheet, Accounts, More, Onboarding
  shared/               types and number parsing used by both sides
migrations/             D1 schema
scripts/setup-telegram  webhook, menu button and commands
test/                   mirrors src/; helpers/ has the SQLite stand-in for D1
```

</details>

## Costs

Cloudflare Workers and D1 free plans cover it: 100,000 requests a day and 5 GB of storage. There is no AI or other paid service.
