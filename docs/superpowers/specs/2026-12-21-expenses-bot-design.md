# Expenses & Income: Telegram bot + Mini App — design

Date: 2026-12-21

## Intent

The owner keeps a private Telegram channel, "Expenses & Income", where they log money
going in and out. Entries arrive in three forms: typed text (Uzbek, Russian, English,
often mixed), voice messages, and photos of what they bought (receipts, price tags, or
just the item). The posts are a habit that works; what's missing is turning them into
numbers: balances, totals by category, trends.

The app keeps the habit unchanged (keep posting to the channel) and adds:
1. a bot that reads every post and saves it as structured transactions, in English;
2. a Telegram Mini App that shows the numbers.

Single user: the owner. No one else ever reads or writes data.

## Goals

- Any post (text in any language, voice, photo) becomes one or more saved transactions
  without the owner changing how they post.
- Stored results are always in English (category, description), whatever the input language.
- The owner sees what was saved for each post and can fix or delete it in one or two taps.
- A Mini App shows: this month's balance, income vs. expenses, spending by category
  (chart), a searchable, editable list of entries, and switching between months.
- A weekly summary arrives every Sunday.
- Old channel history can be imported once.

## Non-goals

- Multiple users, sharing, families.
- Bank or card integrations, automatic SMS parsing.
- Budgets, goals, forecasts (possible later; not now).
- A native mobile app or a separate website outside Telegram.
- Currencies other than UZS and USD.
- Live market prices for investments (values are updated by hand).

## Anti-goals (failure even if it "works")

- A wrong amount saved silently. When the bot is unsure (no price visible, ambiguous
  number), it must ask, not guess.
