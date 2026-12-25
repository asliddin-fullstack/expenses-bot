import type { Account, Category, Post, Transaction } from '../../shared/types';
import type { NewPost, NewTransaction, Repo, TxQuery } from './repo';

type Row = Record<string, unknown>;
type Value = string | number | null;

const snake = (k: string) => k.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const BOOLEAN = new Set(['isDefault', 'hidden', 'manuallyEdited', 'imported']);
/** D1 binds no more than 100 values per statement. */
const CHUNK = 90;

function toRow(obj: object): Record<string, Value> {
  const row: Record<string, Value> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    row[snake(k)] = typeof v === 'boolean' ? (v ? 1 : 0) : (v as Value);
  }
  return row;
}
function fromRow<T>(row: Row): T {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) {
    const key = camel(k);
    out[key] = BOOLEAN.has(key) ? Boolean(v) : v;
  }
  return out as T;
}
function chunks<T>(list: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += CHUNK) out.push(list.slice(i, i + CHUNK));
  return out;
}
const marks = (n: number) => Array(n).fill('?').join(', ');

/** Repo on Cloudflare D1 (SQLite), reached through the Worker's DB binding. */
export class D1Repo implements Repo {
  private lastStamp = 0;
  constructor(private db: D1Database) {}

  /** Strictly increasing timestamps, so rows inserted together keep their order. */
  private stamp() {
    this.lastStamp = Math.max(Date.now(), this.lastStamp + 1);
    return new Date(this.lastStamp).toISOString();
  }
  private async one<T>(sql: string, ...params: Value[]) {
    const row = await this.db.prepare(sql).bind(...params).first<Row>();
    return row ? fromRow<T>(row) : null;
  }
  private async many<T>(sql: string, ...params: Value[]) {
    const { results } = await this.db.prepare(sql).bind(...params).all<Row>();
    return results.map((r) => fromRow<T>(r));
  }
  private insertStmt(table: string, obj: object) {
    const row = toRow(obj);
    const cols = Object.keys(row);
    return this.db.prepare(`insert into ${table} (${cols.join(', ')}) values (${marks(cols.length)})`).bind(...Object.values(row));
  }
  private async insert<T>(table: string, obj: object) {
    await this.insertStmt(table, obj).run();
    return (await this.one<T>(`select * from ${table} where id = ?`, (obj as { id: string }).id))!;
  }
  private async update<T>(table: string, id: string, patch: object) {
    const row = toRow(patch);
    delete row.id;
    delete row.created_at;
    const cols = Object.keys(row);
    if (cols.length) {
      await this.db
        .prepare(`update ${table} set ${cols.map((c) => `${c} = ?`).join(', ')} where id = ?`)
        .bind(...Object.values(row), id)
        .run();
    }
    const found = await this.one<T>(`select * from ${table} where id = ?`, id);
    if (!found) throw new Error(`${table} ${id} not found`);
    return found;
  }

