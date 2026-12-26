-- Repeating entries (subscriptions, rent, salary). Each due date becomes an ordinary entry.
create table recurring (
  id text primary key,
  user_id integer not null references users (id),
  type text not null check (type in ('expense', 'income')),
  amount real not null,
  account_id text not null references accounts (id),
  category_id text references categories (id),
  description text not null default '',
  every text not null check (every in ('week', 'month', 'year')),
  start_on text not null,
  next_on text not null
);
create index recurring_user on recurring (user_id);
