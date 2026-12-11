import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { catalogKey } from '../sync/syncEngine';
import { useServices } from '../services/services';
import { buildSections, filterBreedIds } from '../domain/filters';
import { EMPTY_CATALOG, type BreedFilters, type Catalog } from '../types/domain';

/** Normalized catalog straight from SQLite (works offline, ~tens of ms). */
export function useCatalog(): { catalog: Catalog; isLoading: boolean } {
  const { repo } = useServices();
  const q = useQuery({ queryKey: catalogKey, queryFn: () => repo.loadCatalog() });
  return { catalog: q.data ?? EMPTY_CATALOG, isLoading: q.isLoading };
}

export function useVisibleRows(catalog: Catalog, filters: BreedFilters) {
  return useMemo(() => {
    const ids = filterBreedIds(catalog, filters);
    const rows = buildSections(catalog, ids);
    const stickyIndices = rows.flatMap((r, i) => (r.kind === 'header' ? [i] : []));
    return { ids, rows, stickyIndices };
  }, [catalog, filters]);
}
