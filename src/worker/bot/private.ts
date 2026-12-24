import type { Transaction } from '../../shared/types';
import { parseAmount } from '../money';

type ParsedAmount = NonNullable<ReturnType<typeof parseAmount>>;
import { confirmationKeyboard, txLine } from '../pipeline/confirm';
import { toNewTransactions } from '../pipeline/process-post';
import { toPostJob } from '../telegram/webhook';
import { editContext, toExtracted, type BotDeps } from './shared';

export type { BotDeps } from './shared';

const START = 'This bot saves the money posts from your channel. Open the app with the menu button.';

async function reply(deps: BotDeps, text: string, tx?: Transaction) {
  await deps.tg.sendMessage(deps.ownerId, text, tx ? confirmationKeyboard([tx]) : undefined);
}

async function line(deps: BotDeps, tx: Transaction) {
  return txLine(tx, await deps.repo.listAccounts(), await deps.repo.listCategories());
}

/** Completes a pending entry with the amount the owner typed. A number with no currency takes the entry's currency. */
async function fillAmount(deps: BotDeps, tx: Transaction, parsed: ParsedAmount) {
  const accounts = await deps.repo.listAccounts();
  const name = (id: string | null) => accounts.find((x) => x.id === id)?.name ?? 'the other account';

  // The sent amount is known; this answer is the amount that arrived.
  if (tx.type === 'transfer' && tx.amount !== null && tx.toAmount === null && tx.toAccountId) {
    const updated = await deps.repo.updateTransaction(tx.id, { toAmount: parsed.amount, status: 'saved', manuallyEdited: true });
    return reply(deps, `Saved: ${await line(deps, updated)}`);
  }

  const currency = parsed.currencyStated ? parsed.currency : tx.currency;
  const account = accounts.find((x) => x.id === tx.accountId);
  const usdInvolved = [currency, account?.currency, tx.toCurrency].includes('USD');
  const rate = usdInvolved ? await deps.rate(tx.occurredOn) : null;
  const toAmount = tx.type === 'transfer' ? (tx.toAmount ?? (tx.toAccountId && tx.toCurrency === currency ? parsed.amount : null)) : null;
  const complete = tx.type !== 'transfer' || (tx.toAccountId !== null && toAmount !== null);
  const updated = await deps.repo.updateTransaction(tx.id, {
    amount: parsed.amount,
    currency,
    rate,
    amountUzs: currency === 'USD' ? Math.round(parsed.amount * rate!) : parsed.amount,
    ...(tx.type === 'transfer' ? { toAmount } : {}),
    status: complete ? 'saved' : tx.status,
    manuallyEdited: true,
  });
  if (complete) return reply(deps, `Saved: ${await line(deps, updated)}`);
  if (!updated.toAccountId) return reply(deps, 'Amount saved. Open the app to choose the account the money went to.');
  const q = await deps.tg.sendMessage(deps.ownerId, `How much arrived in ${name(updated.toAccountId)}? (${updated.description})`);
  await deps.repo.updateTransaction(tx.id, { questionMessageId: q.message_id });
}

const EDIT_TTL_MS = 10 * 60 * 1000;
type AwaitingEdit = { txId: string; at?: string };

async function applyEditText(deps: BotDeps, txId: string, instruction: string) {
  const tx = await deps.repo.getTransaction(txId);
  if (!tx || tx.deletedAt) {
    await deps.repo.setState('awaiting_edit', null);
    return reply(deps, 'This entry no longer exists.');
  }
  const accounts = await deps.repo.listAccounts();
  const categories = await deps.repo.listCategories();
  const edited = await deps.applyEdit(toExtracted(tx, accounts, categories), instruction, await editContext(deps, tx.occurredOn));
  const [row] = await toNewTransactions([edited], { postId: tx.postId, repo: deps.repo, rate: deps.rate, imported: tx.imported });
  const { postId: _p, imported: _i, questionMessageId: _q, ...fields } = row;
  const updated = await deps.repo.updateTransaction(tx.id, { ...fields, manuallyEdited: true });
  await deps.repo.setState('awaiting_edit', null);
  await reply(deps, `Updated: ${await line(deps, updated)}`, updated);
}

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw Telegram message */
export async function handlePrivate(msg: any, deps: BotDeps): Promise<void> {
  const text: string | null = msg.text ?? null;
  if (text?.trim().startsWith('/start')) return reply(deps, START);

  if (text) {
    const parsed = parseAmount(text);
    const replyTo: number | undefined = msg.reply_to_message?.message_id;
    if (replyTo) {
      const pending = await deps.repo.findPendingByQuestion(replyTo);
      if (pending && parsed) return fillAmount(deps, pending, parsed);
      if (pending) return reply(deps, 'Please answer with just the number, for example 45000, 45 ming or $20.');
    }
    const awaiting = await deps.repo.getState<AwaitingEdit>('awaiting_edit');
    if (awaiting) {
      const fresh = awaiting.at && deps.now().getTime() - Date.parse(awaiting.at) < EDIT_TTL_MS;
      if (fresh) return applyEditText(deps, awaiting.txId, text);
      await deps.repo.setState('awaiting_edit', null);
    }
    if (!replyTo && parsed) {
      const pending = await deps.repo.latestPending();
      if (pending) return fillAmount(deps, pending, parsed);
    }
  }
  await deps.enqueue(toPostJob(msg, 'private', false));
}
