import { open } from '@op-engineering/op-sqlite';
import type { SqlDriver, SqlExecutor, SqlRow, SqlValue } from './driver';

export async function openOpSqlite(name = 'dog-breeds.sqlite'): Promise<SqlDriver> {
  const db = open({ name });
  await db.execute('PRAGMA journal_mode = WAL');
  await db.execute('PRAGMA synchronous = NORMAL');

  const run = async (
    exec: (sql: string, params?: SqlValue[]) => Promise<{ rows: SqlRow[] }>,
    sql: string,
    params?: SqlValue[],
  ): Promise<SqlRow[]> => (await exec(sql, params)).rows;

  return {
    execute: (sql, params) => run((s, p) => db.execute(s, p), sql, params),
    async transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
      let result: T | undefined;
      await db.transaction(async tx => {
        result = await fn({
          execute: (sql, params) => run((s, p) => tx.execute(s, p), sql, params),
        });
      });
      return result as T;
    },
  };
}
