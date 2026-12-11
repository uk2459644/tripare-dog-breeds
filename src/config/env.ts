import {
  API_BASE_URL,
  IMAGE_CACHE_MAX_MB,
  PAGE_CONCURRENCY,
  PAGE_SIZE,
  REQUEST_MAX_RETRIES,
  REQUEST_TIMEOUT_MS,
  SYNC_STALE_AFTER_MINUTES,
} from '@env';

function int(value: string | undefined, fallback: number, min = 1): number {
  const parsed = value === undefined ? NaN : Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= min ? parsed : fallback;
}

/** Typed, validated runtime configuration. Every value has a safe default. */
export const config = {
  apiBaseUrl: (API_BASE_URL ?? 'https://dogapi.dog/api/v2').replace(/\/+$/, ''),
  pageSize: int(PAGE_SIZE, 48),
  pageConcurrency: int(PAGE_CONCURRENCY, 3),
  requestTimeoutMs: int(REQUEST_TIMEOUT_MS, 15_000, 1000),
  maxRetries: int(REQUEST_MAX_RETRIES, 4, 0),
  syncStaleAfterMs: int(SYNC_STALE_AFTER_MINUTES, 360) * 60_000,
  imageCacheMaxBytes: int(IMAGE_CACHE_MAX_MB, 100) * 1024 * 1024,
} as const;

export type AppConfig = typeof config;
