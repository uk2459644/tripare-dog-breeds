import type {
  Breed,
  BreedListItem,
  CoatLength,
  Range,
  SizeBand,
} from '../types/domain';

/**
 * Size-band rules (kg of the male/female weight midpoint average; falls back to
 * height in cm when a breed has no weight data).
 *   small  < 11 kg  | < 35 cm
 *   medium < 25 kg  | < 50 cm
 *   large  < 45 kg  | < 65 cm
 *   giant  otherwise
 */
export const SIZE_RULES = {
  weightKg: [11, 25, 45],
  heightCm: [35, 50, 65],
} as const;

const mid = (r: Range | null): number | null =>
  r ? (r.min + r.max) / 2 : null;

function average(values: Array<number | null>): number | null {
  const present = values.filter((v): v is number => v !== null);
  if (present.length === 0) {
    return null;
  }
  return present.reduce((a, b) => a + b, 0) / present.length;
}

function bucket(value: number, cuts: readonly [number, number, number]): SizeBand {
  if (value < cuts[0]) return 'small';
  if (value < cuts[1]) return 'medium';
  if (value < cuts[2]) return 'large';
  return 'giant';
}

export function deriveSizeBand(
  b: Pick<Breed, 'maleWeight' | 'femaleWeight' | 'maleHeight' | 'femaleHeight'>,
): SizeBand | null {
  const weight = average([mid(b.maleWeight), mid(b.femaleWeight)]);
  if (weight !== null) {
    return bucket(weight, SIZE_RULES.weightKg);
  }
  const height = average([mid(b.maleHeight), mid(b.femaleHeight)]);
  return height === null ? null : bucket(height, SIZE_RULES.heightCm);
}

/**
 * Coat strings are free text ("short to medium", "wire", "Long"). A breed can
 * legitimately match several buckets, so we return every bucket mentioned.
 */
export function deriveCoatLengths(
  coat: Pick<Breed['coat'], 'length' | 'type'>,
): CoatLength[] {
  const text = `${coat.length ?? ''} ${coat.type ?? ''}`.toLowerCase();
  const found: CoatLength[] = [];
  if (/wire|wiry|broken/.test(text)) found.push('wire');
  if (/short/.test(text)) found.push('short');
  if (/medium|moderate/.test(text)) found.push('medium');
  if (/long/.test(text)) found.push('long');
  return found;
}

export function foldText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

const rangeLabel = (r: Range | null, unit: string): string | null =>
  r ? (r.min === r.max ? `${r.min} ${unit}` : `${r.min}–${r.max} ${unit}`) : null;

function union(a: Range | null, b: Range | null): Range | null {
  if (!a) return b;
  if (!b) return a;
  return { min: Math.min(a.min, b.min), max: Math.max(a.max, b.max) };
}

export function toListItem(b: Breed): BreedListItem {
  const first = b.images[0];
  const originParts = [b.origin.country, b.origin.era].filter(
    (p): p is string => !!p,
  );
  return {
    id: b.id,
    name: b.name,
    groupId: b.groupId,
    thumbUrl: first ? first.thumb : null,
    sizeBand: b.sizeBand,
    coatLengths: b.coatLengths,
    hypoallergenic: b.hypoallergenic,
    originLabel: originParts.join(' · '),
    lifeLabel: rangeLabel(b.life, 'yrs'),
    weightLabel: rangeLabel(union(b.maleWeight, b.femaleWeight), 'kg'),
    temperamentPreview: b.temperament.slice(0, 3),
    scores: {
      energy: b.traits.energy,
      trainability: b.traits.trainability,
      apartment_friendly: b.traits.apartment_friendly,
      good_with_children: b.traits.good_with_children,
      good_with_dogs: b.traits.good_with_dogs,
      good_with_strangers: b.traits.good_with_strangers,
    },
    searchText: foldText([b.name, ...b.otherNames].join('|')),
  };
}

export { rangeLabel, union as unionRange };
