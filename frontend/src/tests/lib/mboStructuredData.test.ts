import { expect, test } from 'vitest';
import { mboGroupSubject } from '@/lib/mboStructuredData';
import type { MboGroupDetail } from '@/lib/mboGroupDetail';
import { pageGraph } from '@/lib/webpageStructuredData';
import { detail, recipientDetail } from '../components/mboDetailFixtures';

/** The group's node as its page publishes it. */
function published(identity: MboGroupDetail['identity']) {
  const graph = pageGraph({
    locale: 'en',
    path: `/cardano-mbos-groups/${identity.slug}`,
    indexable: true,
    name: identity.name,
    inLanguage: 'en',
    mainEntity: mboGroupSubject(identity),
  });
  return graph?.['@graph'][1];
}

test('a standalone group is described with its logo and official site', () => {
  expect(published(detail('intersect').identity)).toStrictEqual({
    '@type': 'Organization',
    '@id': 'https://www.1694.io/cardano-mbos-groups/intersect#group',
    name: 'Intersect',
    description: expect.stringMatching(/\S/),
    logo: {
      '@type': 'ImageObject',
      url: 'https://www.1694.io/images/funding-groups/intersect-0.png',
    },
    url: 'https://intersectmbo.org/',
  });
});

test('a standalone group without a logo leaves the field out', () => {
  // toStrictEqual tells an omitted field from an empty one.
  expect(published(recipientDetail().identity)).toStrictEqual({
    '@type': 'Organization',
    '@id': 'https://www.1694.io/cardano-mbos-groups/test-cooperative#group',
    name: 'Test Cooperative',
    description: 'A fictional team used only in tests.',
    url: 'https://coop.example.org/',
  });
});
