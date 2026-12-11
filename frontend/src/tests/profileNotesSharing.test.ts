import { expect, test } from 'vitest';
import { readNotesSharing, notesSharingQuery } from '@/lib/profileNotesSharing';

test('the URL defaults to all, accepts none and normalizes duplicates/unknown values', () => {
  expect(readNotesSharing(new URLSearchParams())).toEqual([
    'everyone',
    'delegators',
    'myself',
  ]);
  expect(readNotesSharing(new URLSearchParams('sharing='))).toEqual([]);
  expect(
    readNotesSharing(
      new URLSearchParams('sharing=myself&sharing=unknown&sharing=myself'),
    ),
  ).toEqual(['myself']);
  expect(notesSharingQuery(['delegators', 'everyone'])).toBe(
    'sharing=everyone&sharing=delegators',
  );
  expect(notesSharingQuery([])).toBe('sharing=');
});
