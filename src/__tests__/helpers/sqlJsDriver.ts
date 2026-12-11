import initSqlJs from 'sql.js';
import type { SqlDriver, SqlExecutor, SqlRow, SqlValue } from '../../db/driver';

/** Real SQLite (WASM) behind the app's SqlDriver interface: repository SQL is genuinely executed. */
export async function createSqlJsDriver(): Promise<SqlDriver> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  const exec: SqlExecutor = {
    async execute(sql: string, params: SqlValue[] = []): Promise<SqlRow[]> {
      const stmt = db.prepare(sql);
      try {
        stmt.bind(params);
        const rows: SqlRow[] = [];
        while (stmt.step()) rows.push(stmt.getAsObject());
        return rows;
      } finally {
        stmt.free();
      }
    },
  };
  // op-sqlite queues transactions on a single connection; mimic that with a promise chain.
  let queue: Promise<unknown> = Promise.resolve();
  return {
    ...exec,
    transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
      const run = async (): Promise<T> => {
        db.run('BEGIN');
        try {
          const out = await fn(exec);
          db.run('COMMIT');
          return out;
        } catch (e) {
          db.run('ROLLBACK');
          throw e;
        }
      };
      const result = queue.then(run, run);
      queue = result.catch(() => undefined);
      return result;
    },
  };
}
