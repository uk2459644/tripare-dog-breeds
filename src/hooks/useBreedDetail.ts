import { onlineManager, useQuery } from '@tanstack/react-query';
import { useServices } from '../services/services';
import type { Breed } from '../types/domain';

const DETAIL_STALE_MS = 30 * 60_000;

/**
 * Cache-first detail: returns the SQLite copy immediately, then (online + stale only)
 * enriches it from GET /breeds/:id and writes it back. A failed refresh never hides cached data.
 */
export function useBreedDetail(id: string) {
  const { repo, api } = useServices();
  return useQuery<Breed>({
    queryKey: ['breed', id],
    queryFn: async () => {
      const cached = await repo.getBreed(id);
      const stale = !cached || Date.now() - cached.detailSyncedAt > DETAIL_STALE_MS;
      if (stale && onlineManager.isOnline()) {
        try {
          const fresh = await api.fetchBreed(id);
          await repo.upsertBreeds([fresh]);
          return fresh;
        } catch (e) {
          if (!cached) throw e;
        }
      }
      if (!cached) throw new Error('Breed not available offline');
      return cached.breed;
    },
  });
}
