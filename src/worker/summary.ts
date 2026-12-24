import type { Account, Category, Transaction } from '../shared/types';
import { accountBalances, totals } from './balances';
import type { Repo } from './db/repo';
import { formatMoney } from './money';
import { tashkentDate } from './pipeline/process-post';
import type { TelegramApi } from './telegram/api';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const num = (n: number) => Math.round(n).toLocaleString('en-US');
const uzs = (n: number) => formatMoney(Math.round(n), 'UZS');

function weekLabel(start: string, end: string): string {
  const [, sm, sd] = start.split('-').map(Number);
  const [, em, ed] = end.split('-').map(Number);
  return sm === em ? `Week ${sd}–${ed} ${MONTHS[em - 1]}` : `Week ${sd} ${MONTHS[sm - 1]}–${ed} ${MONTHS[em - 1]}`;
}

const counted = (t: Transaction) => t.status === 'saved' && !t.deletedAt;
const sum = (txs: Transaction[], type: Transaction['type']) => txs.filter((t) => counted(t) && t.type === type).reduce((s, t) => s + (t.amountUzs ?? 0), 0);

export function weeklySummaryText(input: {
  weekStart: string;
  weekEnd: string;
  txs: Transaction[];
  prevTxs: Transaction[];
  categories: Category[];
  accounts: Account[];
  available: number;
  netWorth: number;
}): string {
  const label = weekLabel(input.weekStart, input.weekEnd);
  const balances = [`Available: ${uzs(input.available)}`, `Net worth: ${uzs(input.netWorth)}`];
  const txs = input.txs.filter(counted);
  if (!txs.length) return [`${label}: no entries.`, ...balances].join('\n');

  const catName = (id: string | null) => input.categories.find((c) => c.id === id)?.name ?? 'Other';
  const kind = new Map(input.accounts.map((a) => [a.id, a.kind]));
  const expenses = txs.filter((t) => t.type === 'expense');
  const byCat = new Map<string, number>();
  for (const t of expenses) byCat.set(catName(t.categoryId), (byCat.get(catName(t.categoryId)) ?? 0) + (t.amountUzs ?? 0));
  const top = [...byCat].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, v]) => `${n} ${num(v)}`).join(' · ');
  const biggest = [...expenses].sort((a, b) => (b.amountUzs ?? 0) - (a.amountUzs ?? 0))[0];
  const toSavings = txs
    .filter((t) => t.type === 'transfer' && t.toAccountId && ['savings', 'investment'].includes(kind.get(t.toAccountId) ?? ''))
    .reduce((s, t) => s + (t.amountUzs ?? 0), 0);

  const lines = [
    label,
    `In: ${uzs(sum(txs, 'income'))} (last week ${uzs(sum(input.prevTxs, 'income'))})`,
    `Out: ${uzs(sum(txs, 'expense'))} (last week ${uzs(sum(input.prevTxs, 'expense'))})`,
  ];
  if (toSavings) lines.push(`To savings/investments: ${uzs(toSavings)}`);
  if (top) lines.push(`Top: ${top}`);
  if (biggest) lines.push(`Biggest expense: ${catName(biggest.categoryId)}, ${biggest.description} · ${uzs(biggest.amountUzs ?? 0)}`);
  return [...lines, ...balances].join('\n');
}

const shift = (date: string, days: number) => new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);

export async function sendWeeklySummary(deps: { repo: Repo; tg: TelegramApi; ownerId: number; rate: (d: string) => Promise<number>; now: () => Date }): Promise<void> {
  const weekEnd = tashkentDate(deps.now());
  const weekStart = shift(weekEnd, -6);
  const all = await deps.repo.listTransactions({ statuses: ['saved'] });
  const accounts = await deps.repo.listAccounts();
  const { available, netWorth } = totals(accountBalances(accounts, all), await deps.rate(weekEnd));
  const text = weeklySummaryText({
    weekStart,
    weekEnd,
    txs: all.filter((t) => t.occurredOn >= weekStart && t.occurredOn <= weekEnd),
    prevTxs: all.filter((t) => t.occurredOn >= shift(weekStart, -7) && t.occurredOn < weekStart),
    categories: await deps.repo.listCategories(),
    accounts,
    available,
    netWorth,
  });
  await deps.tg.sendMessage(deps.ownerId, text);
}
