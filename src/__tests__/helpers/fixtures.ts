/** Builds Dog API v2-shaped JSON:API resources. */
export function breedResource(
  id: string,
  name: string,
  over: Record<string, unknown> = {},
  groupId: string | null = 'g-herding',
) {
  return {
    id,
    type: 'breed',
    attributes: {
      name,
      description: `${name} description`,
      hypoallergenic: false,
      life: { min: 10, max: 14 },
      male_weight: { min: 25, max: 35 },
      female_weight: { min: 22, max: 30 },
      male_height: { min: 55, max: 62 },
      female_height: { min: 50, max: 58 },
      origin: { country: 'Germany', region: 'Bavaria', era: '1800s' },
      coat: { type: 'double', length: 'short', colors: ['black'] },
      traits: {
        energy: 4, barking: 3, drooling: 1, grooming: 2, shedding: 4, trainability: 5,
        good_with_dogs: 3, apartment_friendly: 2, good_with_children: 5, good_with_strangers: 2,
        exercise_minutes: 60, temperament: ['loyal', 'alert', 'smart', 'brave'],
      },
      other_names: [`${name} Alias`],
      recognized_by: ['AKC', 'FCI'],
      sources: [{ url: 'https://example.com', title: 'Example' }],
      images: [
        {
          id: `${id}-img1`,
          url: `https://img/${id}-1.jpg`,
          thumb: `https://img/${id}-1-thumb.webp`,
          medium: `https://img/${id}-1-medium.webp`,
          large: `https://img/${id}-1-large.webp`,
          attribution: { author: 'Jane', license: 'CC BY 4.0', license_url: 'https://cc', source: 'Wikimedia', source_url: 'https://wm' },
        },
      ],
      ...over,
    },
    relationships: groupId ? { group: { data: { id: groupId, type: 'group' } } } : {},
  };
}

export function pageBody(
  resources: unknown[],
  current: number,
  last: number,
  records = resources.length,
) {
  return { data: resources, meta: { pagination: { current, last, records, ...(current < last ? { next: current + 1 } : {}) } } };
}

export const groupsBody = {
  data: [
    { id: 'g-herding', type: 'group', attributes: { name: 'Herding' } },
    { id: 'g-toy', type: 'group', attributes: { name: 'Toy' } },
  ],
};
