import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Account, Category, Post, Transaction } from '../../shared/types';
import type { NewPost, NewTransaction, Repo, TxQuery } from './repo';

type Row = Record<string, unknown>;

const snake = (k: string) => k.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const NUMERIC = new Set(['openingBalance', 'currentValue', 'amount', 'amountUzs', 'rate', 'toAmount', 'chatId', 'messageId', 'questionMessageId', 'usdUzs']);

function toRow(obj: object): Row {
  const row: Row = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) row[snake(k)] = v;
  return row;
}
function fromRow<T>(row: Row): T {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) {
    const key = camel(k);
    out[key] = NUMERIC.has(key) && v !== null ? Number(v) : v;
  }
  return out as T;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped tables (no generated types)
function check(res: { data: unknown; error: { message: string } | null }): any {
  if (res.error) throw new Error(`supabase: ${res.error.message}`);
  return res.data;
}

const PAGE = 1000;

export class SupabaseRepo implements Repo {
  private db: SupabaseClient<any, 'expenses'>;
  constructor(url: string, serviceKey: string) {
    this.db = createClient(url, serviceKey, { auth: { persistSession: false }, db: { schema: 'expenses' } });
  }

  async upsertPost(p: NewPost) {
    const found = check(
      await this.db.from('posts').select('*').eq('source', p.source).eq('chat_id', p.chatId).eq('message_id', p.messageId).maybeSingle(),
    ) as Row | null;
    if (found) {
      const row = check(await this.db.from('posts').update({ text: p.text, file_id: p.fileId, kind: p.kind }).eq('id', found.id).select().single());
      return { post: fromRow<Post>(row as Row), existed: true };
    }
    const row = check(await this.db.from('posts').insert(toRow(p)).select().single());
    return { post: fromRow<Post>(row as Row), existed: false };
  }
  async getPost(id: string) {
    const row = check(await this.db.from('posts').select('*').eq('id', id).maybeSingle()) as Row | null;
    return row ? fromRow<Post>(row) : null;
  }
  async listAccounts() {
    const rows = check(await this.db.from('accounts').select('*').order('name')) as Row[];
    const order = ['Cash UZS', 'Card UZS', 'Cash USD', 'Savings', 'Investments'];
    const rank = (n: string) => (order.indexOf(n) === -1 ? 99 : order.indexOf(n));
    return rows.map((r) => fromRow<Account>(r)).sort((a, b) => rank(a.name) - rank(b.name));
  }
  async saveAccount(a: Omit<Account, 'id'> & { id?: string }) {
    if (a.isDefault) check(await this.db.from('accounts').update({ is_default: false }).neq('id', a.id ?? '00000000-0000-0000-0000-000000000000'));
    const row = a.id
      ? check(await this.db.from('accounts').update(toRow({ ...a, id: undefined })).eq('id', a.id).select().single())
      : check(await this.db.from('accounts').insert(toRow(a)).select().single());
    return fromRow<Account>(row as Row);
  }
  async listCategories() {
    const rows = check(await this.db.from('categories').select('*').order('sort')) as Row[];
    return rows.map((r) => fromRow<Category>(r));
  }
  async saveCategory(c: Omit<Category, 'id'> & { id?: string }) {
    const row = c.id
      ? check(await this.db.from('categories').update(toRow({ ...c, id: undefined })).eq('id', c.id).select().single())
      : check(await this.db.from('categories').insert(toRow(c)).select().single());
    return fromRow<Category>(row as Row);
  }
  async getTransaction(id: string) {
    const row = check(await this.db.from('transactions').select('*').eq('id', id).maybeSingle()) as Row | null;
    return row ? fromRow<Transaction>(row) : null;
  }
  async listTransactionsForPost(postId: string, includeDeleted = false) {
    let q = this.db.from('transactions').select('*').eq('post_id', postId).order('created_at');
    if (!includeDeleted) q = q.is('deleted_at', null);
    return (check(await q) as Row[]).map((r) => fromRow<Transaction>(r));
  }
  async listTransactions(q: TxQuery) {
    let query = this.db.from('transactions').select('*');
    if (!q.includeDeleted) query = query.is('deleted_at', null);
    if (q.from) query = query.gte('occurred_on', q.from);
    if (q.to) query = query.lte('occurred_on', q.to);
    if (q.search) query = query.ilike('description', `%${q.search.replace(/[%_]/g, (c) => '\\' + c)}%`);
    if (q.type) query = query.eq('type', q.type);
    if (q.categoryId) query = query.eq('category_id', q.categoryId);
    if (q.statuses) query = query.in('status', q.statuses);
    query = query.order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).order('id');
    // The API returns at most 1000 rows per request, so read page by page.
    const rows: Row[] = [];
    for (let from = 0; ; from += PAGE) {
      const page = check(await query.range(from, from + PAGE - 1)) as Row[];
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    return rows.map((r) => fromRow<Transaction>(r));
  }
  async insertTransactions(txs: NewTransaction[]) {
    if (!txs.length) return [];
    const rows = check(await this.db.from('transactions').insert(txs.map(toRow)).select()) as Row[];
    return rows.map((r) => fromRow<Transaction>(r));
  }
  async updateTransaction(id: string, patch: Partial<Transaction>) {
    const row = check(await this.db.from('transactions').update(toRow({ ...patch, id: undefined, createdAt: undefined })).eq('id', id).select().single());
    return fromRow<Transaction>(row as Row);
  }
  async softDeleteTransactions(ids: string[]) {
    if (!ids.length) return;
    check(await this.db.from('transactions').update({ deleted_at: new Date().toISOString() }).in('id', ids));
  }
  async findPendingByQuestion(messageId: number) {
    const row = check(
      await this.db.from('transactions').select('*').eq('question_message_id', messageId).eq('status', 'pending').is('deleted_at', null).maybeSingle(),
    ) as Row | null;
    return row ? fromRow<Transaction>(row) : null;
  }
  async latestPending() {
    const rows = check(
      await this.db.from('transactions').select('*').eq('status', 'pending').is('deleted_at', null).order('created_at', { ascending: false }).limit(1),
    ) as Row[];
    return rows[0] ? fromRow<Transaction>(rows[0]) : null;
  }
  async getRate(date: string) {
    const row = check(await this.db.from('rates').select('usd_uzs').eq('date', date).maybeSingle()) as Row | null;
    return row ? Number(row.usd_uzs) : null;
  }
  async latestRateOnOrBefore(date: string) {
    const rows = check(await this.db.from('rates').select('usd_uzs').lte('date', date).order('date', { ascending: false }).limit(1)) as Row[];
    return rows[0] ? Number(rows[0].usd_uzs) : null;
  }
  async earliestRateAfter(date: string) {
    const rows = check(await this.db.from('rates').select('usd_uzs').gt('date', date).order('date').limit(1)) as Row[];
    return rows[0] ? Number(rows[0].usd_uzs) : null;
  }
  async getPosts(ids: string[]) {
    if (!ids.length) return [];
    const rows = check(await this.db.from('posts').select('*').in('id', ids)) as Row[];
    return rows.map((r) => fromRow<Post>(r));
  }
  async putRate(date: string, usdUzs: number) {
    check(await this.db.from('rates').upsert({ date, usd_uzs: usdUzs }));
  }
  async getState<T>(key: string) {
    const row = check(await this.db.from('bot_state').select('value').eq('key', key).maybeSingle()) as Row | null;
    return row ? (row.value as T) : null;
  }
  async setState(key: string, value: unknown | null) {
    if (value === null) check(await this.db.from('bot_state').delete().eq('key', key));
    else check(await this.db.from('bot_state').upsert({ key, value }));
  }
}
