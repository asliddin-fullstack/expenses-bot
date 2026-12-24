import type { Account, Category, Post, Transaction } from '../../shared/types';
import { formatMoney } from '../money';
import type { InlineButton } from '../telegram/api';

export type TxLike = Pick<Transaction, 'type' | 'amount' | 'currency' | 'accountId' | 'toAccountId' | 'toAmount' | 'toCurrency' | 'categoryId' | 'description' | 'status'>;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function txLine(tx: TxLike, accounts: Account[], categories: Category[]): string {
  const acc = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? 'Unknown account';
  const money = tx.amount === null ? '? ' + tx.currency : formatMoney(tx.amount, tx.currency);
  let line: string;
  if (tx.type === 'transfer') {
    const to = tx.toAmount === null || !tx.toCurrency ? '?' : formatMoney(tx.toAmount, tx.toCurrency);
    line = `Transfer · ${acc(tx.accountId)} → ${acc(tx.toAccountId)} · ${money} → ${to}`;
    if (tx.description) line += ` · ${tx.description}`;
  } else {
    const cat = categories.find((c) => c.id === tx.categoryId)?.name ?? 'No category';
    line = `${cap(tx.type)} · ${cat} · ${tx.description} · ${money} · ${acc(tx.accountId)}`;
  }
  if (tx.status === 'pending' || tx.status === 'review') line += ' · amount needed';
  return line;
}

export function txLines(txs: TxLike[], accounts: Account[], categories: Category[]): string {
  if (txs.length === 1) return txLine(txs[0], accounts, categories);
  return txs.map((t, i) => `${i + 1}. ${txLine(t, accounts, categories)}`).join('\n');
}

export function confirmationText(ref: string, txs: Transaction[], accounts: Account[], categories: Category[]): string {
  return `Saved from ${ref}\n${txLines(txs, accounts, categories)}`;
}

export function confirmationKeyboard(txs: Transaction[]): InlineButton[][] {
  const n = (i: number) => (txs.length > 1 ? ` ${i + 1}` : '');
  return txs.map((t, i) => [
    { text: `Edit${n(i)}`, callback_data: `ed:${t.id}` },
    { text: `Delete${n(i)}`, callback_data: `dl:${t.id}` },
  ]);
}

export function questionText(tx: Pick<Transaction, 'description'>): string {
  return `How much was it? (${tx.description || 'no description'})`;
}

export function postRef(post: Pick<Post, 'source' | 'messageId'> & Partial<Post>, channelId: number): string {
  if (post.source === 'channel') return `post #${post.messageId} t.me/c/${String(channelId).replace(/^-100/, '')}/${post.messageId}`;
  if (post.source === 'private') return `message #${post.messageId}`;
  return `post #${post.messageId}`;
}

export const capitalize = cap;
