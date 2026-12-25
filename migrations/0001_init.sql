-- Expenses & Income: Cloudflare D1 (SQLite) schema. Only the Worker can reach it,
-- through its DB binding; there is no public API or key.
-- Ids are text (UUIDs from the Worker). Dates are ISO strings. Booleans are 0/1.

create table accounts (
  id text primary key,
  name text not null unique,
  currency text not null check (currency in ('UZS', 'USD')),
  kind text not null check (kind in ('spending', 'savings', 'investment')),
  opening_balance real not null default 0,
  opening_date text not null default '2026-01-01',
  is_default integer not null default 0,
  hidden integer not null default 0,
  current_value real
);

create table categories (
  id text primary key,
  name text not null,
  type text not null check (type in ('expense', 'income')),
  icon text not null,
  hidden integer not null default 0,
  sort integer not null default 0,
  unique (name, type)
);

create table posts (
  id text primary key,
  source text not null check (source in ('channel', 'private', 'import')),
  chat_id integer not null,
  message_id integer not null,
  kind text not null check (kind in ('text', 'voice', 'photo')),
  text text,
  file_id text,
  posted_at text not null,
  unique (source, chat_id, message_id)
);

create table transactions (
  id text primary key,
  post_id text references posts (id) on delete set null,
  type text not null check (type in ('expense', 'income', 'transfer')),
  amount real,
  currency text not null check (currency in ('UZS', 'USD')),
  amount_uzs real,
  rate real,
  account_id text not null references accounts (id),
  to_account_id text references accounts (id),
  to_amount real,
  to_currency text check (to_currency in ('UZS', 'USD')),
  category_id text references categories (id),
  description text not null default '',
  occurred_on text not null,
  status text not null check (status in ('saved', 'pending', 'review')),
  manually_edited integer not null default 0,
  deleted_at text,
  imported integer not null default 0,
  question_message_id integer,
  created_at text not null
);
create index transactions_occurred_on on transactions (occurred_on);
create index transactions_post_id on transactions (post_id);
create index transactions_question on transactions (question_message_id);

create table rates (
  date text primary key,
  usd_uzs real not null
);

create table bot_state (
  key text primary key,
  value text not null
);

insert into accounts (id, name, currency, kind, is_default) values
  ('acc-cash-uzs', 'Cash UZS', 'UZS', 'spending', 1),
  ('acc-card-uzs', 'Card UZS', 'UZS', 'spending', 0),
  ('acc-cash-usd', 'Cash USD', 'USD', 'spending', 0),
  ('acc-savings', 'Savings', 'UZS', 'savings', 0),
  ('acc-investments', 'Investments', 'USD', 'investment', 0);

insert into categories (id, name, type, icon, sort) values
  ('cat-food', 'Food', 'expense', 'food', 0),
  ('cat-groceries', 'Groceries', 'expense', 'groceries', 1),
  ('cat-transport', 'Transport', 'expense', 'transport', 2),
  ('cat-home', 'Home', 'expense', 'home', 3),
  ('cat-bills', 'Bills', 'expense', 'bills', 4),
  ('cat-health', 'Health', 'expense', 'health', 5),
  ('cat-shopping', 'Shopping', 'expense', 'shopping', 6),
  ('cat-education', 'Education', 'expense', 'education', 7),
  ('cat-fun', 'Fun', 'expense', 'fun', 8),
  ('cat-gifts', 'Gifts', 'expense', 'gifts', 9),
  ('cat-other', 'Other', 'expense', 'other', 10),
  ('cat-salary', 'Salary', 'income', 'salary', 100),
  ('cat-freelance', 'Freelance', 'income', 'freelance', 101),
  ('cat-gift', 'Gift', 'income', 'gift', 102),
  ('cat-other-income', 'Other income', 'income', 'other-income', 103);
