import type { Account, Category, Post, Transaction, TxStatus, TxType } from '../../shared/types';

export type NewPost = Omit<Post, 'id'>;
export type NewTransaction = Omit<Transaction, 'id' | 'createdAt' | 'deletedAt' | 'manuallyEdited'> & { manuallyEdited?: boolean };

export interface TxQuery {
  from?: string;
  to?: string;
  search?: string;
  type?: TxType;
  categoryId?: string;
  statuses?: TxStatus[];
  includeDeleted?: boolean;
}

export interface Repo {
  /** Keyed by (source, chatId, messageId); updates text/fileId when the post already existed. */
  upsertPost(p: NewPost): Promise<{ post: Post; existed: boolean }>;
  getPost(id: string): Promise<Post | null>;
  listAccounts(): Promise<Account[]>;
  /** Setting isDefault clears it on every other account. */
  saveAccount(a: Omit<Account, 'id'> & { id?: string }): Promise<Account>;
  listCategories(): Promise<Category[]>;
  saveCategory(c: Omit<Category, 'id'> & { id?: string }): Promise<Category>;
  getTransaction(id: string): Promise<Transaction | null>;
  listTransactionsForPost(postId: string, includeDeleted?: boolean): Promise<Transaction[]>;
  /** Ordered occurredOn desc, createdAt desc; search matches description case-insensitively. */
  listTransactions(q: TxQuery): Promise<Transaction[]>;
  insertTransactions(txs: NewTransaction[]): Promise<Transaction[]>;
  updateTransaction(id: string, patch: Partial<Transaction>): Promise<Transaction>;
  softDeleteTransactions(ids: string[]): Promise<void>;
  findPendingByQuestion(messageId: number): Promise<Transaction | null>;
  /** Status 'pending', not deleted, newest createdAt. */
  latestPending(): Promise<Transaction | null>;
  getRate(date: string): Promise<number | null>;
  latestRateOnOrBefore(date: string): Promise<number | null>;
  earliestRateAfter(date: string): Promise<number | null>;
  /** Posts by id, in one query. */
  getPosts(ids: string[]): Promise<Post[]>;
  putRate(date: string, usdUzs: number): Promise<void>;
  getState<T>(key: string): Promise<T | null>;
  /** null deletes the key. */
  setState(key: string, value: unknown | null): Promise<void>;
}
