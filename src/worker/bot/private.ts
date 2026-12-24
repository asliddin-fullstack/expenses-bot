import type { Transaction } from '../../shared/types';
import { parseAmount } from '../money';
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

/** Completes a pending entry with the amount the owner typed. */
async function fillAmount(deps: BotDeps, tx: Transaction, parsed: { amount: number; currency: 'UZS' | 'USD' }) {
  const rate = parsed.currency === 'USD' ? await deps.rate(tx.occurredOn) : null;
  const sameCurrencyTransfer = tx.type === 'transfer' && tx.toAmount === null && tx.toCurrency === parsed.currency;
  const updated = await deps.repo.updateTransaction(tx.id, {
    amount: parsed.amount,
    currency: parsed.currency,
    rate,
    amountUzs: rate ? Math.round(parsed.amount * rate) : parsed.amount,
    ...(sameCurrencyTransfer ? { toAmount: parsed.amount } : {}),
    status: tx.type === 'transfer' && !tx.toAccountId ? 'pending' : 'saved',
    manuallyEdited: true,
  });
  await reply(deps, `Saved: ${await line(deps, updated)}`);
}

async function applyEditText(deps: BotDeps, txId: string, instruction: string) {
  await deps.repo.setState('awaiting_edit', null);
  const tx = await deps.repo.getTransaction(txId);
  if (!tx || tx.deletedAt) return reply(deps, 'This entry no longer exists.');
  const accounts = await deps.repo.listAccounts();
  const categories = await deps.repo.listCategories();
  const edited = await deps.applyEdit(toExtracted(tx, accounts, categories), instruction, await editContext(deps, tx.occurredOn));
  const [row] = await toNewTransactions([edited], { postId: tx.postId, repo: deps.repo, rate: deps.rate, imported: tx.imported });
  const { postId: _p, imported: _i, questionMessageId: _q, ...fields } = row;
  const updated = await deps.repo.updateTransaction(tx.id, { ...fields, manuallyEdited: true });
  await reply(deps, `Updated: ${await line(deps, updated)}`, updated);
}

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw Telegram message */
export async function handlePrivate(msg: any, deps: BotDeps): Promise<void> {
  const text: string | null = msg.text ?? null;
  if (text?.trim().startsWith('/start')) return reply(deps, START);

  if (text) {
    const parsed = parseAmount(text);
    const replyTo: number | undefined = msg.reply_to_message?.message_id;
    if (replyTo && parsed) {
      const pending = await deps.repo.findPendingByQuestion(replyTo);
      if (pending) return fillAmount(deps, pending, parsed);
    }
    const awaiting = await deps.repo.getState<{ txId: string }>('awaiting_edit');
    if (awaiting) return applyEditText(deps, awaiting.txId, text);
    if (!replyTo && parsed) {
      const pending = await deps.repo.latestPending();
      if (pending) return fillAmount(deps, pending, parsed);
    }
  }
  await deps.enqueue(toPostJob(msg, 'private', false));
}
