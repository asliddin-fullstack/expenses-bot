import type { ExtractedTx } from '../ai/extract';
import { txLine } from '../pipeline/confirm';
import { saveAndConfirm, toNewTransactions } from '../pipeline/process-post';
import type { BotDeps } from './shared';

const GONE = 'This entry no longer exists.';

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw Telegram callback_query */
export async function handleCallback(cb: any, deps: BotDeps): Promise<void> {
  const data: string = cb.data ?? '';
  const [action, id] = [data.slice(0, 2), data.slice(3)];
  const done = (text?: string) => deps.tg.answerCallback(cb.id, text);
  const say = (text: string) => deps.tg.sendMessage(deps.ownerId, text);

  if (action === 'dl' || action === 'ed') {
    const tx = id ? await deps.repo.getTransaction(id) : null;
    if (!tx || tx.deletedAt) return done(GONE);
    if (action === 'ed') {
      await deps.repo.setState('awaiting_edit', { txId: tx.id, at: deps.now().toISOString() });
      await done();
      await say('What should change? For example: 50k, category transport.');
      return;
    }
    await deps.repo.updateTransaction(tx.id, { manuallyEdited: true });
    await deps.repo.softDeleteTransactions([tx.id]);
    await done();
    await say(`Deleted: ${txLine(tx, await deps.repo.listAccounts(), await deps.repo.listCategories())}`);
    return;
  }

  if (action === 'rp' || action === 'km') {
    const pendingEdit = await deps.repo.getState<ExtractedTx[]>(`edit:${id}`);
    const post = await deps.repo.getPost(id);
    if (!pendingEdit || !post) return done(GONE);
    await deps.repo.setState(`edit:${id}`, null);
    await done();
    if (action === 'km') {
      await say('Kept your version.');
      return;
    }
    const live = await deps.repo.listTransactionsForPost(id);
    await deps.repo.softDeleteTransactions(live.map((t) => t.id));
    const rows = await toNewTransactions(pendingEdit, { postId: id, repo: deps.repo, rate: deps.rate, imported: post.source === 'import' });
    await saveAndConfirm(post, rows, deps);
    return;
  }

  if (action === 'rt') {
    const post = id ? await deps.repo.getPost(id) : null;
    if (!post) return done(GONE);
    await deps.enqueue({ kind: 'retry', postId: id });
    await done('Trying again.');
    return;
  }
  await done();
}
