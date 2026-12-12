import { expect, test } from 'vitest';
import {
  entityDirectoryPath,
  entityPath,
  entityPageFrame,
  entityRoutePages,
  isEntitySlug,
} from '@/lib/entityRoutes';

const entity = { slug: 'kijani-labs', name: 'Kijani Labs' };
test('directory has its title and breadcrumb', () => {
  expect(entityPageFrame().metadata.title).toEqual({
    absolute: 'Cardano Entities · 1694.io',
  });
  expect(entityPageFrame().breadcrumbs).toEqual([
    { label: 'Home', href: '/' },
    { label: 'Cardano Entities' },
  ]);
});
test.each(entityRoutePages)(
  '%s has the stable address, title and privacy contract',
  (page) => {
    const frame = entityPageFrame(entity, page);
    expect(entityPath(entity.slug, page)).toBe(
      `${entityDirectoryPath}/kijani-labs${page === 'profile' ? '' : `/${page}`}`,
    );
    const titles = {
      profile: 'Kijani Labs · Cardano Entities · 1694.io',
      record: 'Record · Kijani Labs · Cardano Entities · 1694.io',
      edit: 'Edit details · Kijani Labs · Cardano Entities · 1694.io',
      wallets: 'Linked wallets · Kijani Labs · Cardano Entities · 1694.io',
      claim: 'Claim · Kijani Labs · Cardano Entities · 1694.io',
      dispute: 'Raise a dispute · Kijani Labs · Cardano Entities · 1694.io',
    };
    expect(frame.metadata.title).toEqual({ absolute: titles[page] });
    expect(frame.metadata.robots).toEqual({
      index: ['profile', 'record'].includes(page),
      follow: true,
    });
    expect(frame.breadcrumbs.slice(0, 2)).toEqual([
      { label: 'Home', href: '/' },
      { label: 'Cardano Entities', href: entityDirectoryPath },
    ]);
    const finalLabel = { claim: 'Claim', dispute: 'Raise a dispute' };
    expect(frame.breadcrumbs.at(-1)?.label).toBe(
      page === 'claim' || page === 'dispute' ? finalLabel[page] : entity.name,
    );
  },
);
test.each([
  '../escape',
  'Uppercase',
  'a/b',
  '',
  'a%2fb',
  '-leading',
  'trailing-',
])('rejects unsafe slug %s', (slug) => {
  expect(isEntitySlug(slug)).toBe(false);
  expect(() => entityPath(slug)).toThrow('Invalid entity slug');
});
test('claim and dispute trails link back to the profile; other pages end on the entity', () => {
  expect(entityPageFrame(entity, 'claim').breadcrumbs).toEqual([
    { label: 'Home', href: '/' },
    { label: 'Cardano Entities', href: entityDirectoryPath },
    { label: 'Kijani Labs', href: `${entityDirectoryPath}/kijani-labs` },
    { label: 'Claim' },
  ]);
  expect(entityPageFrame(entity, 'wallets').breadcrumbs).toEqual([
    { label: 'Home', href: '/' },
    { label: 'Cardano Entities', href: entityDirectoryPath },
    { label: 'Kijani Labs' },
  ]);
});
