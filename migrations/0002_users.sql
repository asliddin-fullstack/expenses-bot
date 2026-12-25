-- One set of books per Telegram user. Every account, category and entry now belongs to a user.
-- Rows from the single-owner version are kept under the placeholder user 0, to be handed to the
-- owner's Telegram id once (see README, "Upgrading from the single-owner version").
-- Posts and bot state belonged to the channel reader, which is gone.
PRAGMA defer_foreign_keys = true;

create table users (
  id integer primary key,
  first_name text not null default '',
  onboarded integer not null default 0,
  created_at text not null
);
insert into users (id, first_name, onboarded, created_at)
  select 0, '', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where exists (select 1 from transactions);

create table accounts_v2 (
  id text primary key,
  user_id integer not null references users (id),
  name text not null,
  currency text not null check (currency in ('UZS', 'USD')),
  kind text not null check (kind in ('spending', 'savings', 'investment')),
  opening_balance real not null default 0,
  opening_date text not null,
  is_default integer not null default 0,
  hidden integer not null default 0,
  current_value real,
  unique (user_id, name)
);
create table categories_v2 (
  id text primary key,
  user_id integer not null references users (id),
  name text not null,
  type text not null check (type in ('expense', 'income')),
  icon text not null,
  hidden integer not null default 0,
  sort integer not null default 0,
  unique (user_id, name, type)
);
create table transactions_v2 (
  id text primary key,
  user_id integer not null references users (id),
  type text not null check (type in ('expense', 'income', 'transfer')),
  amount real not null,
  currency text not null check (currency in ('UZS', 'USD')),
  amount_uzs real not null,
  rate real,
  account_id text not null references accounts_v2 (id),
  to_account_id text references accounts_v2 (id),
  to_amount real,
  to_currency text check (to_currency in ('UZS', 'USD')),
  category_id text references categories_v2 (id),
  description text not null default '',
  occurred_on text not null,
  deleted_at text,
  created_at text not null
);

insert into accounts_v2 select id, 0, name, currency, kind, opening_balance, opening_date, is_default, hidden, current_value
  from accounts where exists (select 1 from users where id = 0);
insert into categories_v2 select id, 0, name, type, icon, hidden, sort
  from categories where exists (select 1 from users where id = 0);
insert into transactions_v2
  select id, 0, type, amount, currency, amount_uzs, rate, account_id, to_account_id, to_amount, to_currency, category_id,
         description, occurred_on, deleted_at, created_at
  from transactions where amount is not null and amount_uzs is not null and status = 'saved';

drop table transactions;
drop table posts;
drop table bot_state;
drop table accounts;
drop table categories;
alter table accounts_v2 rename to accounts;
alter table categories_v2 rename to categories;
alter table transactions_v2 rename to transactions;

create index accounts_user on accounts (user_id);
create index categories_user on categories (user_id);
create index transactions_user_date on transactions (user_id, occurred_on);
create index transactions_user_created on transactions (user_id, created_at);
