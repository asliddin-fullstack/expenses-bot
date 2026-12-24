# Expenses & Income Bot + Mini App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Telegram bot that turns every post in the owner's "Expenses & Income" channel (text in any language, voice, photo) into English transactions across accounts, plus a Telegram Mini App that shows balances, charts and an editable list.

**Architecture:** One Cloudflare Worker: `fetch` handles the Telegram webhook (acks fast, enqueues), the Mini App's `/api/*`, and serves the built React app as static assets; a `queue` consumer does the slow work (download media → ElevenLabs Scribe → Claude extraction → Supabase → confirmation in the owner's private chat); a `scheduled` handler sends the Sunday summary. All data access goes through a `Repo` interface (Supabase in production, in-memory in tests).

**Tech Stack:** TypeScript, Cloudflare Workers + Queues + static assets (wrangler), Supabase (Postgres, `@supabase/supabase-js`), `@anthropic-ai/sdk` (Claude Opus 5.5), ElevenLabs Speech-to-Text REST, React 19 + Vite for the Mini App, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-expenses-bot-design.md`

## Global Constraints

- No emojis anywhere: bot messages, Mini App, README copy. Mini App uses SVG icons (hand-made components, one consistent stroke style).
- Bot messages are plain text — never set `parse_mode` (user text with `_*[]` must not break messages).
- Stored category names and descriptions are English, whatever the input language.
- Single user: every update not from `CHANNEL_ID` or `OWNER_ID`, and every Mini App call whose verified user id ≠ `OWNER_ID`, is ignored / 403.
- Never save a guessed amount: missing/uncertain amount → `status: 'pending'` (live) or `'review'` (import); pending/review never count in totals.
- Never overwrite a manual correction silently (edited-post flow asks Replace / Keep mine).
- Never drop a post silently: failures and "no transaction found" are reported to the owner's private chat.
- Model `claude-opus-5-5`, `output_config.effort: "low"`, structured output via `output_config.format` (JSON schema), refusal fallbacks `fallbacks: "default"` with beta `server-side-fallback-2026-07-01`. Before writing the call, read the claude-api skill's `typescript/claude-api/README.md` for the exact SDK shapes.
- Media go to Claude/ElevenLabs as bytes/base64 — never pass Telegram file URLs (they contain the bot token).
- Currencies: `UZS`, `USD` only. UZS amounts integers; USD 2 decimals. USD→UZS uses the CBU rate for the transaction's date; the rate is stored on the transaction.
- Hidden accounts and categories are not offered to Claude but still count in balances.
- Weekly summary cron: `0 15 * * 0` (Sunday 20:00 Asia/Tashkent).
- Secrets (wrangler secrets, never committed): `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `OWNER_ID`, `CHANNEL_ID`, `ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`.
- Commit messages: short, plain, human-sounding (e.g. "add amount parser").

## Review Focus

