declare module '@env' {
  export const API_BASE_URL: string | undefined;
  export const PAGE_SIZE: string | undefined;
  export const PAGE_CONCURRENCY: string | undefined;
  export const REQUEST_TIMEOUT_MS: string | undefined;
  export const REQUEST_MAX_RETRIES: string | undefined;
  export const SYNC_STALE_AFTER_MINUTES: string | undefined;
  export const IMAGE_CACHE_MAX_MB: string | undefined;
}
