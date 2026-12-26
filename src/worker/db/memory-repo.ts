import type { Account, Category, Recurring, Transaction, User } from '../../shared/types';
import type { Ledger, NewTransaction, Store, TxQuery } from './repo';

type Owned<T> = T & { userId: number };

let counter = 0;
const id = () => `m${Date.now().toString(36)}${(counter++).toString(36)}`;
/** Strictly increasing timestamps, so entries created in the same millisecond still sort by creation. */
let last = 0;
const stamp = () => new Date((last = Math.max(Date.now(), last + 1))).toISOString();
const strip = <T extends object>(row: Owned<T>): T => {
  const { userId: _u, ...rest } = row;
  return rest as unknown as T;
};

export function sortTransactions(list: Transaction[]): Transaction[] {
  return [...list].sort((a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}

/** In-memory Store for tests and local development. Same behaviour as D1Store. */
export class MemoryStore implements Store {
  users = new Map<number, User>();
  accounts: Owned<Account>[] = [];
  categories: Owned<Category>[] = [];
  transactions: Owned<Transaction>[] = [];
  recurring: Owned<Recurring>[] = [];
  rates = new Map<string, number>();

  async getUser(userId: number) {
    const u = this.users.get(userId);
    return u ? { ...u } : null;
  }

  async createUser(u: { id: number; firstName: string }, accounts: Omit<Account, 'id'>[], categories: Omit<Category, 'id'>[]) {
    if (this.users.has(u.id)) return;
    this.users.set(u.id, { id: u.id, firstName: u.firstName, onboarded: false, language: null, createdAt: stamp() });
    for (const a of accounts) this.accounts.push({ ...a, id: id(), userId: u.id });
    for (const c of categories) this.categories.push({ ...c, id: id(), userId: u.id });
  }

  async updateUser(userId: number, patch: Partial<Pick<User, 'firstName' | 'onboarded' | 'language'>>) {
    const u = this.users.get(userId);
    if (!u) throw new Error('user not found');
    Object.assign(u, patch);
    return { ...u };
  }

  async eraseUser(userId: number) {
    this.users.delete(userId);
    this.accounts = this.accounts.filter((x) => x.userId !== userId);
    this.categories = this.categories.filter((x) => x.userId !== userId);
    this.transactions = this.transactions.filter((x) => x.userId !== userId);
    this.recurring = this.recurring.filter((x) => x.userId !== userId);
  }

  ledger(userId: number): Ledger {
    const s = this;
    const mine = <T extends { userId: number }>(rows: T[]) => rows.filter((r) => r.userId === userId);
    const findTx = (txId: string) => s.transactions.find((t) => t.id === txId && t.userId === userId);
    return {
      async listAccounts() {
        return mine(s.accounts).map(strip<Account>);
      },
      async saveAccount(a) {
        if (a.id && !s.accounts.some((x) => x.id === a.id && x.userId === userId)) throw new Error('account not found');
        if (mine(s.accounts).some((x) => x.name === a.name && x.id !== a.id)) throw new Error('an account with this name exists');
        if (a.isDefault) for (const x of mine(s.accounts)) x.isDefault = false;
        const existing = s.accounts.find((x) => x.id === a.id);
        if (existing) {
          Object.assign(existing, a);
          return strip<Account>(existing);
        }
        const row = { ...a, id: id(), userId };
        s.accounts.push(row);
        return strip<Account>(row);
      },
      async deleteAccount(accountId) {
        if (!s.accounts.some((x) => x.id === accountId && x.userId === userId)) throw new Error('account not found');
        s.transactions = s.transactions.filter((t) => t.userId !== userId || (t.accountId !== accountId && t.toAccountId !== accountId));
        s.accounts = s.accounts.filter((x) => !(x.id === accountId && x.userId === userId));
        s.recurring = s.recurring.filter((r) => r.userId !== userId || r.accountId !== accountId);
      },
      async listRecurring() {
        return mine(s.recurring).sort((a, b) => a.nextOn.localeCompare(b.nextOn)).map(strip<Recurring>);
      },
      async saveRecurring(r) {
        const existing = s.recurring.find((x) => x.id === r.id && x.userId === userId);
        if (r.id && !existing) throw new Error('recurring not found');
        if (existing) return strip<Recurring>(Object.assign(existing, r));
        const row = { ...r, id: id(), userId };
        s.recurring.push(row);
        return strip<Recurring>(row);
      },
      async deleteRecurring(ruleId) {
        if (!s.recurring.some((x) => x.id === ruleId && x.userId === userId)) throw new Error('recurring not found');
        s.recurring = s.recurring.filter((x) => !(x.id === ruleId && x.userId === userId));
      },
      async listCategories() {
        return mine(s.categories).sort((a, b) => a.sort - b.sort).map(strip<Category>);
      },
      async saveCategory(c) {
        if (c.id && !s.categories.some((x) => x.id === c.id && x.userId === userId)) throw new Error('category not found');
        if (mine(s.categories).some((x) => x.name === c.name && x.type === c.type && x.id !== c.id)) throw new Error('a category with this name exists');
        const existing = s.categories.find((x) => x.id === c.id);
        if (existing) {
          Object.assign(existing, c);
          return strip<Category>(existing);
        }
        const row = { ...c, id: id(), userId };
        s.categories.push(row);
        return strip<Category>(row);
      },
      async getTransaction(txId) {
        const t = findTx(txId);
        return t ? strip<Transaction>(t) : null;
      },
      async listTransactions(q: TxQuery) {
        const search = q.search?.toLowerCase();
        const list = mine(s.transactions)
          .filter((t) => !t.deletedAt)
          .filter((t) => (!q.from || t.occurredOn >= q.from) && (!q.to || t.occurredOn <= q.to))
          .filter((t) => !q.type || t.type === q.type)
          .filter((t) => !q.categoryId || t.categoryId === q.categoryId)
          .filter((t) => !search || t.description.toLowerCase().includes(search))
          .map(strip<Transaction>);
        const sorted = sortTransactions(list);
        return q.limit ? sorted.slice(0, q.limit) : sorted;
      },
      async insertTransaction(t: NewTransaction) {
        const row = { ...t, id: id(), userId, deletedAt: null, createdAt: stamp() };
        s.transactions.push(row);
        return strip<Transaction>(row);
      },
      async updateTransaction(txId, patch) {
        const t = findTx(txId);
        if (!t) throw new Error('entry not found');
        Object.assign(t, patch);
        return strip<Transaction>(t);
      },
      async setDeleted(txId, deleted) {
        const t = findTx(txId);
        if (t) t.deletedAt = deleted ? stamp() : null;
      },
      async countCreatedSince(iso) {
        return mine(s.transactions).filter((t) => t.createdAt >= iso).length;
      },
      async countTransactions() {
        return mine(s.transactions).length;
      },
    };
  }

  async getRate(date: string) {
    return this.rates.get(date) ?? null;
  }
  async latestRateOnOrBefore(date: string) {
    const keys = [...this.rates.keys()].filter((d) => d <= date).sort();
    return keys.length ? this.rates.get(keys[keys.length - 1])! : null;
  }
  async earliestRateAfter(date: string) {
    const keys = [...this.rates.keys()].filter((d) => d > date).sort();
    return keys.length ? this.rates.get(keys[0])! : null;
  }
  async putRate(date: string, usdUzs: number) {
    this.rates.set(date, usdUzs);
  }
}
