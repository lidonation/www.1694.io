import { expect, test } from 'vitest';
import {
  entityDirectoryPath,
  entityPath,
  entityPageFrame,
  entityRoutePages,
  isEntitySlug,
} from '@/lib/entityRoutes';

const entity = { slug: 'kijani-labs', name: 'Kijani Labs' };
test('directory has its title', () => {
  expect(entityPageFrame().metadata.title).toEqual({
    absolute: 'Cardano Entities · 1694.io',
  });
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
      'body-of-work': 'Body of work · Kijani Labs · Cardano Entities · 1694.io',
      record: 'Record · Kijani Labs · Cardano Entities · 1694.io',
      edit: 'Edit details · Kijani Labs · Cardano Entities · 1694.io',
      wallets: 'Linked wallets · Kijani Labs · Cardano Entities · 1694.io',
      claim: 'Claim · Kijani Labs · Cardano Entities · 1694.io',
      dispute: 'Raise a dispute · Kijani Labs · Cardano Entities · 1694.io',
    };
    expect(frame.metadata.title).toEqual({ absolute: titles[page] });
    expect(frame.metadata.robots).toEqual({
      index: ['profile', 'body-of-work', 'record'].includes(page),
      follow: true,
    });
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
