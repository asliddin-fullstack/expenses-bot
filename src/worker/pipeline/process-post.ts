import type { Account, Currency, Post, PostKind, Transaction } from '../../shared/types';
import { LENT_ACCOUNT, type ExtractContext, type ExtractedTx, type ExtractInput } from '../ai/extract';
import type { NewTransaction, Repo } from '../db/repo';
import type { TelegramApi } from '../telegram/api';
import type { PostJob } from '../telegram/webhook';
import { capitalize, confirmationKeyboard, confirmationText, postRef, questionText, txLines, type TxLike } from './confirm';

export interface PipelineDeps {
  repo: Repo;
  tg: TelegramApi;
  ownerId: number;
  channelId: number;
  extract: (input: ExtractInput, ctx: ExtractContext) => Promise<ExtractedTx[]>;
  transcribe: (audio: Uint8Array) => Promise<string>;
  rate: (date: string) => Promise<number>;
  loadMedia: (fileId: string) => Promise<Uint8Array>;
  now: () => Date;
  /** false for the history import: no messages, unclear entries go to review */
  notify: boolean;
}

export const MAX_VOICE_SECONDS = 600;
const MAX_PHOTO_SIDE = 1600;
const TASHKENT_OFFSET_MS = 5 * 3600 * 1000;

/** YYYY-MM-DD in Asia/Tashkent (UTC+5, no DST). */
export function tashkentDate(d: Date): string {
  return new Date(d.getTime() + TASHKENT_OFFSET_MS).toISOString().slice(0, 10);
}

export function choosePhoto(sizes: { fileId: string; width: number; height: number }[]): string {
  const fitting = sizes.filter((s) => s.width <= MAX_PHOTO_SIDE && s.height <= MAX_PHOTO_SIDE);
  const pool = fitting.length ? fitting : [...sizes].sort((a, b) => a.width * a.height - b.width * b.height).slice(0, 1);
  return pool.reduce((best, s) => (s.width * s.height > best.width * best.height ? s : best)).fileId;
}

function base64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const roundFor = (n: number, c: Currency) => (c === 'USD' ? Math.round(n * 100) / 100 : Math.round(n));

/** Turns Claude's output into rows: resolves account/category names, converts USD, sets status. */
export async function toNewTransactions(
  extracted: ExtractedTx[],
  ctx: { postId: string | null; repo: Repo; rate: (date: string) => Promise<number>; imported: boolean },
): Promise<NewTransaction[]> {
  let accounts = await ctx.repo.listAccounts();
  const categories = await ctx.repo.listCategories();
  const findAccount = async (name: string | null): Promise<Account | null> => {
    if (!name) return null;
    const found = accounts.find((a) => a.name.toLowerCase() === name.toLowerCase());
    if (found) return found;
    if (name !== LENT_ACCOUNT) return null;
    const created = await ctx.repo.saveAccount({ name: LENT_ACCOUNT, currency: 'UZS', kind: 'spending', openingBalance: 0, openingDate: '2000-01-01', isDefault: false, hidden: false, currentValue: null });
    accounts = [...accounts, created];
    return created;
  };
  const fallback = accounts.find((a) => a.isDefault) ?? accounts[0];
  const out: NewTransaction[] = [];
  for (const e of extracted) {
    const account = (await findAccount(e.account)) ?? fallback;
    const toAccount = e.type === 'transfer' ? await findAccount(e.toAccount) : null;
    let categoryId: string | null = null;
    if (e.type !== 'transfer') {
      const type = e.type === 'income' ? 'income' : 'expense';
      const named = e.category ? categories.find((c) => c.type === type && c.name.toLowerCase() === e.category!.toLowerCase()) : undefined;
      categoryId = (named ?? categories.find((c) => c.type === type && c.name === (type === 'income' ? 'Other income' : 'Other')))?.id ?? null;
    }
    const amount = e.amount === null ? null : roundFor(e.amount, e.currency);
    let rate: number | null = null;
    let amountUzs: number | null = null;
    if (amount !== null) {
      if (e.currency === 'USD') {
        rate = await ctx.rate(e.date);
        amountUzs = Math.round(amount * rate);
      } else amountUzs = amount;
    }
    const toCurrency = toAccount ? (e.toCurrency ?? toAccount.currency) : null;
    const toAmount = toAccount ? (e.toAmount !== null ? roundFor(e.toAmount, toCurrency!) : toCurrency === e.currency ? amount : null) : null;
    const unclear = amount === null || e.uncertain || (e.type === 'transfer' && (!toAccount || toAmount === null));
    out.push({
      postId: ctx.postId,
      type: e.type,
      amount,
      currency: e.currency,
      amountUzs,
      rate,
      accountId: account.id,
      toAccountId: toAccount?.id ?? null,
      toAmount,
      toCurrency,
      categoryId,
      description: e.description.trim(),
      occurredOn: /^\d{4}-\d{2}-\d{2}$/.test(e.date) ? e.date : tashkentDate(new Date()),
      status: unclear ? (ctx.imported ? 'review' : 'pending') : 'saved',
      imported: ctx.imported,
      questionMessageId: null,
    });
  }
  return out;
}

