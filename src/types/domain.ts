/** Domain model. Everything the UI and the database talk about lives here. */

export interface Range {
  min: number;
  max: number;
}

export interface ImageAttribution {
  author: string | null;
  license: string | null;
  licenseUrl: string | null;
  source: string | null;
  sourceUrl: string | null;
}

export interface BreedImage {
  id: string;
  /** Original file; never cached (can be several MB). */
  url: string | null;
  /** 200x200 WebP square crop. */
  thumb: string;
  /** WebP, longest side 600px. */
  medium: string;
  /** WebP, longest side 1200px. */
  large: string;
  attribution: ImageAttribution;
}

export type ImageVariant = 'thumb' | 'medium' | 'large';

export interface Origin {
  country: string | null;
  region: string | null;
  era: string | null;
}

export interface Coat {
  type: string | null;
  length: string | null;
  colors: string[];
}

export const TRAIT_KEYS = [
  'energy',
  'barking',
  'drooling',
  'grooming',
  'shedding',
  'trainability',
  'good_with_dogs',
  'apartment_friendly',
  'good_with_children',
  'good_with_strangers',
] as const;

export type TraitKey = (typeof TRAIT_KEYS)[number];

/** 10 scored traits (1-5) + exercise_minutes = the brief's "11 numeric traits". */
export type Traits = Record<TraitKey, number | null> & {
  exercise_minutes: number | null;
};

export interface SourceRef {
  url: string;
  title: string | null;
}

export type SizeBand = 'small' | 'medium' | 'large' | 'giant';
export const SIZE_BANDS: readonly SizeBand[] = ['small', 'medium', 'large', 'giant'];

export type CoatLength = 'short' | 'medium' | 'long' | 'wire';
export const COAT_LENGTHS: readonly CoatLength[] = ['short', 'medium', 'long', 'wire'];

/** Full breed record, as stored in `breeds.detail_json`. */
export interface Breed {
  id: string;
  name: string;
  description: string;
  groupId: string | null;
  hypoallergenic: boolean;
  life: Range | null;
  maleWeight: Range | null;
  femaleWeight: Range | null;
  maleHeight: Range | null;
  femaleHeight: Range | null;
  origin: Origin;
  coat: Coat;
  traits: Traits;
  temperament: string[];
  otherNames: string[];
  recognizedBy: string[];
  sources: SourceRef[];
  images: BreedImage[];
  /** Derived once at ingest time (never during render). */
  sizeBand: SizeBand | null;
  coatLengths: CoatLength[];
}

export interface Group {
  id: string;
  name: string;
}

/**
 * Slim projection used by the list. The full `Breed` (9 images with 4 URLs and
 * attribution each, sources, colours, description...) is *not* needed to draw a
 * row, so rows never receive it. See docs/DECISIONS.md, "Heavy rows".
 */
export interface BreedListItem {
  id: string;
  name: string;
  groupId: string | null;
  thumbUrl: string | null;
  sizeBand: SizeBand | null;
  coatLengths: CoatLength[];
  hypoallergenic: boolean;
  /** Pre-formatted strings so a row render is string concatenation free. */
  originLabel: string;
  lifeLabel: string | null;
  weightLabel: string | null;
  temperamentPreview: string[];
  /** Scores used by the trait-threshold filter and the row's mini meters. */
  scores: Pick<
    Traits,
    | 'energy'
    | 'trainability'
    | 'apartment_friendly'
    | 'good_with_children'
    | 'good_with_dogs'
    | 'good_with_strangers'
  >;
  /** Lower-cased, diacritic-free "name|other names" haystack for search. */
  searchText: string;
}

export type ThresholdTrait =
  | 'good_with_children'
  | 'good_with_dogs'
  | 'good_with_strangers'
  | 'trainability'
  | 'apartment_friendly';

export const THRESHOLD_TRAITS: readonly ThresholdTrait[] = [
  'good_with_children',
  'good_with_dogs',
  'good_with_strangers',
  'trainability',
  'apartment_friendly',
];

export type HypoallergenicFilter = 'any' | 'yes' | 'no';

export interface BreedFilters {
  query: string;
  groupIds: string[];
  sizeBands: SizeBand[];
  coatLengths: CoatLength[];
  hypoallergenic: HypoallergenicFilter;
  /** Minimum score (1-5) per trait; absent = no constraint. */
  traitMins: Partial<Record<ThresholdTrait, number>>;
}

export const EMPTY_FILTERS: BreedFilters = {
  query: '',
  groupIds: [],
  sizeBands: [],
  coatLengths: [],
  hypoallergenic: 'any',
  traitMins: {},
};

/** Normalised (id-keyed) catalog: the shape the whole UI reads from. */
export interface Catalog {
  breedsById: Record<string, BreedListItem>;
  breedIds: string[];
  groupsById: Record<string, Group>;
  groupIds: string[];
}

export const EMPTY_CATALOG: Catalog = {
  breedsById: {},
  breedIds: [],
  groupsById: {},
  groupIds: [],
};
