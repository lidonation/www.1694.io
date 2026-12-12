import { expect, test } from 'vitest';
import { sourceLanguage } from '@/lib/sourceLanguage';
import { profileNameLanguage } from '@/lib/profileIdentity';
import type { SingleDRep } from '../../../types/api';

test.each([
  null,
  undefined,
  '',
  '日本語',
  {},
  { '@language': 'bad_tag' },
  { '@language': 42 },
])('unknown source %j never inherits or guesses the UI language', (value) => {
  expect(sourceLanguage(value)).toBe('');
});
test('declared source tags are canonical, independent of the six UI locales', () => {
  expect(sourceLanguage({ '@language': 'pt-br' })).toBe('pt-BR');
  expect(sourceLanguage({ '@language': 'sw' })).toBe('sw');
});
test('name language follows the same nonempty source precedence as the displayed name', () => {
  const drep = {
    drep_name: 'Fallback',
    metadata: {
      json_metadata: {
        body: {
          givenName: '  ',
          dRepName: { '@value': '山田', '@language': 'ja' },
        },
      },
    },
  } as SingleDRep;
  expect(profileNameLanguage(drep)).toBe('ja');
  drep.metadata!.json_metadata!.body.givenName = 'Amina';
  expect(profileNameLanguage(drep)).toBe('');
});
test('interface-supplied names carry no source language', () => {
  expect(
    profileNameLanguage({ view: 'drep_always_abstain' } as SingleDRep),
  ).toBe(undefined);
  expect(
    profileNameLanguage({
      view: 'drep_always_no_confidence',
      drep_name: 'Authored',
    } as SingleDRep),
  ).toBe(undefined);
  expect(profileNameLanguage({ view: 'drep1unnamed' } as SingleDRep)).toBe(
    undefined,
  );
});