1. **Telegram or the queue delivers the same post twice** → exactly one set of transactions (posts unique on `(source, chat_id, message_id)`; reprocessing a non-edited post that already has transactions is a no-op). Test in Task 6.
2. **Number replies in mixed languages** ("45 ming", "45k", "1,5 mln", "1.5 млн", "12 500", "$20", "20 dollar") → correct amount and currency; anything else → not treated as a number. Test in Task 1.
3. **CBU rate service down or no rate for that day** → fall back to the latest cached rate on or before the date; saving is never blocked. Test in Task 3.
4. **Old or forged Mini App `initData`** (bad hash, `auth_date` older than 24 h, other user id) → 401/403. Test in Tasks 4 and 9.
5. **Large photo / long voice** → the largest Telegram `PhotoSize` with `width` and `height` ≤ 1600 is used (fits Claude's image limits); a voice message over 10 minutes is refused with a message to the owner instead of being transcribed. Test in Task 6.

---

## File Structure

```
expenses-bot/
  package.json, tsconfig.json, vitest.config.ts, wrangler.jsonc, vite.config.ts, .gitignore, .dev.vars.example
  supabase/migrations/0001_init.sql        schema + seed accounts/categories
  src/shared/types.ts                       domain types shared by worker and app
  src/worker/index.ts                       fetch / queue / scheduled entry
  src/worker/env.ts                         Env bindings type
  src/worker/money.ts                       parseAmount, formatMoney
  src/worker/db/repo.ts                     Repo interface
  src/worker/db/memory-repo.ts              in-memory Repo (tests, dev)
  src/worker/db/supabase-repo.ts            Supabase Repo
  src/worker/balances.ts                    account balances, available, net worth, month stats
  src/worker/rates.ts                       CBU USD rate with cache fallback
  src/worker/telegram/api.ts                Bot API client
  src/worker/telegram/init-data.ts          Mini App initData verification
  src/worker/telegram/webhook.ts            update routing → queue jobs / private / callbacks
  src/worker/ai/extract.ts                  Claude: extractTransactions, applyEdit
  src/worker/ai/transcribe.ts               ElevenLabs Scribe
  src/worker/pipeline/process-post.ts       queue consumer for posts
  src/worker/pipeline/confirm.ts            confirmation / question text + keyboards
  src/worker/bot/private.ts                 private-chat replies (pending, edit, /start)
  src/worker/bot/callbacks.ts               Edit / Delete / Replace / Keep / Retry buttons
  src/worker/summary.ts                     weekly summary text + send
  src/worker/api/routes.ts                  Mini App REST API
  src/app/                                  React Mini App (main.tsx, api.ts, icons.tsx, charts.tsx, screens/*)
  scripts/setup-telegram.ts                 setWebhook + menu button
  scripts/import-history.ts                 Telegram Desktop export importer
  test/...                                  mirrors src/worker
  README.md
```

---

### Task 1: Scaffold + amount parsing

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `wrangler.jsonc`, `.gitignore`, `.dev.vars.example`, `src/shared/types.ts`, `src/worker/env.ts`, `src/worker/money.ts`
- Test: `test/money.test.ts`

**Interfaces:**
- Produces (`src/shared/types.ts`):
  ```ts
  export type Currency = 'UZS' | 'USD';
  export type TxType = 'expense' | 'income' | 'transfer';
  export type TxStatus = 'saved' | 'pending' | 'review';
  export type AccountKind = 'spending' | 'savings' | 'investment';
  export type PostSource = 'channel' | 'private' | 'import';
  export type PostKind = 'text' | 'voice' | 'photo';
  export interface Account { id: string; name: string; currency: Currency; kind: AccountKind; openingBalance: number; openingDate: string; isDefault: boolean; hidden: boolean; currentValue: number | null }
  export interface Category { id: string; name: string; type: 'expense' | 'income'; icon: string; hidden: boolean; sort: number }
  export interface Post { id: string; source: PostSource; chatId: number; messageId: number; kind: PostKind; text: string | null; fileId: string | null; postedAt: string }
  export interface Transaction { id: string; postId: string | null; type: TxType; amount: number | null; currency: Currency; amountUzs: number | null; rate: number | null; accountId: string; toAccountId: string | null; toAmount: number | null; toCurrency: Currency | null; categoryId: string | null; description: string; occurredOn: string; status: TxStatus; manuallyEdited: boolean; deletedAt: string | null; imported: boolean; questionMessageId: number | null; createdAt: string }
  ```
  Dates are `YYYY-MM-DD` strings; timestamps ISO strings.
- Produces (`src/worker/env.ts`): `interface Env` with the eight secrets from Global Constraints (strings), optional `DEV_FAKE_USER?: string`, `POSTS: Queue<Job>`, `ASSETS: Fetcher`. `Job` is defined in Task 4 (`webhook.ts`).
- Produces (`src/worker/money.ts`):
  - `parseAmount(input: string): { amount: number; currency: Currency } | null`
  - `formatMoney(amount: number, currency: Currency): string` → `"45,000 UZS"`, `"20.50 USD"`.

- [ ] **Step 1: Scaffold.** `git init`; `npm init -y`; dev deps: `typescript`, `wrangler`, `vitest`, `@cloudflare/workers-types`, `vite`, `@vitejs/plugin-react`, `react`, `react-dom`, `@types/react`, `@types/react-dom`, `tsx`; deps: `@anthropic-ai/sdk`, `@supabase/supabase-js`. Scripts: `test` (`vitest run`), `typecheck` (`tsc --noEmit`), `build:app` (`vite build`), `dev` (`wrangler dev`), `deploy` (`npm run build:app && wrangler deploy`). `wrangler.jsonc`: name `expenses-bot`, `main` `src/worker/index.ts`, `compatibility_date` `2026-11-01`, `compatibility_flags` `["nodejs_compat"]`, `observability.enabled` true, queue producer + consumer `expenses-posts` bound as `POSTS` (`max_retries` 3), cron `0 15 * * 0`, `assets` `{ directory: "dist/app", binding: "ASSETS", not_found_handling: "single-page-application", run_worker_first: ["/api/*", "/telegram/*"] }`. `.gitignore`: `node_modules`, `dist`, `.wrangler`, `.dev.vars`, `export/`. `.dev.vars.example` lists the eight secret names with empty values.

- [ ] **Step 2: Write failing tests** in `test/money.test.ts`:
  ```ts
  expect(parseAmount('45 ming')).toEqual({ amount: 45000, currency: 'UZS' });
  expect(parseAmount('45k')).toEqual({ amount: 45000, currency: 'UZS' });
  expect(parseAmount('45 тысяч')).toEqual({ amount: 45000, currency: 'UZS' });
  expect(parseAmount('1,5 mln')).toEqual({ amount: 1500000, currency: 'UZS' });
  expect(parseAmount('1.5 млн')).toEqual({ amount: 1500000, currency: 'UZS' });
  expect(parseAmount('12 500')).toEqual({ amount: 12500, currency: 'UZS' });
  expect(parseAmount('45000')).toEqual({ amount: 45000, currency: 'UZS' });
  expect(parseAmount('$20')).toEqual({ amount: 20, currency: 'USD' });
  expect(parseAmount('20.5 dollar')).toEqual({ amount: 20.5, currency: 'USD' });
  expect(parseAmount('20 доллар')).toEqual({ amount: 20, currency: 'USD' });
  expect(parseAmount('yesterday lunch')).toBeNull();
  expect(parseAmount('')).toBeNull();
  expect(formatMoney(45000, 'UZS')).toBe('45,000 UZS');
  expect(formatMoney(20.5, 'USD')).toBe('20.50 USD');
  ```
- [ ] **Step 3: Run** `npm test` → FAIL (module missing).
- [ ] **Step 4: Implement** `parseAmount` / `formatMoney`. The whole trimmed input must be a single amount (number + optional multiplier + optional currency; `$` may precede). Multipliers: `k|ming|минг|тыс|тысяч|тысячи` ×1000; `mln|million|млн|миллион` ×1,000,000. USD markers: `$|usd|dollar|dollars|доллар|долларов`. A space between digit groups of three is a thousands separator; a single `,` or `.` followed by 1–2 digits is a decimal. Case-insensitive.
- [ ] **Step 5: Run** `npm test && npm run typecheck` → PASS.
- [ ] **Step 6: Commit** `git add -A && git commit -m "scaffold project, add amount parser"`

---

### Task 2: Database schema + Repo

**Files:**
- Create: `supabase/migrations/0001_init.sql`, `src/worker/db/repo.ts`, `src/worker/db/memory-repo.ts`, `src/worker/db/supabase-repo.ts`
- Test: `test/db/memory-repo.test.ts`

**Interfaces:**
- Produces (`src/worker/db/repo.ts`):
  ```ts
  export type NewPost = Omit<Post, 'id'>;
  export type NewTransaction = Omit<Transaction, 'id' | 'createdAt' | 'deletedAt' | 'manuallyEdited'> & { manuallyEdited?: boolean };
  export interface TxQuery { from?: string; to?: string; search?: string; type?: TxType; categoryId?: string; statuses?: TxStatus[]; includeDeleted?: boolean }
  export interface Repo {
    upsertPost(p: NewPost): Promise<{ post: Post; existed: boolean }>; // keyed by (source, chatId, messageId); updates text/fileId when existed
    getPost(id: string): Promise<Post | null>;
    listAccounts(): Promise<Account[]>;
    saveAccount(a: Omit<Account, 'id'> & { id?: string }): Promise<Account>; // setting isDefault clears it on others
    listCategories(): Promise<Category[]>;
    saveCategory(c: Omit<Category, 'id'> & { id?: string }): Promise<Category>;
    getTransaction(id: string): Promise<Transaction | null>;
    listTransactionsForPost(postId: string, includeDeleted?: boolean): Promise<Transaction[]>;
    listTransactions(q: TxQuery): Promise<Transaction[]>; // ordered occurredOn desc, createdAt desc; search matches description case-insensitively
    insertTransactions(txs: NewTransaction[]): Promise<Transaction[]>;
    updateTransaction(id: string, patch: Partial<Transaction>): Promise<Transaction>;
    softDeleteTransactions(ids: string[]): Promise<void>;
    findPendingByQuestion(messageId: number): Promise<Transaction | null>;
    latestPending(): Promise<Transaction | null>; // status 'pending', not deleted, newest createdAt
    getRate(date: string): Promise<number | null>;
    latestRateOnOrBefore(date: string): Promise<number | null>;
    putRate(date: string, usdUzs: number): Promise<void>;
    getState<T>(key: string): Promise<T | null>;
    setState(key: string, value: unknown | null): Promise<void>; // null deletes
  }
  ```
- Produces: `class MemoryRepo implements Repo` (constructor seeds the same starter accounts/categories as the migration) and `class SupabaseRepo implements Repo` (`constructor(url: string, serviceKey: string)`; maps snake_case columns ↔ camelCase).

- [ ] **Step 1: Write the migration.** Tables `accounts`, `categories`, `posts` (unique `(source, chat_id, message_id)`), `transactions` (FKs; `amount numeric null`; `status text check in ('saved','pending','review')`; index on `occurred_on`), `rates (date date primary key, usd_uzs numeric not null)`, `bot_state (key text primary key, value jsonb not null)`. Enable RLS on every table, no policies. Seed accounts: Cash UZS (UZS, spending, default), Card UZS (UZS, spending), Cash USD (USD, spending), Savings (UZS, savings), Investments (USD, investment), all opening 0 dated `2026-01-01`. Seed categories (icon key = lowercase name, spaces → `-`): expense Food, Groceries, Transport, Home, Bills, Health, Shopping, Education, Fun, Gifts, Other; income Salary, Freelance, Gift, Other income.
- [ ] **Step 2: Write failing tests** for `MemoryRepo`: `upsertPost` twice with same key → second returns `existed: true` and the same id; `saveAccount({...isDefault:true})` leaves exactly one default; `listTransactions({ search: 'LUNCH' })` finds "Lunch"; soft-deleted rows excluded unless `includeDeleted`; `latestPending` returns newest pending; `latestRateOnOrBefore('2026-12-25')` returns the 12-24 rate when only that exists; `setState(k, null)` then `getState(k)` → null.
- [ ] **Step 3: Run** → FAIL. **Step 4: Implement** `Repo`, `MemoryRepo`, `SupabaseRepo`. **Step 5: Run** `npm test && npm run typecheck` → PASS. (SupabaseRepo is exercised against the real project in Task 12.)
- [ ] **Step 6: Commit** `"add schema and repo"`

---

### Task 3: Balances + CBU rates

**Files:**
- Create: `src/worker/balances.ts`, `src/worker/rates.ts`
- Test: `test/balances.test.ts`, `test/rates.test.ts`

**Interfaces:**
- Consumes: `Repo`, domain types.
- Produces:
  ```ts
  export interface AccountBalance { account: Account; balance: number; value: number; gain: number | null } // value = currentValue ?? balance; gain = currentValue - balance for investment accounts with currentValue, else null
  export function accountBalances(accounts: Account[], txs: Transaction[]): AccountBalance[];
  export function totals(balances: AccountBalance[], usdUzs: number): { available: number; netWorth: number }; // UZS, rounded; available = spending accounts' value; netWorth = all accounts' value
  export function monthStats(txs: Transaction[], accounts: Account[], month: string /* YYYY-MM */): { income: number; expense: number; toSavings: number; byCategory: { categoryId: string; amountUzs: number }[] };
  // rates.ts
  export async function usdRate(repo: Repo, date: string, fetchFn?: typeof fetch): Promise<number>;
  ```
- Rules: only `status: 'saved'` and not deleted count, and for balances only `occurredOn >= account.openingDate`. Expense: −amount from `accountId`. Income: +amount. Transfer: −amount from `accountId`, +`toAmount` to `toAccountId`. `toSavings` = transfers whose destination kind is savings or investment, in UZS (`amountUzs`). `byCategory` = expenses by `amountUzs`, descending.
- `usdRate`: cached `repo.getRate(date)` → else GET `https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/${date}/` (response `[{ "Rate": "12850.11", ... }]`), `putRate`, return → on any failure `latestRateOnOrBefore(date)` → if still none, throw `Error('no USD rate')`.

- [ ] **Step 1: Write failing tests.** balances: opening 100,000 + income 50,000 − expense 30,000 → 120,000; transfer 1,270,000 UZS Card → 100 USD Cash USD moves both; pending and deleted ignored; a tx dated before `openingDate` ignored; investment with `currentValue` 1200 and balance 1000 → `gain` 200; `totals` converts USD at the given rate and excludes savings/investment from `available`; `monthStats` counts a transfer into Savings in `toSavings`, not in `expense`. rates: cache hit makes no fetch; fetch result is cached; fetch throws → returns the latest earlier cached rate.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"add balances and usd rates"`

---

### Task 4: Telegram client, initData, webhook routing

**Files:**
- Create: `src/worker/telegram/api.ts`, `src/worker/telegram/init-data.ts`, `src/worker/telegram/webhook.ts`, `src/worker/index.ts`
- Test: `test/telegram/init-data.test.ts`, `test/telegram/webhook.test.ts`

**Interfaces:**
- Produces (`api.ts`): `type InlineButton = { text: string; callback_data: string }`; `class TelegramApi { constructor(token: string, fetchFn?: typeof fetch); sendMessage(chatId: number, text: string, keyboard?: InlineButton[][], replyTo?: number): Promise<{ message_id: number }>; editMessageText(chatId: number, messageId: number, text: string, keyboard?: InlineButton[][]): Promise<void>; answerCallback(id: string, text?: string): Promise<void>; downloadFile(fileId: string): Promise<Uint8Array>; call<T>(method: string, body: object): Promise<T> }`. Never sends `parse_mode`. Errors from Telegram (`ok: false`) throw with the description.
- Produces (`init-data.ts`): `async function verifyInitData(initData: string, botToken: string, nowSec?: number): Promise<{ userId: number } | null>` — standard Telegram WebApp check (secret key = HMAC-SHA256(key "WebAppData", data token); hash = HMAC-SHA256 of sorted `key=value` lines joined by `\n`, excluding `hash`), Web Crypto, reject when `auth_date` older than 86,400 s.
- Produces (`webhook.ts`):
  ```ts
  export interface PostJob { kind: 'post'; source: PostSource; chatId: number; messageId: number; edited: boolean; date: number /* unix s */; text: string | null; photo: { fileId: string; width: number; height: number }[] | null; voice: { fileId: string; duration: number } | null }
  export type Job = PostJob | { kind: 'retry'; postId: string };
  export function toPostJob(msg: any, source: PostSource, edited: boolean): PostJob; // text = msg.text ?? msg.caption ?? null
  export async function handleUpdate(update: any, env: Env, deps: { enqueue: (job: Job) => Promise<void>; onPrivate: (msg: any) => Promise<void>; onCallback: (cb: any) => Promise<void> }): Promise<void>;
  ```
  Routing: `channel_post` / `edited_channel_post` whose `chat.id` = `CHANNEL_ID` → enqueue `toPostJob(...)` with `source: 'channel'`. `message` in a private chat from `OWNER_ID` → `onPrivate`. `callback_query` from `OWNER_ID` → `onCallback`. Anything else ignored. Until Task 7, `index.ts` wires `onPrivate` to enqueue a `private` post job and `onCallback` to `answerCallback`.
- `index.ts` `fetch`: `POST /telegram/webhook` checks header `X-Telegram-Bot-Api-Secret-Token === TELEGRAM_WEBHOOK_SECRET` (else 401), runs `handleUpdate` in `ctx.waitUntil`, returns 200 immediately. Other paths → `env.ASSETS.fetch(req)` (API added in Task 9).

- [ ] **Step 1: Write failing tests.** initData: a payload signed in the test with a known token verifies to its user id; tampered field → null; `auth_date` 2 days old → null. webhook: channel post from the right channel enqueues one job with `source: 'channel'`, `edited: false`; `edited_channel_post` → `edited: true`; photo caption becomes `text`; channel post from another chat → nothing; private message from a non-owner → `onPrivate` not called; `fetch` without the secret header → 401.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"add telegram client and webhook"`

---

### Task 5: Claude extraction + ElevenLabs transcription

**Files:**
- Create: `src/worker/ai/extract.ts`, `src/worker/ai/transcribe.ts`
- Test: `test/ai/extract.test.ts`, `test/ai/transcribe.test.ts`

**Interfaces:**
- Produces (`extract.ts`):
  ```ts
  export interface ExtractedTx { type: TxType; amount: number | null; currency: Currency; account: string | null; toAccount: string | null; toAmount: number | null; toCurrency: Currency | null; category: string | null; description: string; date: string; uncertain: boolean }
  export interface ExtractContext { today: string; postDate: string; accounts: Account[]; categories: Category[] } // visible (non-hidden) only
  export interface ExtractInput { text: string | null; image: { base64: string; mediaType: 'image/jpeg' | 'image/png' } | null }
  export function buildSystemPrompt(ctx: ExtractContext): string;
  export async function extractTransactions(client: Anthropic, input: ExtractInput, ctx: ExtractContext): Promise<ExtractedTx[]>;
  export async function applyEdit(client: Anthropic, current: ExtractedTx, instruction: string, ctx: ExtractContext): Promise<ExtractedTx>;
  ```
  `account`/`toAccount` must be an account name from `ctx` or `"Lent / Borrowed"` or null; `category` a category name from `ctx` or null (schema `enum`s built from `ctx`). Prompt rules (from spec): output English; "ming/тысяч/k" = thousand, "mln/миллион" = million, "$/dollar/доллар" = USD, default UZS; date = post date unless the text says otherwise ("yesterday", "kecha", "вчера"); multiple items → multiple transactions; currency exchange, cash↔card, into/out of savings or investments = transfer between the named accounts; lending or borrowing ("qarz", "долг", "lent") = transfer to/from "Lent / Borrowed"; a photo of goods with no visible price → `amount: null, uncertain: true`; any doubt about the number → `uncertain: true`; not money-related → empty list; never invent an amount. Request: model `claude-opus-5-5`, `max_tokens` 4000, effort low, structured output schema `{ transactions: ExtractedTx[] }` (for `applyEdit`: a single `ExtractedTx`), fallbacks default. `stop_reason === 'refusal'` → throw `Error('refused')`.
- Produces (`transcribe.ts`): `async function transcribe(apiKey: string, audio: Uint8Array, fetchFn?: typeof fetch): Promise<string>` — `POST https://api.elevenlabs.io/v1/speech-to-text`, header `xi-api-key`, multipart `file` (`voice.ogg`, `audio/ogg`) + `model_id` (current Scribe model id — check ElevenLabs docs at build time); returns `text`; non-2xx → throw with status.

- [ ] **Step 1: Write failing tests.** `buildSystemPrompt` includes every account and category name and `today`; with a fake Anthropic client returning a canned structured response, `extractTransactions` maps it to `ExtractedTx[]`; the captured request has `model: 'claude-opus-5-5'`, effort `low`, a base64 image block when `image` is given, and no `http` URL anywhere in the payload; refusal → throws. `transcribe` sends `xi-api-key` and a `file` part and returns `text`; 500 → throws.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"add claude extraction and transcription"`

---

### Task 6: Post pipeline (queue consumer)

**Files:**
- Create: `src/worker/pipeline/process-post.ts`, `src/worker/pipeline/confirm.ts`
- Modify: `src/worker/index.ts` (add `queue` handler)
- Test: `test/pipeline/process-post.test.ts`, `test/pipeline/confirm.test.ts`

**Interfaces:**
- Consumes: `Repo`, `TelegramApi`, `ExtractInput`, `ExtractContext`, `ExtractedTx`, `PostJob`, `Job`.
- Produces:
  ```ts
  export interface PipelineDeps { repo: Repo; tg: TelegramApi; ownerId: number; channelId: number; extract: (input: ExtractInput, ctx: ExtractContext) => Promise<ExtractedTx[]>; transcribe: (audio: Uint8Array) => Promise<string>; rate: (date: string) => Promise<number>; loadMedia: (fileId: string) => Promise<Uint8Array>; now: () => Date; notify: boolean /* false for import */ }
  export async function processPost(job: PostJob, deps: PipelineDeps): Promise<Transaction[]>;
  export async function retryPost(postId: string, deps: PipelineDeps): Promise<Transaction[]>; // rebuilds the job from the stored post (text/fileId/kind) and runs processPost as an edit
  export async function toNewTransactions(extracted: ExtractedTx[], ctx: { postId: string | null; repo: Repo; rate: (date: string) => Promise<number>; imported: boolean }): Promise<NewTransaction[]>; // also used by Task 7 and Task 9
  export function choosePhoto(sizes: { fileId: string; width: number; height: number }[]): string; // fileId
  // confirm.ts
  export function txLine(tx: Transaction, accounts: Account[], categories: Category[]): string;
  export function confirmationText(ref: string, txs: Transaction[], accounts: Account[], categories: Category[]): string;
  export function confirmationKeyboard(txs: Transaction[]): InlineButton[][];
  export function questionText(tx: Transaction): string; // "How much was it? (<description>)"
  export function postRef(post: Post, channelId: number): string; // channel: "post #412 t.me/c/<channelId without -100>/412"; private: "message #412"; import: "post #412"
  ```
- Behaviour:
  - `upsertPost` (kind from job; `fileId` = chosen photo or voice file id; `postedAt` from `date`). If the post existed, the job is not `edited`, and it has transactions (including deleted) → return them, send nothing (duplicate delivery).
  - Input: text; voice → `duration > 600` → owner message "Voice message is longer than 10 minutes, please split it." and stop; else `loadMedia` + `transcribe`, store transcript as post `text`; photo → `choosePhoto` (largest with width and height ≤ 1600; if none, the smallest), `loadMedia`, base64, `image/jpeg`.
  - `toNewTransactions`: account null → default account; unknown account name "Lent / Borrowed" → create it (UZS, spending); category null on income/expense → "Other" / "Other income"; transfers have no category; `amountUzs` = round(amount × rate) for USD, amount for UZS; `rate` stored for USD only; `amount: null` or `uncertain` → `status` `'pending'` (`'review'` when `imported`), else `'saved'`.
  - Edited post with existing transactions: if none `manuallyEdited` → soft-delete old, insert new, send confirmation. Otherwise store the new extraction in state `edit:<postId>` and send "<Ref> was edited, but you changed its entries by hand.\nNow saved:\n<old lines>\nNew reading:\n<new lines>" with buttons `Replace` (`rp:<postId>`) / `Keep mine` (`km:<postId>`).
  - Empty extraction → owner message "No transaction found in <ref>."
  - When `notify`: one confirmation message to `ownerId`: first line `Saved from <ref>`, then one `txLine` per tx — `Expense · Food · Lunch · 45,000 UZS · Cash UZS`; transfer `Transfer · Card UZS → Cash USD · 1,270,000 UZS → 100.00 USD`; pending lines end with `· amount needed`. Keyboard: per tx a row `Edit` (`ed:<txId>`) / `Delete` (`dl:<txId>`), labels suffixed ` 1`, ` 2`… when more than one tx. Each pending tx then gets its own `questionText` message; its `message_id` saved as `questionMessageId`.
  - `queue` handler: builds real deps from `env` (`SupabaseRepo`, Anthropic client, `transcribe`, `usdRate`, `tg.downloadFile`), `notify: true`; on error with `message.attempts < 3` → `message.retry()`; on the last attempt → owner message "Could not process <ref>: <short reason>." with `Retry` (`rt:<postId>`) and `ack()`. `retry` jobs → `retryPost`.

- [ ] **Step 1: Write failing tests** with `MemoryRepo`, a fake `TelegramApi` recording calls, and fake `extract`/`transcribe`/`rate`/`loadMedia`:
  - text post (fake extract returns one expense Food "Lunch" 45000) → 1 saved tx on Cash UZS; one confirmation containing `Expense · Food · Lunch · 45,000 UZS · Cash UZS`; no `parse_mode` in any call.
  - same job processed twice → still 1 tx, 1 confirmation (Review Focus 1).
  - USD expense 20 at rate 12,850 → `amountUzs` 257,000, `rate` 12,850.
  - `choosePhoto([320×240, 1280×960, 2560×1920])` → the 1280 one; voice `duration` 700 → no `transcribe` call, owner gets the "longer than 10 minutes" message (Review Focus 5).
  - extract returns `amount: null` → tx `pending`, a question message sent and its id stored in `questionMessageId`.
  - edited post, old tx untouched → old soft-deleted, new inserted; edited post with a `manuallyEdited` tx → nothing replaced, Replace/Keep message sent, state `edit:<postId>` set.
  - empty extraction → "No transaction found in post #N …".
  - `notify: false` + uncertain → status `review`, no messages.
  - `txLine` keeps a description containing `_*[]` unchanged.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"add post pipeline"`

---

### Task 7: Private chat + buttons

**Files:**
- Create: `src/worker/bot/private.ts`, `src/worker/bot/callbacks.ts`
- Modify: `src/worker/index.ts` (wire `onPrivate` / `onCallback`)
- Test: `test/bot/private.test.ts`, `test/bot/callbacks.test.ts`

**Interfaces:**
- Consumes: `PipelineDeps`, `parseAmount`, `toNewTransactions`, `txLine`, `confirmationText`, `confirmationKeyboard`, `retryPost`, `toPostJob`.
- Produces:
  ```ts
  export interface BotDeps extends PipelineDeps { enqueue: (job: Job) => Promise<void>; applyEdit: (cur: ExtractedTx, instruction: string, ctx: ExtractContext) => Promise<ExtractedTx> }
  export async function handlePrivate(msg: any, deps: BotDeps): Promise<void>;
  export async function handleCallback(cb: any, deps: BotDeps): Promise<void>;
  export function toExtracted(tx: Transaction, accounts: Account[], categories: Category[]): ExtractedTx; // for applyEdit
  ```
- Private text message, first match wins:
  1. `/start` → "This bot saves the money posts from your channel. Open the app with the menu button."
  2. Reply to a message whose id is some pending tx's `questionMessageId`, and `parseAmount` succeeds → set amount/currency, recompute `amountUzs`/`rate`, `status 'saved'`, `manuallyEdited true`; reply `Saved: <txLine>`.
  3. State `awaiting_edit` = `{ txId }` → `applyEdit(toExtracted(tx), text)`, map back (names → ids, recompute UZS), update tx with `manuallyEdited true`, clear state, reply `Updated: <txLine>` with Edit/Delete.
  4. Not a reply, `parseAmount` succeeds, `latestPending()` exists → fill it as in 2.
  5. Otherwise (any text, voice or photo) → `enqueue(toPostJob(msg, 'private', false))`.
- Callbacks (`callback_data`), always `answerCallback`: `dl:<txId>` soft-delete + `manuallyEdited`, reply "Deleted: <txLine>"; `ed:<txId>` set `awaiting_edit`, send "What should change? For example: 50k, category transport."; `rp:<postId>` take the extraction in `edit:<postId>`, soft-delete the post's old txs, insert new via `toNewTransactions`, send confirmation, clear state; `km:<postId>` clear state, reply "Kept your version."; `rt:<postId>` → `retryPost`. Unknown or expired ids → answer "This entry no longer exists."

- [ ] **Step 1: Write failing tests:** reply "45 ming" to a question fills the right pending tx (`saved`, 45000, `manuallyEdited`); awaiting-edit calls the fake `applyEdit` with the text and clears state; bare "50k" fills `latestPending`; "taxi 20k" with no pending → one private post job enqueued; `dl` → tx deleted + `manuallyEdited`; `rp` → replacement applied and state cleared; `km` → state cleared, tx untouched; `dl:unknown` → "This entry no longer exists."
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"add private chat and buttons"`

---

### Task 8: Weekly summary

**Files:**
- Create: `src/worker/summary.ts`
- Modify: `src/worker/index.ts` (`scheduled` handler)
- Test: `test/summary.test.ts`

**Interfaces:**
- Consumes: `Repo`, `accountBalances`, `totals`, `formatMoney`, `TelegramApi`.
- Produces: `function weeklySummaryText(input: { weekStart: string; weekEnd: string; txs: Transaction[]; prevTxs: Transaction[]; categories: Category[]; accounts: Account[]; available: number; netWorth: number }): string`; `async function sendWeeklySummary(deps: { repo: Repo; tg: TelegramApi; ownerId: number; rate: (d: string) => Promise<number>; now: () => Date }): Promise<void>`. Week = Monday–Sunday in Asia/Tashkent (UTC+5) ending on the run day; only `saved`, not deleted.
- Exact text for the fixture (plain, no emojis):
  ```
  Week 15–21 Dec
  In: 8,000,000 UZS (last week 0 UZS)
  Out: 1,240,000 UZS (last week 1,100,000 UZS)
  To savings/investments: 500,000 UZS
  Top: Food 420,000 · Transport 210,000 · Bills 180,000
  Biggest expense: Groceries, Korzinka · 260,000 UZS
  Available: 3,150,000 UZS
  Net worth: 24,900,000 UZS
  ```
  A week with no transactions → `Week 15–21 Dec: no entries.` followed by the Available and Net worth lines.

- [ ] **Step 1: Write failing tests** asserting that exact text for a fixture and the no-entries variant.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"add weekly summary"`

---

### Task 9: Mini App API

**Files:**
- Create: `src/worker/api/routes.ts`
- Modify: `src/worker/index.ts` (route `/api/*`)
- Test: `test/api/routes.test.ts`

**Interfaces:**
- Consumes: `verifyInitData`, `Repo`, `accountBalances`, `totals`, `monthStats`, `usdRate`.
- Produces: `async function handleApi(req: Request, deps: { repo: Repo; botToken: string; ownerId: number; channelId: number; rate: (d: string) => Promise<number>; today: () => string; devFakeUser?: boolean }): Promise<Response>`. Auth header `Authorization: tma <initData>`; missing/invalid → 401, other user → 403 (`devFakeUser` skips the check — only from `DEV_FAKE_USER` in `.dev.vars`). JSON bodies use the shared types.
  - `GET /api/overview?month=YYYY-MM` → `{ month, available, netWorth, income, expense, toSavings, byCategory: { categoryId, name, icon, amountUzs }[], needsAttention: Transaction[] /* pending + review */ }`
  - `GET /api/transactions?month=&search=&type=&categoryId=` → `(Transaction & { postLink: string | null })[]` (saved + pending + review, not deleted; `postLink` = `https://t.me/c/<channelId without -100>/<messageId>` for channel posts)
  - `PATCH /api/transactions/:id` (any of: type, amount, currency, accountId, toAccountId, toAmount, toCurrency, categoryId, description, occurredOn) → recompute `amountUzs`/`rate`; a pending/review tx that now has an amount becomes `saved`; sets `manuallyEdited` → `Transaction`
  - `DELETE /api/transactions/:id` → soft delete + `manuallyEdited` → 204
  - `GET /api/accounts` → `AccountBalance[]`; `POST /api/accounts`, `PATCH /api/accounts/:id` (name, currency, kind, openingBalance, openingDate, isDefault, hidden, currentValue) → `Account`
  - `GET /api/categories`, `POST /api/categories`, `PATCH /api/categories/:id` (name, type, icon, hidden, sort) → `Category`
  - Validation failure → 400 `{ error: string }`; unknown id → 404.

- [ ] **Step 1: Write failing tests:** no header → 401; valid initData of another user → 403; overview totals match a `MemoryRepo` fixture; PATCH of a pending tx with amount 50000 → `saved`, `manuallyEdited`, `amountUzs` 50000; PATCH with `currency: 'EUR'` → 400; DELETE → excluded from a later GET.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"add mini app api"`

---

### Task 10: Mini App UI

**Files:**
- Create: `vite.config.ts` (root `src/app`, outDir `../../dist/app`), `src/app/index.html`, `src/app/main.tsx`, `src/app/api.ts`, `src/app/icons.tsx`, `src/app/charts.tsx`, `src/app/styles.css`, `src/app/screens/Overview.tsx`, `src/app/screens/Entries.tsx`, `src/app/screens/EntryEditor.tsx`, `src/app/screens/Accounts.tsx`, `src/app/screens/Categories.tsx`
- Test: `test/app/charts.test.ts`

**Interfaces:**
- Consumes: the Task 9 endpoints and shared types.
- Produces: `src/app/api.ts` typed wrappers sending `Authorization: tma ${Telegram.WebApp.initData}` (Telegram script `https://telegram.org/js/telegram-web-app.js` in `index.html`). `icons.tsx`: `Icon({ name, size })` with an SVG for every seeded category icon key, each account kind, and UI icons `overview`, `list`, `wallet`, `tag`, `search`, `edit`, `delete`, `chevron-left`, `chevron-right`, `plus`, `alert`, `link`; 24×24 viewBox, 1.75 stroke, `currentColor`, round caps and joins; unknown name → a neutral circle. `charts.tsx`: `donutArcs(values: number[], radius: number, gap: number): { d: string; index: number }[]` (zero values skipped) + `Donut` component in plain SVG (no chart library).
- Layout: bottom tab bar Overview / Entries / Accounts / Categories. Dark theme by default; use `Telegram.WebApp.themeParams` colours when present; call `WebApp.ready()` and `expand()` on load. Overview: month switcher (chevrons), two large numbers Available / Net worth, income vs expense row, money to savings, donut by category with legend, "Needs attention" list opening the editor. Entries: search box, type and category filters, grouped by day, rows icon · description · account · amount (expense shown negative, income positive, transfer neutral), tap → EntryEditor (all PATCH fields, Delete, link to the post). Accounts: balance per account, investment gain/loss, edit opening balance/date, default, current value, hidden, add account. Categories: rename, icon picker from the icon set, hide, add. No emojis in any string.

- [ ] **Step 1: Write failing test** for `donutArcs`: `[1,1]` → two arcs; `[0,5]` → one arc with `index` 1; `[]` → `[]`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** the app. **Step 4: Run** `npm test && npm run typecheck && npm run build:app` → PASS, `dist/app/index.html` exists.
- [ ] **Step 5: Visual check:** `npx wrangler dev` with `DEV_FAKE_USER=1` in `.dev.vars` and a `MemoryRepo` seeded with sample data when `DEV_FAKE_USER` is set; screenshot Overview, Entries and the editor at 390×844; fix anything broken or cramped.
- [ ] **Step 6: Commit** `"add mini app"`

---

### Task 11: History import

**Files:**
- Create: `scripts/import-history.ts`
- Test: `test/import.test.ts`

**Interfaces:**
- Consumes: `processPost` with `notify: false`, `PostJob`, `SupabaseRepo`, real `extractTransactions`/`transcribe`/`usdRate`.
- Produces: `function exportToJobs(exportJson: any, exportDir: string): { job: PostJob; files: Record<string, string> }[]` (pure; `files` maps the job's synthetic file id → absolute local path) and the CLI `npx tsx scripts/import-history.ts <export-folder>` reading secrets from `.dev.vars`, with `loadMedia` reading the local file. Telegram Desktop `result.json`: top-level `id`, `messages[]`; keep `type: 'message'`; `id`, `date_unixtime`, `text` (string or array of strings / `{ text }` parts — join), `photo` (relative path, `width`, `height`), `media_type: 'voice_message'` + `file` + `duration_seconds`. `source: 'import'`, `chatId` = export `id`. Runs sequentially and prints progress, then a report: posts read, transactions saved, needs review, no transaction (message ids), failures (message id + reason). Re-running skips posts already imported (duplicate rule in Task 6).

- [ ] **Step 1: Write failing test** for `exportToJobs` with a small fixture (text as an array of parts, a photo, a voice, a service message that is skipped).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS; running the import loop twice against `MemoryRepo` with fake AI yields no duplicates.
- [ ] **Step 5: Commit** `"add history import"`

---

### Task 12: Setup, deploy, end-to-end check

**Files:**
- Create: `scripts/setup-telegram.ts`, `README.md`

**Interfaces:**
- `npx tsx scripts/setup-telegram.ts <worker-url>` (token and secret from `.dev.vars`): `setWebhook` (`url: <worker-url>/telegram/webhook`, `secret_token`, `allowed_updates: ["channel_post","edited_channel_post","message","callback_query"]`), `setChatMenuButton` (`type: "web_app"`, text `Open`, url `<worker-url>/`), `setMyCommands` (`start`). Prints each result.

- [ ] **Step 1:** README: what it does; owner setup — create the bot in BotFather, add it to the channel as an admin (Telegram only sends channel posts to admin bots), send `/start` to the bot, find `OWNER_ID` and `CHANNEL_ID`, create Anthropic and ElevenLabs keys, Supabase project + run the migration, `npx wrangler secret put` each secret, `npm run deploy`, run the setup script; how to export history (Telegram Desktop → channel → Export chat history → JSON, include photos and voice messages) and run the importer. No emojis.
- [ ] **Step 2:** Create the Supabase project `expenses` (separate from Grit) and apply `0001_init.sql`. Confirm with the owner first (creates a resource on their account).
- [ ] **Step 3:** With the owner: create the bot, put secrets, `npm run deploy`, run the setup script.
- [ ] **Step 4: End-to-end check** (owner posts; watch `npx wrangler tail` and the tables): text "obed 45 ming" → confirmation; Uzbek voice message → English confirmation; receipt photo → confirmation; photo with no price → "How much was it?", reply "30k" → saved; edit a post → replaced; Mini App opens from the menu button and shows the entries; the Worker URL opened in a normal browser → app shows an error state and API calls return 401.
- [ ] **Step 5: Commit** `"add setup script and readme"`
