import type { Account, Category, Recurring, Transaction, User } from '../../shared/types';
import type { Ledger, NewTransaction, Store, TxQuery } from './repo';

type Row = Record<string, unknown>;
const BOOLEAN = new Set(['isDefault', 'hidden', 'onboarded']);
const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

function toRow(obj: object): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[snake(k)] = typeof v === 'boolean' ? (v ? 1 : 0) : v;
  return out;
}
function fromRow<T>(row: Row): T {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === 'user_id') continue;
    const key = camel(k);
    out[key] = BOOLEAN.has(key) ? v === 1 : v;
  }
  return out as T;
}

/** Strictly increasing timestamps, so entries created in the same millisecond still sort by creation. */
let last = 0;
const stamp = () => new Date((last = Math.max(Date.now(), last + 1))).toISOString();
const ORDER = 'order by occurred_on desc, created_at desc, id';
const OWNED_TABLES = ['transactions', 'recurring', 'accounts', 'categories'];

/** Production Store on Cloudflare D1. Every ledger statement filters on user_id. */
export class D1Store implements Store {
  constructor(private db: D1Database) {}

  private insertStmt(table: string, row: Row) {
    const keys = Object.keys(row);
    return this.db.prepare(`insert into ${table} (${keys.join(', ')}) values (${keys.map(() => '?').join(', ')})`).bind(...keys.map((k) => row[k]));
  }

  async getUser(id: number) {
    const row = await this.db.prepare('select * from users where id = ?').bind(id).first<Row>();
    return row ? fromRow<User>(row) : null;
  }

  async createUser(u: { id: number; firstName: string }, accounts: Omit<Account, 'id'>[], categories: Omit<Category, 'id'>[]) {
    // Insert-or-ignore on the user decides who seeds: a parallel first call does nothing.
    const res = await this.db
      .prepare('insert into users (id, first_name, onboarded, created_at) values (?, ?, 0, ?) on conflict (id) do nothing')
      .bind(u.id, u.firstName, stamp())
      .run();
    if (!res.meta.changes) return;
    await this.db.batch([
      ...accounts.map((a) => this.insertStmt('accounts', toRow({ ...a, id: crypto.randomUUID(), userId: u.id }))),
      ...categories.map((c) => this.insertStmt('categories', toRow({ ...c, id: crypto.randomUUID(), userId: u.id }))),
    ]);
  }

  async updateUser(id: number, patch: Partial<Pick<User, 'firstName' | 'onboarded' | 'language'>>) {
    const row = toRow(patch);
    const keys = Object.keys(row);
    if (keys.length) await this.db.prepare(`update users set ${keys.map((k) => `${k} = ?`).join(', ')} where id = ?`).bind(...keys.map((k) => row[k]), id).run();
    const user = await this.getUser(id);
    if (!user) throw new Error('user not found');
    return user;
  }

  async eraseUser(id: number) {
    const owned = OWNED_TABLES.map((t) => this.db.prepare(`delete from ${t} where user_id = ?`).bind(id));
    await this.db.batch([...owned, this.db.prepare('delete from users where id = ?').bind(id)]);
  }

