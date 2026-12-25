import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const sql = (f: string) => readFileSync(`migrations/${f}`, 'utf8');

describe('migration 0002', () => {
  it('keeps the single-owner rows under user 0 and drops entries without an amount', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    db.exec(sql('0001_init.sql'));
    db.exec(`update accounts set opening_balance = 500000 where id = 'acc-cash-uzs'`);
    db.exec(`insert into posts (id, source, chat_id, message_id, kind, text, posted_at) values ('p1', 'channel', -100, 1, 'text', 'x', '2026-12-20T00:00:00Z')`);
    db.exec(`insert into transactions (id, post_id, type, amount, currency, amount_uzs, account_id, category_id, description, occurred_on, status, created_at)
             values ('t1', 'p1', 'expense', 30000, 'UZS', 30000, 'acc-cash-uzs', 'cat-food', 'Lunch', '2026-12-25', 'saved', '2026-12-25T10:00:00Z'),
                    ('t2', null, 'expense', null, 'UZS', null, 'acc-cash-uzs', null, 'Unknown', '2026-12-25', 'pending', '2026-12-25T11:00:00Z')`);
    db.exec(sql('0002_users.sql'));
    expect(db.prepare('select id from users').all()).toEqual([{ id: 0 }]);
    expect(db.prepare('select id, user_id, description from transactions').all()).toEqual([{ id: 't1', user_id: 0, description: 'Lunch' }]);
    expect(db.prepare(`select user_id, opening_balance from accounts where id = 'acc-cash-uzs'`).get()).toEqual({ user_id: 0, opening_balance: 500000 });
    expect(db.prepare('select count(*) n from categories where user_id = 0').get()).toEqual({ n: 15 });
    expect(db.prepare(`select name from sqlite_master where type = 'table' and name in ('posts', 'bot_state')`).all()).toEqual([]);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });
});
