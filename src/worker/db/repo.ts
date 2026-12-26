import type { Recurring } from '../../shared/types';
import type { Account, Category, Transaction, TxType, User } from '../../shared/types';

export type NewTransaction = Omit<Transaction, 'id' | 'createdAt' | 'deletedAt'>;

export interface TxQuery {
  from?: string;
  to?: string;
  search?: string;
  type?: TxType;
  categoryId?: string;
  /** Newest first; omit for all. */
  limit?: number;
}

/** One person's books. Every method only ever sees that person's rows. */
export interface Ledger {
  listAccounts(): Promise<Account[]>;
  /** Setting isDefault clears it on every other account of this user. */
  saveAccount(a: Omit<Account, 'id'> & { id?: string }): Promise<Account>;
  /** Deletes the account, its repeating entries, and every entry from or to it, deleted ones included. Throws when it isn't this user's. */
  deleteAccount(id: string): Promise<void>;
  /** Ordered by next date. */
  listRecurring(): Promise<Recurring[]>;
  saveRecurring(r: Omit<Recurring, 'id'> & { id?: string }): Promise<Recurring>;
  /** Entries it already made stay. Throws when it isn't this user's. */
  deleteRecurring(id: string): Promise<void>;
  listCategories(): Promise<Category[]>;
  saveCategory(c: Omit<Category, 'id'> & { id?: string }): Promise<Category>;
  /** Includes soft-deleted entries; callers decide. */
  getTransaction(id: string): Promise<Transaction | null>;
  /** Not deleted, ordered occurredOn desc, createdAt desc; search matches description case-insensitively. */
  listTransactions(q: TxQuery): Promise<Transaction[]>;
  insertTransaction(t: NewTransaction): Promise<Transaction>;
  updateTransaction(id: string, patch: Partial<NewTransaction>): Promise<Transaction>;
  setDeleted(id: string, deleted: boolean): Promise<void>;
  /** Entries created at or after the timestamp, deleted ones included. */
  countCreatedSince(iso: string): Promise<number>;
  countTransactions(): Promise<number>;
}

export interface RateStore {
  getRate(date: string): Promise<number | null>;
  latestRateOnOrBefore(date: string): Promise<number | null>;
  earliestRateAfter(date: string): Promise<number | null>;
  putRate(date: string, usdUzs: number): Promise<void>;
}

export interface Store extends RateStore {
  getUser(id: number): Promise<User | null>;
  /** Creates the user with the given starting accounts and categories; does nothing if the user exists. */
  createUser(u: { id: number; firstName: string }, accounts: Omit<Account, 'id'>[], categories: Omit<Category, 'id'>[]): Promise<void>;
  updateUser(id: number, patch: Partial<Pick<User, 'firstName' | 'onboarded' | 'language'>>): Promise<User>;
  /** Removes the user and every row they own. */
  eraseUser(id: number): Promise<void>;
  ledger(userId: number): Ledger;
}
