/**
 * The only thing the app knows about SQLite. Production uses op-sqlite; tests use
 * sql.js (pure JS) behind the very same interface, so repository SQL is really executed in CI.
 */
export type SqlValue = string | number | null;
export type SqlRow = Record<string, unknown>;

export interface SqlExecutor {
  execute(sql: string, params?: SqlValue[]): Promise<SqlRow[]>;
}

export interface SqlDriver extends SqlExecutor {
  transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T>;
}
