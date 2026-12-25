# Public Mini App: design

Approved in conversation on 2026-12-25 ("skip channel link and ai, instead make the UI/UX a lot better and make it so other people also could use this telegram mini app"; users are "from Uzbekistan only ... uzbek so'm and dollars ... not just for my friends and family but anyone").

## Intent
A free, standalone expense tracker inside Telegram that anyone in Uzbekistan can open and use with their own private books. Entries are added by hand. It should feel fast and native to Telegram.

## Goals
- Any Telegram user who opens the bot gets their own accounts, categories and entries. Nobody can see anyone else's data.
- First open: short welcome, then enter today's cash and card balances. Under a minute to the overview.
- Adding an entry is the fastest path in the app: big amount field focused at once, category grid with icons (most used first), Today / Yesterday / pick a date, account chips, Telegram's main button to save.
- Follows the user's Telegram light or dark theme. Uses Telegram's back button and haptics.
- Overview leads with "spent this month" and a comparison with last month, then available now, net worth, income, saved, and the category chart. Tapping a category opens its entries.
- Entries: search, filters, day totals, swipe to delete with Undo.
- More tab: categories, privacy note, erase all my data.

## Non-goals
- Channel posts, AI reading, voice, photos, history import, weekly summary. All removed.
- Currencies other than UZS and USD. Languages other than English (Uzbek and Russian may come later).
- Sharing books between users, budgets, recurring entries.

## Anti-goals
- One user's data visible to another, through any endpoint or id guess.
- An entry silently saved with a guessed amount.
- A single user able to exhaust the free D1 plan.

## Constraints
- Cloudflare Worker + D1, free plans. UZS and USD only, CBU rate.
- Telegram initData is the only sign-in. Its user id is the account key.
- Caps per user: 20 accounts, 60 categories, 500 new entries per day, 50,000 entries in total.
- The owner's one existing entry and accounts move to the owner's user id.

## Approaches
1. **User id on every row, one database (chosen).** Every table gets `user_id`; every query filters on it through a per-user repository. Simple, fits D1's free plan, easy to test for isolation.
2. One D1 database per user. Strong isolation, but D1 caps databases per account and the Worker would need dynamic bindings. Rejected.
3. Durable Object per user with its own SQLite. Good isolation, but more moving parts and a bigger rewrite of the storage layer. Rejected for now.

## Decisions taken by the builder
- Entries no longer have pending/review states or post links: every entry has an amount.
- A transfer between accounts in the same currency arrives with the same amount; across currencies the app pre-fills the received amount from the day's rate and lets the user change it.
- Delete is a soft delete, and Undo restores it.
- Four tabs: Home, Entries, Accounts, More.
