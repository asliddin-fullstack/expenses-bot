-- Expenses & Income: schema. Accessed only by the Worker with the service key;
-- RLS is on with no policies, so the public API keys can read nothing.
-- Lives in its own schema so it can share a Supabase project with other apps.
-- The schema must also be added under Data API settings > Exposed schemas.

create schema expenses;
set search_path to expenses, public;

create table accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  currency text not null check (currency in ('UZS', 'USD')),
  kind text not null check (kind in ('spending', 'savings', 'investment')),
  opening_balance numeric not null default 0,
  opening_date date not null default '2026-01-01',
  is_default boolean not null default false,
  hidden boolean not null default false,
  current_value numeric
);

create table categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null check (type in ('expense', 'income')),
  icon text not null,
  hidden boolean not null default false,
  sort integer not null default 0,
  unique (name, type)
);

create table posts (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('channel', 'private', 'import')),
  chat_id bigint not null,
  message_id bigint not null,
  kind text not null check (kind in ('text', 'voice', 'photo')),
  text text,
  file_id text,
  posted_at timestamptz not null,
  unique (source, chat_id, message_id)
);

create table transactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references posts (id) on delete set null,
  type text not null check (type in ('expense', 'income', 'transfer')),
  amount numeric,
  currency text not null check (currency in ('UZS', 'USD')),
  amount_uzs numeric,
  rate numeric,
  account_id uuid not null references accounts (id),
  to_account_id uuid references accounts (id),
  to_amount numeric,
  to_currency text check (to_currency in ('UZS', 'USD')),
  category_id uuid references categories (id),
  description text not null default '',
  occurred_on date not null,
  status text not null check (status in ('saved', 'pending', 'review')),
  manually_edited boolean not null default false,
  deleted_at timestamptz,
  imported boolean not null default false,
  question_message_id bigint,
  created_at timestamptz not null default now()
);
create index transactions_occurred_on on transactions (occurred_on);
create index transactions_post_id on transactions (post_id);

create table rates (
  date date primary key,
  usd_uzs numeric not null
);

create table bot_state (
  key text primary key,
  value jsonb not null
);

alter table accounts enable row level security;
alter table categories enable row level security;
alter table posts enable row level security;
alter table transactions enable row level security;
alter table rates enable row level security;
alter table bot_state enable row level security;

insert into accounts (name, currency, kind, is_default) values
  ('Cash UZS', 'UZS', 'spending', true),
  ('Card UZS', 'UZS', 'spending', false),
  ('Cash USD', 'USD', 'spending', false),
  ('Savings', 'UZS', 'savings', false),
  ('Investments', 'USD', 'investment', false);

insert into categories (name, type, icon, sort) values
  ('Food', 'expense', 'food', 0),
  ('Groceries', 'expense', 'groceries', 1),
  ('Transport', 'expense', 'transport', 2),
  ('Home', 'expense', 'home', 3),
  ('Bills', 'expense', 'bills', 4),
  ('Health', 'expense', 'health', 5),
  ('Shopping', 'expense', 'shopping', 6),
  ('Education', 'expense', 'education', 7),
  ('Fun', 'expense', 'fun', 8),
  ('Gifts', 'expense', 'gifts', 9),
  ('Other', 'expense', 'other', 10),
  ('Salary', 'income', 'salary', 100),
  ('Freelance', 'income', 'freelance', 101),
  ('Gift', 'income', 'gift', 102),
  ('Other income', 'income', 'other-income', 103);

grant usage on schema expenses to service_role;
grant all on all tables in schema expenses to service_role;
alter default privileges in schema expenses grant all on tables to service_role;

reset search_path;
