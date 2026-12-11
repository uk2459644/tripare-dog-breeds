import { parseBreed, parseBreedsPage, parseGroups } from '../api/parse';
import { breedResource, groupsBody, pageBody } from './helpers/fixtures';

describe('parseBreed', () => {
  it('maps the full API record, including image attribution', () => {
    const b = parseBreed(breedResource('b1', 'Boxer'));
    expect(b).toMatchObject({
      id: 'b1',
      name: 'Boxer',
      groupId: 'g-herding',
      life: { min: 10, max: 14 },
      traits: { energy: 4, exercise_minutes: 60 },
      temperament: ['loyal', 'alert', 'smart', 'brave'],
      sizeBand: 'large',
      coatLengths: ['short'],
    });
    expect(b?.images[0]?.attribution).toEqual({
      author: 'Jane', license: 'CC BY 4.0', licenseUrl: 'https://cc', source: 'Wikimedia', sourceUrl: 'https://wm',
    });
  });

  it('tolerates missing/null fields instead of throwing', () => {
    const b = parseBreed({ id: 'x', attributes: { name: 'Mystery', traits: null, images: null, life: null } });
    expect(b).not.toBeNull();
    expect(b?.traits.energy).toBeNull();
    expect(b?.images).toEqual([]);
    expect(b?.groupId).toBeNull();
    expect(b?.sizeBand).toBeNull();
  });

  it('rejects records without id or name', () => {
    expect(parseBreed({ attributes: { name: 'No id' } })).toBeNull();
    expect(parseBreed({ id: '1', attributes: {} })).toBeNull();
    expect(parseBreed('nope')).toBeNull();
  });
});

describe('parseBreedsPage / parseGroups', () => {
  it('reads pagination and counts skipped records', () => {
    const body = pageBody([breedResource('a', 'A'), { bad: true }], 2, 6, 283);
    const page = parseBreedsPage(body, 2);
    expect(page.breeds).toHaveLength(1);
    expect(page.skipped).toBe(1);
    expect(page.pagination).toEqual({ current: 2, last: 6, records: 283 });
  });

  it('throws on a non-array data field', () => {
    expect(() => parseBreedsPage({ data: {} }, 1)).toThrow('not an array');
  });

  it('parses groups', () => {
    expect(parseGroups(groupsBody)).toEqual([
      { id: 'g-herding', name: 'Herding' },
      { id: 'g-toy', name: 'Toy' },
    ]);
  });
});
