import { toListItem } from '../domain/derive';
import { buildSections, countActiveFilters, filterBreedIds } from '../domain/filters';
import { parseBreed } from '../api/parse';
import { EMPTY_FILTERS, type Breed, type Catalog } from '../types/domain';
import { breedResource } from './helpers/fixtures';

function catalogOf(breeds: Breed[], groups: Array<[string, string]>): Catalog {
  const items = breeds.map(toListItem);
  return {
    breedsById: Object.fromEntries(items.map(i => [i.id, i])),
    breedIds: items.map(i => i.id),
    groupsById: Object.fromEntries(groups.map(([id, name]) => [id, { id, name }])),
    groupIds: groups.map(g => g[0]),
  };
}
const mk = (id: string, name: string, over: Record<string, unknown>, g: string | null) =>
  parseBreed(breedResource(id, name, over, g)) as Breed;

const catalog = catalogOf(
  [
    mk('1', 'Alpha Hound', { hypoallergenic: false }, 'g-hound'),
    mk('2', 'Beta Poodle', { hypoallergenic: true, male_weight: { min: 2, max: 4 }, female_weight: { min: 2, max: 4 }, other_names: ['Pudel'], coat: { type: 'curly', length: 'long', colors: [] } }, 'g-toy'),
    mk('3', 'Gamma Terrier', { coat: { type: 'wire', length: 'short', colors: [] }, traits: { good_with_children: 2, good_with_dogs: 5, good_with_strangers: 3, temperament: [] } }, 'g-toy'),
    mk('4', 'Delta Mutt', {}, null),
  ],
  [['g-hound', 'Hound'], ['g-toy', 'Toy']],
);
const run = (over: Partial<typeof EMPTY_FILTERS>) => filterBreedIds(catalog, { ...EMPTY_FILTERS, ...over });

describe('filterBreedIds', () => {
  it('returns everything with no filters', () => expect(run({})).toEqual(['1', '2', '3', '4']));
  it('searches names and other_names, accent/case-insensitive, all tokens', () => {
    expect(run({ query: 'POODLE' })).toEqual(['2']);
    expect(run({ query: 'pudel' })).toEqual(['2']);
    expect(run({ query: 'beta pood' })).toEqual(['2']);
    expect(run({ query: 'beta hound' })).toEqual([]);
  });
  it('multi-select group is OR within the facet', () => {
    expect(run({ groupIds: ['g-hound', 'g-toy'] })).toEqual(['1', '2', '3']);
  });
  it('size, coat and hypoallergenic combine with AND', () => {
    expect(run({ sizeBands: ['small'] })).toEqual(['2']);
    expect(run({ coatLengths: ['wire'] })).toEqual(['3']);
    expect(run({ hypoallergenic: 'yes' })).toEqual(['2']);
    expect(run({ hypoallergenic: 'no', groupIds: ['g-toy'] })).toEqual(['3']);
  });
  it('trait threshold excludes lower and unknown scores', () => {
    expect(run({ traitMins: { good_with_children: 4 } })).toEqual(['1', '2', '4']);
    expect(run({ traitMins: { good_with_dogs: 5 } })).toEqual(['3']);
  });
});

describe('buildSections', () => {
  it('groups by group name with headers, "Other" last', () => {
    const rows = buildSections(catalog, ['1', '2', '3', '4']);
    expect(rows.map(r => (r.kind === 'header' ? `# ${r.title} (${r.count})` : r.key))).toEqual([
      '# Hound (1)', '1', '# Toy (2)', '2', '3', '# Other (1)', '4',
    ]);
  });
  it('omits empty groups', () => {
    expect(buildSections(catalog, ['2']).filter(r => r.kind === 'header')).toHaveLength(1);
  });
});

describe('countActiveFilters', () => {
  it('counts each active facet value but not the search text', () => {
    expect(countActiveFilters(EMPTY_FILTERS)).toBe(0);
    expect(
      countActiveFilters({ ...EMPTY_FILTERS, query: 'x', groupIds: ['a', 'b'], hypoallergenic: 'yes', traitMins: { trainability: 3 } }),
    ).toBe(4);
  });
});
