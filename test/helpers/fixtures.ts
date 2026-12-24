import type { NewTransaction } from '../../src/worker/db/repo';

export function tx(over: Partial<NewTransaction> & { accountId: string }): NewTransaction {
  return {
    postId: null,
    type: 'expense',
    amount: 1000,
    currency: 'UZS',
    amountUzs: 1000,
    rate: null,
    toAccountId: null,
    toAmount: null,
    toCurrency: null,
    categoryId: null,
    description: 'Thing',
    occurredOn: '2026-12-20',
    status: 'saved',
    imported: false,
    questionMessageId: null,
    ...over,
  };
}
