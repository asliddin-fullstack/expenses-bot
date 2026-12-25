# Public Mini App Implementation Plan

> For agentic workers: executed inline with superpowers:executing-plans.

**Goal:** turn the single-owner bot into a public, multi-user Telegram Mini App with a better UI, and remove the channel and AI parts.
**Spec:** docs/superpowers/specs/2026-12-25-public-mini-app-design.md

## Global constraints
- UZS and USD only. English UI. No emojis; SVG icons only.
- Every ledger query is scoped by user id. Caps: 20 accounts, 60 categories, 500 new entries per user per day, 50,000 entries per user.
- Tests never touch the network.

## Review focus
1. User A reading, editing, deleting or restoring user B's entry, account or category by id: must 404.
2. A brand-new user's first API call: must create the user with seed accounts and categories exactly once, even with parallel requests.
3. Erase my data: removes every row of that user and nothing of anyone else's.
4. Cross-currency transfer with no received amount: filled from the rate, never left empty.
5. Undo after delete restores the entry and the totals.

### Task 1: remove the channel and AI
Delete pipeline/, ai/, queue.ts, ai-off.ts, summary.ts, bot callbacks, scripts/import-history.ts, scripts/find-ids.ts and their tests; drop @anthropic-ai/sdk, the queue and cron from wrangler.jsonc, and OWNER_ID/CHANNEL_ID/AI keys from Env. The webhook answers any private message with a short welcome and an "Open app" web_app button. Test: test/telegram/webhook.test.ts, a private message produces one sendMessage with a web_app button.

### Task 2: per-user storage
migrations/0002_users.sql rebuilds accounts, categories, transactions with `user_id`, adds `users`, drops posts and bot_state, and copies old rows with user_id 0. Types lose postId/status/imported/questionMessageId/manuallyEdited. `Store` (users, rates, `ledger(userId)`) and `Ledger` (accounts, categories, transactions, restore, counts, erase) in src/worker/db/repo.ts, with MemoryStore and D1Store. Tests in test/db/repo.test.ts run on both, including isolation between two users and erase.

### Task 3: API
Any verified Telegram user. `GET /api/me` creates the user with seeds on first call (insert-or-ignore, so parallel calls are safe). `POST /api/me/onboard` sets opening balances and marks onboarded. `DELETE /api/me` erases everything. `POST /api/transactions/:id/restore`. Caps return 429 with a plain message. Overview adds `lastMonthExpense` and `recent`. Tests in test/api/routes.test.ts.

### Task 4: UI
Telegram theme variables with indigo/saffron fallbacks, light and dark. Shell with four tabs and Telegram BackButton for sheets. Onboarding, new Add sheet with MainButton, redesigned Overview, Entries with day totals and swipe delete with Undo, Accounts, More (categories, privacy, erase). Checked in a browser at 390px in both themes.

### Task 5: ship
Full suite, typecheck, build. README and screenshots. Apply migration 0002 remotely, move the owner's rows from user 0 to the owner's id, deploy, delete the unused secrets, fast-forward main, push.
