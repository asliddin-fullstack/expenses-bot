import type { Account, Category, Transaction } from '../../shared/types';
import type { ExtractContext, ExtractedTx } from '../ai/extract';
import type { PipelineDeps } from '../pipeline/process-post';
import { tashkentDate } from '../pipeline/process-post';
import type { Job } from '../telegram/webhook';

export interface BotDeps extends PipelineDeps {
  enqueue: (job: Job) => Promise<void>;
  applyEdit: (cur: ExtractedTx, instruction: string, ctx: ExtractContext) => Promise<ExtractedTx>;
}

export function toExtracted(tx: Transaction, accounts: Account[], categories: Category[]): ExtractedTx {
  const name = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? null;
  return {
    type: tx.type,
    amount: tx.amount,
    currency: tx.currency,
    account: name(tx.accountId),
    toAccount: name(tx.toAccountId),
    toAmount: tx.toAmount,
    toCurrency: tx.toCurrency,
    category: categories.find((c) => c.id === tx.categoryId)?.name ?? null,
    description: tx.description,
    date: tx.occurredOn,
    uncertain: false,
  };
}

export async function editContext(deps: PipelineDeps, date: string): Promise<ExtractContext> {
  return {
    today: tashkentDate(deps.now()),
    postDate: date,
    accounts: (await deps.repo.listAccounts()).filter((a) => !a.hidden),
    categories: (await deps.repo.listCategories()).filter((c) => !c.hidden),
  };
}
