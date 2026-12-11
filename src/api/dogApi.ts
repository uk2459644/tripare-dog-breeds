import { config } from '../config/env';
import type { Breed, Group } from '../types/domain';
import { HttpError, NetworkError } from './retry';
import {
  type BreedsPage,
  parseBreedsPage,
  parseGroups,
  parseSingleBreed,
} from './parse';

export interface HttpClient {
  getJson(path: string, signal?: AbortSignal): Promise<unknown>;
}

/** fetch() wrapper: timeout, typed errors, JSON:API accept header. */
export function createHttpClient(
  baseUrl: string = config.apiBaseUrl,
  timeoutMs: number = config.requestTimeoutMs,
  fetchImpl: typeof fetch = fetch,
): HttpClient {
  return {
    async getJson(path, signal) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const onAbort = () => controller.abort();
      signal?.addEventListener('abort', onAbort);
      try {
        const res = await fetchImpl(`${baseUrl}${path}`, {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new HttpError(res.status, `Request failed (${res.status})`);
        }
        return (await res.json()) as unknown;
      } catch (e) {
        if (e instanceof HttpError) throw e;
        if (controller.signal.aborted && !signal?.aborted) {
          throw new NetworkError('Request timed out');
        }
        throw e instanceof Error ? new NetworkError(e.message) : e;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
      }
    },
  };
}

export interface DogApi {
  fetchBreedsPage(page: number, signal?: AbortSignal): Promise<BreedsPage>;
  fetchBreed(id: string, signal?: AbortSignal): Promise<Breed>;
  fetchGroups(signal?: AbortSignal): Promise<Group[]>;
}

export function createDogApi(
  http: HttpClient = createHttpClient(),
  pageSize: number = config.pageSize,
): DogApi {
  return {
    async fetchBreedsPage(page, signal) {
      const body = await http.getJson(
        `/breeds?page[number]=${page}&page[size]=${pageSize}`,
        signal,
      );
      return parseBreedsPage(body, page);
    },
    async fetchBreed(id, signal) {
      return parseSingleBreed(
        await http.getJson(`/breeds/${encodeURIComponent(id)}`, signal),
      );
    },
    async fetchGroups(signal) {
      // The API returns every group in one page; ask for a generous page size anyway.
      return parseGroups(await http.getJson('/groups?page[size]=100', signal));
    },
  };
}
