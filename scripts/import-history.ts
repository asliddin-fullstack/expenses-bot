/// <reference types="node" />
/**
 * Imports old channel posts from a Telegram Desktop export (JSON format).
 *   npx tsx scripts/import-history.ts <export-folder>
 * Reads secrets from .dev.vars and writes to the live D1 database (needs `npx wrangler login`). Unclear entries are saved as "review" and listed in the Mini App.
 * Running it again skips posts that were already imported.
 */
import { readFileSync } from 'node:fs';
import type { Env } from '../src/worker/env';
import { readDevVars } from './dev-vars';
import { makeDeps } from '../src/worker/deps';
import { MAX_VOICE_SECONDS, processPost, type PipelineDeps } from '../src/worker/pipeline/process-post';
import type { PostJob } from '../src/worker/telegram/webhook';

export interface ImportItem {
  job: PostJob;
  /** synthetic file id -> absolute local path */
  files: Record<string, string>;
}

export interface ImportReport {
  read: number;
  saved: number;
  review: number;
  /** message ids where no transaction was found */
  empty: number[];
  failed: { messageId: number; reason: string }[];
}

/* eslint-disable @typescript-eslint/no-explicit-any -- the export's JSON shape */
function plainText(text: any): string {
  if (typeof text === 'string') return text;
  if (Array.isArray(text)) return text.map((p) => (typeof p === 'string' ? p : (p?.text ?? ''))).join('');
  return '';
}

const included = (path: unknown): path is string => typeof path === 'string' && path.length > 0 && !path.startsWith('(');

export function exportToJobs(exportJson: any, exportDir: string): ImportItem[] {
  const dir = exportDir.replace(/[\\/]+$/, '');
  const items: ImportItem[] = [];
  for (const m of exportJson.messages ?? []) {
    if (m.type !== 'message') continue;
    const text = plainText(m.text).trim() || null;
    const fileId = `file:${m.id}`;
    const files: Record<string, string> = {};
    let photo: PostJob['photo'] = null;
    let voice: PostJob['voice'] = null;
    if (included(m.photo)) {
      photo = [{ fileId, width: m.width ?? 0, height: m.height ?? 0 }];
      files[fileId] = `${dir}/${m.photo}`;
    } else if (m.media_type === 'voice_message' && included(m.file)) {
      voice = { fileId, duration: m.duration_seconds ?? 0 };
      files[fileId] = `${dir}/${m.file}`;
    }
    if (!text && !photo && !voice) continue;
    items.push({
      job: { kind: 'post', source: 'import', chatId: exportJson.id, messageId: m.id, edited: false, date: Number(m.date_unixtime), text, photo, voice },
      files,
    });
  }
  return items;
}

export async function runImport(
  items: ImportItem[],
  deps: PipelineDeps,
  log: (line: string) => void = console.log,
  readFile: (path: string) => Uint8Array = (p) => new Uint8Array(readFileSync(p)),
): Promise<ImportReport> {
  const report: ImportReport = { read: items.length, saved: 0, review: 0, empty: [], failed: [] };
  const files = Object.assign({}, ...items.map((i) => i.files)) as Record<string, string>;
  const pipelineDeps: PipelineDeps = {
    ...deps,
    notify: false,
    loadMedia: async (id) => {
      if (!files[id]) throw new Error(`media file missing from the export`);
      return readFile(files[id]);
    },
  };
  for (const [n, { job }] of items.entries()) {
    try {
      if (job.voice && job.voice.duration > MAX_VOICE_SECONDS) throw new Error('voice message longer than 10 minutes');
      const txs = await processPost(job, pipelineDeps);
      if (!txs.length) report.empty.push(job.messageId);
      for (const t of txs) t.status === 'saved' ? report.saved++ : report.review++;
      log(`${n + 1}/${items.length} message ${job.messageId}: ${txs.length} entr${txs.length === 1 ? 'y' : 'ies'}`);
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      report.failed.push({ messageId: job.messageId, reason });
      log(`${n + 1}/${items.length} message ${job.messageId}: failed (${reason})`);
    }
  }
  return report;
}

async function main() {
  const dir = process.argv[2];
  if (!dir) {
    console.log('Usage: npx tsx scripts/import-history.ts <telegram-export-folder>');
    process.exit(1);
  }
  const vars = readDevVars();
  if (vars.DEV_FAKE_USER) {
    console.log('Remove DEV_FAKE_USER from .dev.vars and fill in the real secrets before importing.');
    process.exit(1);
  }
  const items = exportToJobs(JSON.parse(readFileSync(`${dir}/result.json`, 'utf8')), dir);
  console.log(`Found ${items.length} posts. Importing one at a time...`);
  const { getPlatformProxy } = await import('wrangler');
  const proxy = await getPlatformProxy<{ DB: D1Database }>({ configPath: 'scripts/remote-db.jsonc', persist: false });
  let report: ImportReport;
  try {
    report = await runImport(items, makeDeps({ ...vars, DB: proxy.env.DB } as unknown as Env));
  } finally {
    await proxy.dispose();
  }
  console.log('\nDone.');
  console.log(`Posts read: ${report.read}`);
  console.log(`Entries saved: ${report.saved}`);
  console.log(`Entries that need review (amount unclear): ${report.review}`);
  console.log(`No transaction found: ${report.empty.length ? report.empty.join(', ') : 'none'}`);
  console.log(`Failed: ${report.failed.length ? '' : 'none'}`);
  for (const f of report.failed) console.log(`  message ${f.messageId}: ${f.reason}`);
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/import-history.ts')) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