  async upsertPost(p: NewPost) {
    const found = await this.one<Post>('select * from posts where source = ? and chat_id = ? and message_id = ?', p.source, p.chatId, p.messageId);
    if (found) return { post: await this.update<Post>('posts', found.id, { text: p.text, fileId: p.fileId, kind: p.kind }), existed: true };
    return { post: await this.insert<Post>('posts', { ...p, id: crypto.randomUUID() }), existed: false };
  }
  async getPost(id: string) {
    return this.one<Post>('select * from posts where id = ?', id);
  }
  async getPosts(ids: string[]) {
    const out: Post[] = [];
    for (const part of chunks(ids)) out.push(...(await this.many<Post>(`select * from posts where id in (${marks(part.length)})`, ...part)));
    return out;
  }
  async listAccounts() {
    return this.many<Account>('select * from accounts order by rowid');
  }
  async saveAccount(a: Omit<Account, 'id'> & { id?: string }) {
    const id = a.id ?? crypto.randomUUID();
    if (a.isDefault) await this.db.prepare('update accounts set is_default = 0 where id != ?').bind(id).run();
    return a.id ? this.update<Account>('accounts', id, a) : this.insert<Account>('accounts', { ...a, id });
  }
  async listCategories() {
    return this.many<Category>('select * from categories order by sort, rowid');
  }
  async saveCategory(c: Omit<Category, 'id'> & { id?: string }) {
    return c.id ? this.update<Category>('categories', c.id, c) : this.insert<Category>('categories', { ...c, id: crypto.randomUUID() });
  }
  async getTransaction(id: string) {
    return this.one<Transaction>('select * from transactions where id = ?', id);
  }
  async listTransactionsForPost(postId: string, includeDeleted = false) {
    return this.many<Transaction>(
      `select * from transactions where post_id = ? ${includeDeleted ? '' : 'and deleted_at is null'} order by created_at, id`,
      postId,
    );
  }
  async listTransactions(q: TxQuery) {
    const where: string[] = [];
    const params: Value[] = [];
    const add = (sql: string, ...values: Value[]) => (where.push(sql), params.push(...values));
    if (!q.includeDeleted) add('deleted_at is null');
    if (q.from) add('occurred_on >= ?', q.from);
    if (q.to) add('occurred_on <= ?', q.to);
    if (q.search) add(`description like ? escape '\\'`, `%${q.search.replace(/[\\%_]/g, (c) => '\\' + c)}%`);
    if (q.type) add('type = ?', q.type);
    if (q.categoryId) add('category_id = ?', q.categoryId);
    if (q.statuses) add(q.statuses.length ? `status in (${marks(q.statuses.length)})` : '0', ...q.statuses);
    return this.many<Transaction>(
      `select * from transactions ${where.length ? 'where ' + where.join(' and ') : ''} order by occurred_on desc, created_at desc, id`,
      ...params,
    );
  }
  async insertTransactions(txs: NewTransaction[]) {
    if (!txs.length) return [];
    const rows = txs.map((t) => ({ manuallyEdited: false, ...t, id: crypto.randomUUID(), createdAt: this.stamp(), deletedAt: null }) as Transaction);
    await this.db.batch(rows.map((r) => this.insertStmt('transactions', r)));
    return rows;
  }
  async updateTransaction(id: string, patch: Partial<Transaction>) {
    return this.update<Transaction>('transactions', id, patch);
  }
  async softDeleteTransactions(ids: string[]) {
    const at = this.stamp();
    for (const part of chunks(ids)) {
      await this.db.prepare(`update transactions set deleted_at = ? where id in (${marks(part.length)})`).bind(at, ...part).run();
    }
  }
  async findPendingByQuestion(messageId: number) {
    return this.one<Transaction>(
      "select * from transactions where question_message_id = ? and status = 'pending' and deleted_at is null order by created_at desc limit 1",
      messageId,
    );
  }
  async latestPending() {
    return this.one<Transaction>("select * from transactions where status = 'pending' and deleted_at is null order by created_at desc, id desc limit 1");
  }
  private async rate(sql: string, date: string) {
    const row = await this.db.prepare(sql).bind(date).first<{ usd_uzs: number }>();
    return row ? Number(row.usd_uzs) : null;
  }
  async getRate(date: string) {
    return this.rate('select usd_uzs from rates where date = ?', date);
  }
  async latestRateOnOrBefore(date: string) {
    return this.rate('select usd_uzs from rates where date <= ? order by date desc limit 1', date);
  }
  async earliestRateAfter(date: string) {
    return this.rate('select usd_uzs from rates where date > ? order by date limit 1', date);
  }
  async putRate(date: string, usdUzs: number) {
    await this.db.prepare('insert into rates (date, usd_uzs) values (?, ?) on conflict (date) do update set usd_uzs = excluded.usd_uzs').bind(date, usdUzs).run();
  }
  async getState<T>(key: string) {
    const row = await this.db.prepare('select value from bot_state where key = ?').bind(key).first<{ value: string }>();
    return row ? (JSON.parse(row.value) as T) : null;
  }
  async setState(key: string, value: unknown | null) {
    if (value === null) await this.db.prepare('delete from bot_state where key = ?').bind(key).run();
    else {
      await this.db
        .prepare('insert into bot_state (key, value) values (?, ?) on conflict (key) do update set value = excluded.value')
        .bind(key, JSON.stringify(value))
        .run();
    }
  }
}
