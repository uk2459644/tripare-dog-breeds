import {
  type BreedFilters,
  type Catalog,
  THRESHOLD_TRAITS,
} from '../types/domain';
import { foldText } from './derive';

export function countActiveFilters(f: BreedFilters): number {
  return (
    f.groupIds.length +
    f.sizeBands.length +
    f.coatLengths.length +
    (f.hypoallergenic === 'any' ? 0 : 1) +
    THRESHOLD_TRAITS.filter(t => (f.traitMins[t] ?? 0) > 0).length
  );
}

/**
 * Pure, allocation-light filter over the normalized catalog.
 * Semantics: OR within a facet (group = Herding OR Hound), AND across facets.
 * Search tokens are ANDed ("gold ret" matches "Golden Retriever").
 */
export function filterBreedIds(catalog: Catalog, f: BreedFilters): string[] {
  const tokens = foldText(f.query).split(/\s+/).filter(Boolean);
  const mins = THRESHOLD_TRAITS.flatMap(t => {
    const min = f.traitMins[t];
    return min && min > 0 ? [[t, min] as const] : [];
  });

  return catalog.breedIds.filter(id => {
    const b = catalog.breedsById[id];
    if (!b) return false;
    if (f.groupIds.length > 0 && (!b.groupId || !f.groupIds.includes(b.groupId))) return false;
    if (f.sizeBands.length > 0 && (!b.sizeBand || !f.sizeBands.includes(b.sizeBand))) return false;
    if (f.coatLengths.length > 0 && !b.coatLengths.some(c => f.coatLengths.includes(c))) return false;
    if (f.hypoallergenic === 'yes' && !b.hypoallergenic) return false;
    if (f.hypoallergenic === 'no' && b.hypoallergenic) return false;
    for (const [trait, min] of mins) {
      const score = b.scores[trait];
      if (score === null || score < min) return false;
    }
    for (const token of tokens) {
      if (!b.searchText.includes(token)) return false;
    }
    return true;
  });
}

export type ListRow =
  | { kind: 'header'; key: string; title: string; count: number }
  | { kind: 'breed'; key: string; id: string };

const NO_GROUP = '__none__';

/** Flatten ids into header/breed rows grouped by breed group (sorted by group name). */
export function buildSections(catalog: Catalog, ids: string[]): ListRow[] {
  const buckets = new Map<string, string[]>();
  for (const id of ids) {
    const key = catalog.breedsById[id]?.groupId ?? NO_GROUP;
    const list = buckets.get(key);
    if (list) list.push(id);
    else buckets.set(key, [id]);
  }
  const titleOf = (key: string): string =>
    key === NO_GROUP ? 'Other' : (catalog.groupsById[key]?.name ?? 'Other');

  const keys = [...buckets.keys()].sort((a, b) => {
    if (a === NO_GROUP) return 1;
    if (b === NO_GROUP) return -1;
    return titleOf(a).localeCompare(titleOf(b));
  });

  const rows: ListRow[] = [];
  for (const key of keys) {
    const members = buckets.get(key) ?? [];
    rows.push({ kind: 'header', key: `h:${key}`, title: titleOf(key), count: members.length });
    for (const id of members) rows.push({ kind: 'breed', key: id, id });
  }
  return rows;
}
