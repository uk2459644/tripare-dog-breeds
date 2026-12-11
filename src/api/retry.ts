/**
 * Exponential backoff with full jitter: attempt 0 -> ~500ms, 1 -> ~1s, 2 -> ~2s ...
 * capped at `capMs`. Used as TanStack Query's `retryDelay`.
 */
export function backoffDelay(
  attempt: number,
  baseMs = 500,
  capMs = 8000,
  random: () => number = Math.random,
): number {
  const exp = Math.min(capMs, baseMs * 2 ** attempt);
  // "Equal jitter": half deterministic, half random -> never a thundering herd, never ~0.
  return Math.round(exp / 2 + random() * (exp / 2));
}

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

export class OfflineError extends Error {
  constructor() {
    super('You are offline');
    this.name = 'OfflineError';
  }
}

/** 4xx (except 408/429) will never succeed on retry; don't burn the backoff budget. */
export function isRetryable(error: unknown): boolean {
  if (error instanceof HttpError) {
    return error.status >= 500 || error.status === 408 || error.status === 429;
  }
  if (error instanceof OfflineError) return false;
  if (error instanceof Error && error.name === 'ParseError') return false;
  return true;
}

export function makeRetry(maxRetries: number) {
  return (failureCount: number, error: unknown): boolean =>
    failureCount < maxRetries && isRetryable(error);
}