function kindOf(job: PostJob): PostKind {
  return job.voice ? 'voice' : job.photo?.length ? 'photo' : 'text';
}

async function context(deps: PipelineDeps, postedAt: Date): Promise<ExtractContext> {
  return {
    today: tashkentDate(deps.now()),
    postDate: tashkentDate(postedAt),
    accounts: (await deps.repo.listAccounts()).filter((a) => !a.hidden),
    categories: (await deps.repo.listCategories()).filter((c) => !c.hidden),
  };
}

async function say(deps: PipelineDeps, text: string, keyboard?: Parameters<TelegramApi['sendMessage']>[2]) {
  if (deps.notify) return deps.tg.sendMessage(deps.ownerId, text, keyboard);
  return null;
}

/** Saves rows, sends the confirmation and one "How much was it?" per pending row. */
export async function saveAndConfirm(post: Post, rows: NewTransaction[], deps: PipelineDeps): Promise<Transaction[]> {
  const ref = postRef(post, deps.channelId);
  if (!rows.length) {
    await say(deps, `No transaction found in ${ref}.`);
    return [];
  }
  let txs = await deps.repo.insertTransactions(rows);
  if (!deps.notify) return txs;
  const [accounts, categories] = [await deps.repo.listAccounts(), await deps.repo.listCategories()];
  await deps.tg.sendMessage(deps.ownerId, confirmationText(ref, txs, accounts, categories), confirmationKeyboard(txs));
  txs = await Promise.all(
    txs.map(async (t) => {
      if (t.status !== 'pending') return t;
      const q = await deps.tg.sendMessage(deps.ownerId, questionText(t));
      return deps.repo.updateTransaction(t.id, { questionMessageId: q.message_id });
    }),
  );
  return txs;
}

export async function processPost(job: PostJob, deps: PipelineDeps): Promise<Transaction[]> {
  const kind = kindOf(job);
  const fileId = job.voice?.fileId ?? (job.photo?.length ? choosePhoto(job.photo) : null);
  const postedAt = new Date(job.date * 1000);
  const { post, existed } = await deps.repo.upsertPost({ source: job.source, chatId: job.chatId, messageId: job.messageId, kind, text: job.text, fileId, postedAt: postedAt.toISOString() });
  const previous = existed ? await deps.repo.listTransactionsForPost(post.id, true) : [];
  const live = previous.filter((t) => !t.deletedAt);
  if (existed && !job.edited && previous.length) return live;

  const ref = postRef(post, deps.channelId);
  let text = job.text;
  let image: ExtractInput['image'] = null;
  if (job.voice) {
    if (job.voice.duration > MAX_VOICE_SECONDS) {
      await say(deps, 'Voice message is longer than 10 minutes, please split it.');
      return [];
    }
    const transcript = await deps.transcribe(await deps.loadMedia(job.voice.fileId));
    text = [transcript, job.text].filter(Boolean).join('\n');
    await deps.repo.upsertPost({ ...post, text });
  } else if (fileId) {
    image = { base64: base64(await deps.loadMedia(fileId)), mediaType: 'image/jpeg' };
  }

  const extracted = await deps.extract({ text, image }, await context(deps, postedAt));
  const rows = await toNewTransactions(extracted, { postId: post.id, repo: deps.repo, rate: deps.rate, imported: job.source === 'import' || !deps.notify });

  if (previous.length && job.edited) {
    if (previous.some((t) => t.manuallyEdited)) {
      await deps.repo.setState(`edit:${post.id}`, extracted);
      const [accounts, categories] = [await deps.repo.listAccounts(), await deps.repo.listCategories()];
      const now = live.length ? txLines(live, accounts, categories) : '(nothing, you deleted it)';
      const next = rows.length ? txLines(rows as TxLike[], accounts, categories) : '(no transaction)';
      await say(deps, `${capitalize(ref)} was edited, but you changed its entries by hand.\nNow saved:\n${now}\nNew reading:\n${next}`, [
        [
          { text: 'Replace', callback_data: `rp:${post.id}` },
          { text: 'Keep mine', callback_data: `km:${post.id}` },
        ],
      ]);
      return live;
    }
    await deps.repo.softDeleteTransactions(live.map((t) => t.id));
  }
  return saveAndConfirm(post, rows, deps);
}

/** Runs a stored post through the pipeline again (Retry button). */
export async function retryPost(postId: string, deps: PipelineDeps): Promise<Transaction[]> {
  const post = await deps.repo.getPost(postId);
  if (!post) throw new Error('post not found');
  const job: PostJob = {
    kind: 'post',
    source: post.source,
    chatId: post.chatId,
    messageId: post.messageId,
    edited: true,
    date: Math.floor(Date.parse(post.postedAt) / 1000),
    text: post.kind === 'voice' ? null : post.text,
    photo: post.kind === 'photo' && post.fileId ? [{ fileId: post.fileId, width: 0, height: 0 }] : null,
    voice: post.kind === 'voice' && post.fileId ? { fileId: post.fileId, duration: 0 } : null,
  };
  return processPost(job, deps);
}
