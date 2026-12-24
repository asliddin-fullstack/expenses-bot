export type Currency = 'UZS' | 'USD';
export type TxType = 'expense' | 'income' | 'transfer';
export type TxStatus = 'saved' | 'pending' | 'review';
export type AccountKind = 'spending' | 'savings' | 'investment';
export type PostSource = 'channel' | 'private' | 'import';
export type PostKind = 'text' | 'voice' | 'photo';

/** Dates are YYYY-MM-DD strings; timestamps are ISO strings. */
export interface Account {
  id: string;
  name: string;
  currency: Currency;
  kind: AccountKind;
  openingBalance: number;
  openingDate: string;
  isDefault: boolean;
  hidden: boolean;
  currentValue: number | null;
}

export interface Category {
  id: string;
  name: string;
  type: 'expense' | 'income';
  icon: string;
  hidden: boolean;
  sort: number;
}

export interface Post {
  id: string;
  source: PostSource;
  chatId: number;
  messageId: number;
  kind: PostKind;
  text: string | null;
  fileId: string | null;
  postedAt: string;
}

export interface Transaction {
  id: string;
  postId: string | null;
  type: TxType;
  amount: number | null;
  currency: Currency;
  amountUzs: number | null;
  rate: number | null;
  accountId: string;
  toAccountId: string | null;
  toAmount: number | null;
  toCurrency: Currency | null;
  categoryId: string | null;
  description: string;
  occurredOn: string;
  status: TxStatus;
  manuallyEdited: boolean;
  deletedAt: string | null;
  imported: boolean;
  questionMessageId: number | null;
  createdAt: string;
}
