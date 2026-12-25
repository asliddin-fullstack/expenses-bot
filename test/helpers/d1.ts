import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

type Param = string | number | null;

/** The slice of Cloudflare's D1 API that D1Store uses, backed by Node's built-in SQLite. */
class Stmt {
  constructor(
    private db: DatabaseSync,
    private sql: string,
    private params: Param[] = [],
  ) {}
  bind(...params: unknown[]) {
    for (const p of params) {
      if (p !== null && typeof p !== 'string' && typeof p !== 'number') throw new Error(`D1 cannot bind ${typeof p}`);
    }
    return new Stmt(this.db, this.sql, params as Param[]);
  }
  async first<T>() {
    return (this.db.prepare(this.sql).get(...this.params) as T | undefined) ?? null;
  }
  async all<T>() {
    return { results: this.db.prepare(this.sql).all(...this.params) as T[], success: true };
  }
  async run() {
    const r = this.db.prepare(this.sql).run(...this.params);
    return { success: true, meta: { changes: Number(r.changes) } };
  }
}

/** A fresh in-memory database with every real migration applied in order. */
export function testD1(): D1Database {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const f of readdirSync('migrations').filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(`migrations/${f}`, 'utf8'));
  const d1 = {
    prepare: (sql: string) => new Stmt(db, sql),
    batch: async (stmts: Stmt[]) => {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) out.push(await s.all());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return d1 as unknown as D1Database;
}
