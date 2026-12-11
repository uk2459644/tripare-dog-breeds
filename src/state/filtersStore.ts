import { create } from 'zustand';
import {
  type BreedFilters,
  type CoatLength,
  EMPTY_FILTERS,
  type HypoallergenicFilter,
  type SizeBand,
  type ThresholdTrait,
} from '../types/domain';

interface FiltersActions {
  setQuery: (q: string) => void;
  toggleGroup: (id: string) => void;
  toggleSize: (s: SizeBand) => void;
  toggleCoat: (c: CoatLength) => void;
  setHypoallergenic: (v: HypoallergenicFilter) => void;
  setTraitMin: (trait: ThresholdTrait, min: number) => void;
  reset: () => void;
}

const toggle = <T,>(list: T[], v: T): T[] =>
  list.includes(v) ? list.filter(x => x !== v) : [...list, v];

/** Client (UI) state only. Server state lives in TanStack Query / SQLite. */
export const useFiltersStore = create<BreedFilters & FiltersActions>(set => ({
  ...EMPTY_FILTERS,
  setQuery: query => set({ query }),
  toggleGroup: id => set(s => ({ groupIds: toggle(s.groupIds, id) })),
  toggleSize: v => set(s => ({ sizeBands: toggle(s.sizeBands, v) })),
  toggleCoat: v => set(s => ({ coatLengths: toggle(s.coatLengths, v) })),
  setHypoallergenic: hypoallergenic => set({ hypoallergenic }),
  setTraitMin: (trait, min) =>
    set(s => {
      const next = { ...s.traitMins };
      if (min <= 0) delete next[trait];
      else next[trait] = min;
      return { traitMins: next };
    }),
  // Keeps the search text: "Clear filters" shouldn't wipe what the user typed.
  reset: () =>
    set(s => ({ ...EMPTY_FILTERS, query: s.query })),
}));
