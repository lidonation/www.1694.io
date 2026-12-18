import { bech32 } from 'bech32';
import { expect, test } from 'vitest';
import { noteAuthorFromDRep } from '@/lib/noteAuthor';
import type { SingleDRep } from '../../types/api';
const id = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 1)), 200);
const other = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 2)), 200);
test('detail binds the route credential to a valid public numeric author ID, never a response name', () => {
  const drep = { view: id, drep_id: 7, drep_name: 'Ada' } as SingleDRep;
  expect(noteAuthorFromDRep(id, drep)).toMatchObject({
    id,
    profileId: 7,
    name: 'Ada',
  });
  for (const value of [undefined, 0, -1, 2147483648, '7'])
    expect(
      noteAuthorFromDRep(id, { ...drep, drep_id: value } as SingleDRep),
    ).toBeNull();
  expect(noteAuthorFromDRep(other, drep)).toBeNull();
  expect(noteAuthorFromDRep('not-a-drep', drep)).toBeNull();
});
test('author pictures load through the API media proxy, never the DRep-chosen host', () => {
  const picture = (contentUrl: unknown) =>
    noteAuthorFromDRep(id, {
      view: id,
      drep_id: 7,
      metadata: { json_metadata: { body: { image: { contentUrl } } } },
    } as unknown as SingleDRep)?.image;
  for (const value of [
    'https://tracker.example/me.png',
    { '@value': 'https://tracker.example/me.png' },
  ])
    expect(picture(value)).toMatch(
      /\/dreps\/media\?assetUrl=https%3A%2F%2Ftracker\.example%2Fme\.png$/,
    );
  expect(picture('ipfs://bafyexample')).toMatch(
    /\/dreps\/media\?assetUrl=ipfs%3A%2F%2Fbafyexample$/,
  );
  expect(picture(undefined)).toBeUndefined();
});

test('marks only a name published on the validated DRep as a published name', () => {
  const base = { view: id, drep_id: 7 } as SingleDRep;
  expect(noteAuthorFromDRep(id, base)?.publishedName).toBeNull();
  expect(
    noteAuthorFromDRep(id, { ...base, drep_name: ' Ada ' })?.publishedName,
  ).toBe('Ada');
  expect(noteAuthorFromDRep(other, { ...base, drep_name: 'Ada' })).toBeNull();
});
