import {
  type Breed,
  type BreedImage,
  type Group,
  type Range,
  TRAIT_KEYS,
  type Traits,
} from '../types/domain';
import { deriveCoatLengths, deriveSizeBand } from '../domain/derive';
import {
  asArray,
  asBoolean,
  asNumber,
  asString,
  asStringArray,
  get,
  isRecord,
} from './guards';

export interface Pagination {
  current: number;
  last: number;
  records: number | null;
}

export interface BreedsPage {
  breeds: Breed[];
  pagination: Pagination;
  /** Records that were present but unusable (missing id/name). Surfaced, not hidden. */
  skipped: number;
}

export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ParseError';
  }
}

function parseRange(v: unknown): Range | null {
  const min = asNumber(get(v, 'min'));
  const max = asNumber(get(v, 'max'));
  if (min === null && max === null) return null;
  return { min: min ?? (max as number), max: max ?? (min as number) };
}

function parseTraits(v: unknown): Traits {
  const traits = { exercise_minutes: asNumber(get(v, 'exercise_minutes')) } as Traits;
  for (const key of TRAIT_KEYS) {
    traits[key] = asNumber(get(v, key));
  }
  return traits;
}

function parseImage(v: unknown): BreedImage | null {
  const id = asString(get(v, 'id'));
  const thumb = asString(get(v, 'thumb'));
  const medium = asString(get(v, 'medium')) ?? thumb;
  const large = asString(get(v, 'large')) ?? medium;
  if (!id || !thumb || !medium || !large) return null;
  const a = get(v, 'attribution');
  return {
    id,
    url: asString(get(v, 'url')),
    thumb,
    medium,
    large,
    attribution: {
      author: asString(get(a, 'author')),
      license: asString(get(a, 'license')),
      licenseUrl: asString(get(a, 'license_url')),
      source: asString(get(a, 'source')),
      sourceUrl: asString(get(a, 'source_url')),
    },
  };
}

/** Returns null for records we cannot use at all (no id / no name). */
export function parseBreed(resource: unknown): Breed | null {
  if (!isRecord(resource)) return null;
  const id = asString(resource.id);
  const a = resource.attributes;
  const name = asString(get(a, 'name'));
  if (!id || !name) return null;

  const coat = {
    type: asString(get(get(a, 'coat'), 'type')),
    length: asString(get(get(a, 'coat'), 'length')),
    colors: asStringArray(get(get(a, 'coat'), 'colors')),
  };
  const origin = get(a, 'origin');
  const base = {
    maleWeight: parseRange(get(a, 'male_weight')),
    femaleWeight: parseRange(get(a, 'female_weight')),
    maleHeight: parseRange(get(a, 'male_height')),
    femaleHeight: parseRange(get(a, 'female_height')),
  };
  const traitsRaw = get(a, 'traits');
  const groupData = get(get(get(resource, 'relationships'), 'group'), 'data');

  return {
    id,
    name,
    description: asString(get(a, 'description')) ?? '',
    groupId: asString(get(groupData, 'id')),
    hypoallergenic: asBoolean(get(a, 'hypoallergenic')),
    life: parseRange(get(a, 'life')),
    ...base,
    origin: {
      country: asString(get(origin, 'country')),
      region: asString(get(origin, 'region')),
      era: asString(get(origin, 'era')),
    },
    coat,
    traits: parseTraits(traitsRaw),
    temperament: asStringArray(get(traitsRaw, 'temperament')),
    otherNames: asStringArray(get(a, 'other_names')),
    recognizedBy: asStringArray(get(a, 'recognized_by')),
    sources: asArray(get(a, 'sources')).flatMap(s => {
      const url = asString(get(s, 'url'));
      return url ? [{ url, title: asString(get(s, 'title')) }] : [];
    }),
    images: asArray(get(a, 'images')).flatMap(i => {
      const img = parseImage(i);
      return img ? [img] : [];
    }),
    sizeBand: deriveSizeBand(base),
    coatLengths: deriveCoatLengths(coat),
  };
}

function parsePagination(body: unknown, requestedPage: number): Pagination {
  const p = get(get(body, 'meta'), 'pagination');
  const current = asNumber(get(p, 'current')) ?? requestedPage;
  return {
    current,
    // A missing `last` means "single page"; never guess more pages than we were told about.
    last: asNumber(get(p, 'last')) ?? current,
    records: asNumber(get(p, 'records')),
  };
}

export function parseBreedsPage(body: unknown, requestedPage: number): BreedsPage {
  const data = get(body, 'data');
  if (!Array.isArray(data)) {
    throw new ParseError('Unexpected response: "data" is not an array');
  }
  const breeds: Breed[] = [];
  let skipped = 0;
  for (const resource of data) {
    const breed = parseBreed(resource);
    if (breed) breeds.push(breed);
    else skipped += 1;
  }
  return { breeds, pagination: parsePagination(body, requestedPage), skipped };
}

export function parseSingleBreed(body: unknown): Breed {
  const breed = parseBreed(get(body, 'data'));
  if (!breed) throw new ParseError('Unexpected response: breed record is invalid');
  return breed;
}

export function parseGroups(body: unknown): Group[] {
  const data = get(body, 'data');
  if (!Array.isArray(data)) {
    throw new ParseError('Unexpected response: "data" is not an array');
  }
  return data.flatMap(g => {
    const id = asString(get(g, 'id'));
    const name = asString(get(get(g, 'attributes'), 'name'));
    return id && name ? [{ id, name }] : [];
  });
}
