import type { Account, Category, Post, Transaction } from '../../shared/types';
import type { NewPost, NewTransaction, Repo, TxQuery } from './repo';
import { SEED_ACCOUNTS, SEED_CATEGORIES } from './seed';

/** In-memory Repo for tests and local development. */
export class MemoryRepo implements Repo {
  private seq = 0;
  private clock = Date.parse('2026-01-01T00:00:00Z');
  accounts: Account[] = [];
  categories: Category[] = [];
  posts: Post[] = [];
  txs: Transaction[] = [];
  rates = new Map<string, number>();
  state = new Map<string, unknown>();

  constructor() {
    this.accounts = SEED_ACCOUNTS.map((a) => ({ ...a, id: this.id() }));
    this.categories = SEED_CATEGORIES.map((c) => ({ ...c, id: this.id() }));
  }

  private id() {
    return `id-${++this.seq}`;
  }
  private now() {
    this.clock += 1000;
    return new Date(this.clock).toISOString();
  }

  async upsertPost(p: NewPost) {
    const found = this.posts.find((x) => x.source === p.source && x.chatId === p.chatId && x.messageId === p.messageId);
    if (found) {
      Object.assign(found, { text: p.text, fileId: p.fileId, kind: p.kind });
      return { post: { ...found }, existed: true };
    }
    const post = { ...p, id: this.id() };
    this.posts.push(post);
    return { post: { ...post }, existed: false };
  }
  async getPost(id: string) {
    const p = this.posts.find((x) => x.id === id);
    return p ? { ...p } : null;
  }
  async listAccounts() {
    return this.accounts.map((a) => ({ ...a }));
  }
  async saveAccount(a: Omit<Account, 'id'> & { id?: string }) {
    if (a.isDefault) this.accounts.forEach((x) => (x.isDefault = false));
    const existing = a.id ? this.accounts.find((x) => x.id === a.id) : undefined;
    if (existing) {
      Object.assign(existing, a);
      return { ...existing };
    }
    const acc = { ...a, id: this.id() } as Account;
    this.accounts.push(acc);
    return { ...acc };
  }
  async listCategories() {
    return this.categories.map((c) => ({ ...c })).sort((a, b) => a.sort - b.sort);
  }
  async saveCategory(c: Omit<Category, 'id'> & { id?: string }) {
    const existing = c.id ? this.categories.find((x) => x.id === c.id) : undefined;
    if (existing) {
      Object.assign(existing, c);
      return { ...existing };
    }
    const cat = { ...c, id: this.id() } as Category;
    this.categories.push(cat);
    return { ...cat };
  }
  async getTransaction(id: string) {
    const t = this.txs.find((x) => x.id === id);
    return t ? { ...t } : null;
  }
  async listTransactionsForPost(postId: string, includeDeleted = false) {
    return this.txs.filter((t) => t.postId === postId && (includeDeleted || !t.deletedAt)).map((t) => ({ ...t }));
  }
  async listTransactions(q: TxQuery) {
    const search = q.search?.toLowerCase();
    return this.txs
      .filter(
        (t) =>
          (q.includeDeleted || !t.deletedAt) &&
          (!q.from || t.occurredOn >= q.from) &&
          (!q.to || t.occurredOn <= q.to) &&
          (!search || t.description.toLowerCase().includes(search)) &&
          (!q.type || t.type === q.type) &&
          (!q.categoryId || t.categoryId === q.categoryId) &&
          (!q.statuses || q.statuses.includes(t.status)),
      )
      .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt))
      .map((t) => ({ ...t }));
  }
  async insertTransactions(txs: NewTransaction[]) {
    const rows = txs.map((t) => ({ manuallyEdited: false, ...t, id: this.id(), createdAt: this.now(), deletedAt: null }) as Transaction);
    this.txs.push(...rows);
    return rows.map((t) => ({ ...t }));
  }
  async updateTransaction(id: string, patch: Partial<Transaction>) {
    const t = this.txs.find((x) => x.id === id);
    if (!t) throw new Error(`transaction ${id} not found`);
    Object.assign(t, patch, { id });
    return { ...t };
  }
  async softDeleteTransactions(ids: string[]) {
    const at = this.now();
    this.txs.filter((t) => ids.includes(t.id)).forEach((t) => (t.deletedAt = at));
  }
  async findPendingByQuestion(messageId: number) {
    const t = this.txs.find((x) => x.questionMessageId === messageId && x.status === 'pending' && !x.deletedAt);
    return t ? { ...t } : null;
  }
  async latestPending() {
    const list = this.txs.filter((x) => x.status === 'pending' && !x.deletedAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return list[0] ? { ...list[0] } : null;
  }
  async getRate(date: string) {
    return this.rates.get(date) ?? null;
  }
  async latestRateOnOrBefore(date: string) {
    const best = [...this.rates.keys()].filter((d) => d <= date).sort().pop();
    return best ? this.rates.get(best)! : null;
  }
  async earliestRateAfter(date: string) {
    const best = [...this.rates.keys()].filter((d) => d > date).sort()[0];
    return best ? this.rates.get(best)! : null;
  }
  async getPosts(ids: string[]) {
    return this.posts.filter((p) => ids.includes(p.id)).map((p) => ({ ...p }));
  }
  async putRate(date: string, usdUzs: number) {
    this.rates.set(date, usdUzs);
  }
  async getState<T>(key: string) {
    return this.state.has(key) ? (structuredClone(this.state.get(key)) as T) : null;
  }
  async setState(key: string, value: unknown | null) {
    if (value === null) this.state.delete(key);
    else this.state.set(key, structuredClone(value));
  }
}
