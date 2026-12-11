import React, { createContext, useContext } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import { createDogApi, type DogApi } from '../api/dogApi';
import { config } from '../config/env';
import type { SqlDriver } from '../db/driver';
import { Repository } from '../db/repository';
import { migrate } from '../db/schema';
import { ImageCache, type FsAdapter } from '../imageCache/imageCache';
import { createQueryClient } from '../sync/queryClient';
import { SyncEngine } from '../sync/syncEngine';
import { onlineManager } from '@tanstack/react-query';

export interface Services {
  repo: Repository;
  api: DogApi;
  imageCache: ImageCache;
  queryClient: QueryClient;
  syncEngine: SyncEngine;
}

export interface ServiceDeps {
  driver: SqlDriver;
  fs: FsAdapter;
  api?: DogApi;
  queryClient?: QueryClient;
  isOnline?: () => boolean;
}

/** Composition root: every dependency is injectable, so tests run the real stack on fakes. */
export async function createServices(deps: ServiceDeps): Promise<Services> {
  await migrate(deps.driver);
  const repo = new Repository(deps.driver);
  const api = deps.api ?? createDogApi();
  const queryClient = deps.queryClient ?? createQueryClient();
  const imageCache = new ImageCache(deps.fs, repo, { maxBytes: config.imageCacheMaxBytes });
  await imageCache.init();

  const syncEngine = new SyncEngine(api, repo, queryClient, {
    maxRetries: config.maxRetries,
    pageConcurrency: config.pageConcurrency,
    isOnline: deps.isOnline ?? (() => onlineManager.isOnline()),
    onBreedsCommitted: breeds => {
      // Warm list thumbnails in the background; only the small variant (see DECISIONS.md).
      const urls = breeds.flatMap(b => (b.images[0] ? [b.images[0].thumb] : []));
      void imageCache.prefetch(urls, 'thumb');
    },
  });
  await syncEngine.hydrate();
  return { repo, api, imageCache, queryClient, syncEngine };
}

const ServicesContext = createContext<Services | null>(null);

export function ServicesProvider({
  services,
  children,
}: {
  services: Services;
  children: React.ReactNode;
}) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

export function useServices(): Services {
  const s = useContext(ServicesContext);
  if (!s) throw new Error('useServices must be used inside <ServicesProvider>');
  return s;
}
