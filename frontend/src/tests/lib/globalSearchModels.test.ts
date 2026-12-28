import { expect, test } from 'vitest';
import { searchers } from '@/lib/globalSearch';
import { groupsWithoutResults, searchModels } from '@/lib/globalSearchModels';

test('the light model list matches the searches it stands in for', () => {
  expect(searchModels.map(({ kind }) => kind)).toEqual(
    searchers.map(({ kind }) => kind),
  );
  expect(
    groupsWithoutResults('a b', 'error').map(({ moreHref }) => moreHref),
  ).toEqual(searchers.map(({ moreHref }) => moreHref('a b')));
});