- Emojis anywhere: in bot messages or in the Mini App. The Mini App uses custom SVG icons;
  bot messages are plain, tidy text (Telegram can't render SVG in messages).
- Financial data reachable by anyone except the owner.
- Cluttering the channel itself with bot messages.

## Approaches considered

1. **Separate phone app or website.** Rejected: the owner's entries already live in
   Telegram; a new app means a new habit.
2. **Bot only (summaries as chat messages).** Rejected: charts, search and editing a list
   are poor in chat.
3. **Bot that reads the channel + Telegram Mini App for the numbers.** Chosen by the owner.
   Posting stays the same; the Mini App opens inside Telegram with nothing to install.

## Decided

### Bot behaviour

- The bot is an **admin of the channel** and receives every new post (`channel_post`)
  and every edited post (`edited_channel_post`) via a webhook.
- It ignores updates from any chat except the configured channel, and private messages
  from anyone except the owner's Telegram user id.
- **Confirmations go to the owner's private chat with the bot**, not into the channel
  (keeps the channel clean; works whether or not the channel has a comments group).
  Each confirmation links the source post and lists what was saved, e.g.:

  ```
  Saved from post #412
  Expense · Food · Lunch · 45,000 UZS
  ```
  with inline buttons **Edit** and **Delete**.
- **One post can hold several items** ("taxi 20k, coffee 15k") → several transactions,
  all listed in one confirmation.
- **Edited post** → the bot re-reads it. If none of that post's entries were changed or
  deleted by hand, it replaces them and sends a new confirmation. If any were (entries
  carry a "manually edited" flag; deletions are soft), it shows old vs. new and asks
  **Replace** / **Keep mine** — it never overwrites a manual correction silently.
  *(builder-check call)*
- **Private messages to the bot** (not replies) are a second input path: text, voice or
  photo sent directly to the bot is handled exactly like a channel post. *(builder-check call)*
- **Answering "How much was it?"**: a Telegram reply to that question fills that entry;
  a plain number message fills the most recent open pending entry. *(builder-check call)*
- Deleted posts: Telegram does not tell bots about deletions; the owner deletes the entry
  with the Delete button or in the Mini App. (Known limit.)
- **Missing or unclear amount** (e.g. a photo of groceries with no price) → the bot asks
  in the private chat: "How much was it?" and saves a *pending* entry. The owner's next
  reply that is a number (any language, e.g. "45 ming") completes it. Pending entries
  are visible in the Mini App and don't count in totals until completed.
- **Edit** button: the bot asks what to change; the owner replies in free text
  ("it was 50k, category transport") and Claude applies the change to that entry.
- Posts that aren't money-related (no transaction found) → no entry; a short note in
  the private chat ("No transaction found in post #415") so nothing disappears silently.

### Understanding posts

- **Model:** Claude Opus 5.5 (`claude-opus-5-5`), `output_config.effort: "low"`,
  structured outputs (`output_config.format` with a JSON schema) so the result is always
  valid JSON. Enable server-side refusal fallbacks (`fallbacks: "default"`).
  Reason: most reliable on mixed Uzbek/Russian/English and messy photos; at a few posts a
  day the cost is cents per month.
- **Text** → sent to Claude as is.
- **Photo** → largest size downloaded from Telegram, sent to Claude as an image, together
  with any caption.
- **Voice** → downloaded from Telegram (OGG/Opus), transcribed by **ElevenLabs Scribe**
  (speech-to-text; good Uzbek and Russian support; the Claude API doesn't take audio),
  then the transcript goes to Claude like text. The transcript is stored.
- **Extraction output per transaction:** type (income/expense/transfer), amount, currency
  (UZS/USD), account(s) (see Accounts; from-account and to-account for transfers),
  category (from the owner's category list; none for transfers), short English description,
  date (post date unless the post says otherwise, e.g. "yesterday"), and a flag when
  the amount is missing or uncertain.
- Uzbek/Russian number words must be handled: "ming" / "тысяч" / "k" = thousand,
  "mln" / "миллион" = million, "dollar" / "$" / "доллар" = USD; default currency UZS.

### Accounts, balance and transfers (owner's answers: balance = money actually held;
### yes to transfers; owner has savings and investments)

- **Balance means the money the owner actually has**, tracked per account and carried
  over month to month — not just "income minus expenses this month".
- **Accounts**, each with a currency and a kind. Starter set (owner edits it in the Mini
  App, entering each account's opening balance once): Cash UZS, Card UZS, Cash USD,
  Savings, Investments. Kinds: *spending* (cash, cards), *savings*, *investment*.
- **Three transaction types:**
  - *Expense* — money leaves an account.
  - *Income* — money enters an account.
  - *Transfer* — money moves between two of the owner's accounts (cash → card, UZS → USD
    exchange, putting money into savings or an investment, withdrawing it). Transfers
    never count as income or expense. An exchange stores both sides (e.g. 1,270,000 UZS
    out, 100 USD in), so the actual rate the owner got is kept.
- **Which account:** Claude infers it from the post ("karta", "card", "naqd", "cash",
  "jamg'arma", "savings", "dollar"…). If the post doesn't say, the owner's default
  account is used (set in the Mini App; starts as Cash UZS). The confirmation always
  names the account, so a wrong guess is visible and fixable. *(my call)*
- **Investments:** tracked by money put in and taken out (transfers). The owner can
  update an investment account's current value by hand; the difference shows as
  gain/loss, not as income or expense. *(my call)*
- **Lending/borrowing:** treated as transfers to/from a "Lent / Borrowed" account so it
  stays out of spending; created on first use. *(my call)*
- Balance views: **Available** (spending accounts) and **Net worth** (all accounts,
  USD converted to UZS at today's CBU rate).

### Money

- Currencies: UZS and USD. Every transaction stores its original amount and currency,
  plus a UZS equivalent. USD is converted at that day's official Central Bank of
  Uzbekistan rate (free public JSON at cbu.uz), and the rate used is stored on the
  transaction so totals never change retroactively.
- Totals in the bot and Mini App are shown in UZS, with the USD original visible on the entry.

### Categories

- Starter list (editable in the Mini App: rename, add, hide):
  Expenses: Food, Groceries, Transport, Home, Bills, Health, Shopping, Education,
  Fun, Gifts, Other.
  Income: Salary, Freelance, Gift, Other income.
- Claude must choose from the current list; if nothing fits, "Other" / "Other income".

### Mini App

- Opens from a menu button in the bot's private chat.
- **Access:** the Mini App sends Telegram `initData` with every API call; the Worker
  verifies its signature (HMAC with the bot token) and that the user id is the owner's.
  Anything else → 403.
- Screens:
  - **Overview** (default): Available and Net worth; month switcher; income vs.
    expenses for the month; spending by category chart; money moved into savings and
    investments this month; pending entries needing an amount and the "Needs review"
    list (if any).
  - **Accounts:** each account's balance; set opening balances, default account,
    update an investment's current value; add, rename, hide accounts.
  - **Entries:** list for the month, search by text, filter by category/type; tap an
    entry to edit amount, currency, category, description, date, or delete it. Each
    entry links back to its channel post.
  - **Categories:** rename, add, hide.
- Look: clean dark design (follow Telegram theme colours where sensible), custom SVG
  icons per category and in the UI. English only. No emojis.

### Weekly summary

- Every Sunday 20:00 Tashkent time (15:00 UTC), the bot sends the owner a plain-text
  summary of the week: total in, total out, top categories, biggest expense, amount
  moved to savings/investments, Available and Net worth, comparison with the previous week.

### History import

- One-time: the owner exports the channel from Telegram Desktop (JSON, with photos and
  voice messages included). A local script reads the export and runs every post through
  the same pipeline, marking entries as imported and sending no per-post confirmations;
  it prints a report of posts with no transaction or a missing amount.
- Size: hundreds of posts (owner's estimate) — run through the queue, a few dollars at
  most. USD entries use the CBU rate for each post's own date.
- Imported posts with a missing or unclear amount go to a **Needs review** list in the
  Mini App, not to "How much was it?" messages.
- Opening balances: the owner sets them as of the date of the oldest imported post, so
  imported history and current balances agree.
- Must be safe to re-run (no duplicates: transactions are keyed by channel post id).

### Stack and hosting

- TypeScript throughout (same tools as the owner's Grit project).
- **Cloudflare Worker** hosts the bot webhook, the Mini App's API, the weekly cron
  trigger, and serves the Mini App's static files. Telegram must get a fast 200: the
  Worker acknowledges the webhook immediately and puts the post on a **Cloudflare Queue**;
  a queue consumer does the slow work (download, transcription, Claude) with retries.
  Queues avoid the `waitUntil` time limit and make the retry button and the history
  import reliable. Media go to Claude as base64 (never Telegram file URLs, which contain
  the bot token). *(builder-check call)*
- Webhook protected with Telegram's `secret_token` header.
- **Mini App:** React + Vite, built to static assets served by the same Worker.
- **Database:** a new, separate Supabase project (not Grit's). Accessed only from the
  Worker with the service key; RLS enabled with no public policies.
- **Secrets** (Worker secrets, never in the repo): Telegram bot token, webhook secret,
  owner Telegram user id, channel id, Anthropic API key, ElevenLabs API key, Supabase
  URL and service key.
- Store for each source post: post id, kind (text/voice/photo), original text or
  transcript, Telegram file id of photo/voice (no copies of the media are stored).

## Left to the builder

- Exact database schema, table names, indexes.
- Exact prompt wording and JSON schema for extraction (within the rules above).
- Chart library and component structure of the Mini App; exact SVG icon set
  (drawn or adapted from an openly licensed set, consistent style).
- Retry and error handling details (e.g. transcription or Claude failure → tell the owner
  in the private chat and allow a retry button; never drop a post silently).
- Worker URL: start on the `workers.dev` subdomain; a custom domain is optional later.
- Repo layout, tests, and how the owner sets up the bot (BotFather steps, adding the bot
  as channel admin) — write those setup steps as a short README.