  ledger(userId: number): Ledger {
    const db = this.db;
    const insert = (table: string, row: Row) => this.insertStmt(table, row);
    const getTx = async (id: string) => {
      const row = await db.prepare('select * from transactions where id = ? and user_id = ?').bind(id, userId).first<Row>();
      return row ? fromRow<Transaction>(row) : null;
    };
    /** Updates one of this user's rows by id; throws when there is no such row. */
    const update = async (table: string, id: string, patch: object) => {
      const row = toRow(patch);
      delete row.id;
      delete row.user_id;
      const keys = Object.keys(row);
      const set = keys.length ? keys.map((k) => `${k} = ?`).join(', ') : 'id = id';
      const res = await db.prepare(`update ${table} set ${set} where id = ? and user_id = ?`).bind(...keys.map((k) => row[k]), id, userId).run();
      if (!res.meta.changes) throw new Error(`${table} row not found`);
    };
    const one = async <T>(table: string, id: string) => fromRow<T>((await db.prepare(`select * from ${table} where id = ? and user_id = ?`).bind(id, userId).first<Row>())!);
    const count = async (sql: string, ...params: unknown[]) => Number((await db.prepare(sql).bind(...params).first<{ n: number }>())?.n ?? 0);

    return {
      async listAccounts() {
        const { results } = await db.prepare('select * from accounts where user_id = ? order by rowid').bind(userId).all<Row>();
        return results.map((r) => fromRow<Account>(r));
      },
      async saveAccount(a) {
        if (a.id && !(await db.prepare('select 1 from accounts where id = ? and user_id = ?').bind(a.id, userId).first())) throw new Error('account not found');
        const clear = a.isDefault ? [db.prepare('update accounts set is_default = 0 where user_id = ?').bind(userId)] : [];
        const id = a.id ?? crypto.randomUUID();
        if (a.id) {
          if (clear.length) await db.batch(clear);
          await update('accounts', id, a);
        } else await db.batch([...clear, insert('accounts', toRow({ ...a, id, userId }))]);
        return one<Account>('accounts', id);
      },
      async deleteAccount(id) {
        if (!(await db.prepare('select 1 from accounts where id = ? and user_id = ?').bind(id, userId).first())) throw new Error('account not found');
        await db.batch([
          db.prepare('delete from transactions where user_id = ? and (account_id = ? or to_account_id = ?)').bind(userId, id, id),
          db.prepare('delete from recurring where user_id = ? and account_id = ?').bind(userId, id),
          db.prepare('delete from accounts where id = ? and user_id = ?').bind(id, userId),
        ]);
      },
      async listRecurring() {
        const { results } = await db.prepare('select * from recurring where user_id = ? order by next_on, rowid').bind(userId).all<Row>();
        return results.map((r) => fromRow<Recurring>(r));
      },
      async saveRecurring(r) {
        const id = r.id ?? crypto.randomUUID();
        if (r.id) await update('recurring', id, r).catch(() => { throw new Error('recurring not found'); });
        else await insert('recurring', toRow({ ...r, id, userId })).run();
        return one<Recurring>('recurring', id);
      },
      async deleteRecurring(id) {
        const res = await db.prepare('delete from recurring where id = ? and user_id = ?').bind(id, userId).run();
        if (!res.meta.changes) throw new Error('recurring not found');
      },
      async listCategories() {
        const { results } = await db.prepare('select * from categories where user_id = ? order by sort, rowid').bind(userId).all<Row>();
        return results.map((r) => fromRow<Category>(r));
      },
      async saveCategory(c) {
        const id = c.id ?? crypto.randomUUID();
        if (c.id) await update('categories', id, c);
        else await insert('categories', toRow({ ...c, id, userId })).run();
        return one<Category>('categories', id);
      },
      getTransaction: getTx,
      async listTransactions(q: TxQuery) {
        const where = ['user_id = ?', 'deleted_at is null'];
        const params: unknown[] = [userId];
        const add = (sql: string, v: unknown) => (where.push(sql), params.push(v));
        if (q.from) add('occurred_on >= ?', q.from);
        if (q.to) add('occurred_on <= ?', q.to);
        if (q.type) add('type = ?', q.type);
        if (q.categoryId) add('category_id = ?', q.categoryId);
        if (q.search) add("lower(description) like ? escape '\\'", `%${q.search.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
        const limit = q.limit ? ` limit ${Math.max(1, Math.floor(q.limit))}` : '';
        const { results } = await db.prepare(`select * from transactions where ${where.join(' and ')} ${ORDER}${limit}`).bind(...params).all<Row>();
        return results.map((r) => fromRow<Transaction>(r));
      },
      async insertTransaction(t: NewTransaction) {
        const id = crypto.randomUUID();
        await insert('transactions', toRow({ ...t, id, userId, deletedAt: null, createdAt: stamp() })).run();
        return (await getTx(id))!;
      },
      async updateTransaction(id, patch) {
        await update('transactions', id, patch);
        return (await getTx(id))!;
      },
      async setDeleted(id, deleted) {
        await db.prepare('update transactions set deleted_at = ? where id = ? and user_id = ?').bind(deleted ? stamp() : null, id, userId).run();
      },
      countCreatedSince: (iso) => count('select count(*) n from transactions where user_id = ? and created_at >= ?', userId, iso),
      countTransactions: () => count('select count(*) n from transactions where user_id = ?', userId),
    };
  }

  async getRate(date: string) {
    return (await this.db.prepare('select usd_uzs from rates where date = ?').bind(date).first<{ usd_uzs: number }>())?.usd_uzs ?? null;
  }
  async latestRateOnOrBefore(date: string) {
    return (await this.db.prepare('select usd_uzs from rates where date <= ? order by date desc limit 1').bind(date).first<{ usd_uzs: number }>())?.usd_uzs ?? null;
  }
  async earliestRateAfter(date: string) {
    return (await this.db.prepare('select usd_uzs from rates where date > ? order by date limit 1').bind(date).first<{ usd_uzs: number }>())?.usd_uzs ?? null;
  }
  async putRate(date: string, usdUzs: number) {
    await this.db.prepare('insert into rates (date, usd_uzs) values (?, ?) on conflict (date) do update set usd_uzs = excluded.usd_uzs').bind(date, usdUzs).run();
  }
}
