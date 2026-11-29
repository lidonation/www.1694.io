import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import {
  mergeProfileMetadata,
  profileMetadataDocument,
  parseProfileMetadata,
} from '@/lib/profileMetadataMerge';
import { profileEditDefaults, profileEditContent } from '@/lib/profileEdit';
import {
  profileValuesFromMetadata,
  buildProfileDocument,
} from '@/lib/metadataProcessor';
import { PROFILE_LIMITS } from '../../../../backend/src/common/profile-limits';
const policy = {
  ...PROFILE_LIMITS,
  imageMimeTypes: [...PROFILE_LIMITS.imageMimeTypes],
  urlSchemes: [...PROFILE_LIMITS.urlSchemes],
};
const body = {
  givenName: { '@value': 'Ada', '@language': 'en' },
  bio: 'Biography',
  custom: 'kept',
  nested: { list: [null, false, 3, { x: 'text' }] },
  literal: { '@value': 'Value', '@type': 'https://example.org/T' },
  image: {
    contentUrl: 'https://example.org/a.png',
    sha256: 'abc',
    extra: { licence: 'CC' },
  },
  references: [
    {
      '@type': 'Identity',
      label: { '@value': 'Site' },
      uri: 'https://example.org',
      extra: 1,
    },
  ],
};
test('no-op Edit preserves all values and changes only a touched name, without mutating the source', () => {
  const values = profileValuesFromMetadata({ body });
  expect(values).toEqual(body);
  expect(
    profileEditContent(values, profileEditDefaults(values)).values,
  ).toEqual(body);
  const result = profileEditContent(values, {
    ...profileEditDefaults(values),
    profileName: 'Grace',
  });
  expect(result.values).toEqual({ ...body, givenName: 'Grace' });
  expect(body.givenName['@value']).toBe('Ada');
  expect(mergeProfileMetadata(body, { custom: null })).toEqual({
    ...body,
    custom: null,
  });
});
test('Review and export retain unknown body and envelope/context values exactly', async () => {
  const source = {
    '@context': { extension: 'https://example.org/' },
    body,
    extension: { preserved: true },
    authors: [],
  };
  const document = profileMetadataDocument(body, source);
  expect(document.body).toEqual(body);
  expect((await buildProfileDocument(body, source)).jsonld).toEqual(document);
  expect(document['@context']).toEqual(source['@context']);
});
test('parse errors name a line; schema errors name fields; whole-file byte limit includes extensions', () => {
  const invalid = parseProfileMetadata(
    '{\n"body": {\n "givenName":\n}',
    policy,
    0,
  );
  expect(invalid.document).toBeNull();
  expect(invalid.issues[0].line).toBeGreaterThan(1);
  const schema = parseProfileMetadata(
    JSON.stringify({ body: { givenName: 7 } }),
    policy,
    0,
  );
  expect(schema.issues.some((i) => i.field === 'body.givenName')).toBe(true);
  const oversized = parseProfileMetadata(
    JSON.stringify({
      body: { givenName: 'Ada', extension: '😀'.repeat(policy.metadataBytes) },
    }),
    policy,
    0,
  );
  expect(oversized.issues[0].message).toContain(String(policy.metadataBytes));
});
test('schema accepts wrapped text and unknown JSON but refuses invalid links, bio, network and signing fields with paths', () => {
  expect(
    parseProfileMetadata(JSON.stringify({ body }), policy, 0).issues,
  ).toEqual([]);
  for (const [key, value] of Object.entries({
    bio: 'a'.repeat(policy.bioCharacters + 1),
    email: 'bad',
    paymentAddress: 'addr_wrong',
    references: [{ label: 'Site', uri: 'javascript:alert(1)' }],
  })) {
    expect(
      parseProfileMetadata(
        JSON.stringify({ body: { ...body, [key]: value } }),
        policy,
        0,
      ).issues.some((i) => i.field.startsWith(`body.${key}`)),
    ).toBe(true);
  }
  const signed = parseProfileMetadata(
    JSON.stringify({ body: { ...body, nested: { signature: 'secret' } } }),
    policy,
    0,
  );
  expect(signed.issues.some((i) => i.field === 'body.nested.signature')).toBe(
    true,
  );
});

test('serialized bytes, not editor indentation, enforce the exact UTF-8 boundary', () => {
  const document = { body: { givenName: 'Ada' } };
  const bytes = new TextEncoder().encode(JSON.stringify(document)).byteLength;
  expect(
    parseProfileMetadata(
      JSON.stringify(document, null, 2),
      { ...policy, metadataBytes: bytes },
      0,
    ).document,
  ).toEqual(document);
  expect(
    parseProfileMetadata(
      JSON.stringify(document),
      { ...policy, metadataBytes: bytes - 1 },
      0,
    ).issues[0].message,
  ).toContain(`${bytes - 1}`);
});
test('reference removal/edit preserves each surviving reference extension and wrapped literal', () => {
  const original = {
    givenName: 'Ada',
    references: [
      { label: 'First', uri: 'https://example.org/1', extension: 'first' },
      {
        label: { '@value': 'Second' },
        uri: 'https://example.org/2',
        extension: 'second',
      },
    ],
  };
  const defaults = profileEditDefaults(original);
  const remaining = {
    ...defaults.references[1],
    uri: 'https://example.org/new',
  };
  expect(
    profileEditContent(original, { ...defaults, references: [remaining] })
      .values.references,
  ).toEqual([{ ...original.references[1], uri: remaining.uri }]);
});
test('bounded nested JSON variants round-trip through form, draft sanitation and export', async () => {
  const { profileDraftValues } = await import('@/lib/profileDraft');
  for (let seed = 0; seed < 24; seed++) {
    const values = {
      givenName: 'Ada',
      extension: {
        number: seed / 3,
        flag: seed % 2 === 0,
        values: [null, `text${seed}`, { '@value': `${seed}` }],
        '@context': { signature: 'https://example.org/signature' },
      },
    };
    const merged = profileEditContent(
      values,
      profileEditDefaults(values),
    ).values;
    expect(merged).toEqual(values);
    expect(profileDraftValues(merged)).toEqual(values);
    expect((await buildProfileDocument(merged)).jsonld.body).toEqual(values);
  }
});

test('a parsed no-op does not normalize an untouched name; raw-valid reference kinds remain form-valid', async () => {
  const { createProfileEditSchema } = await import('@/lib/profileEdit');
  const references = Array.from({ length: 14 }, (_, i) => ({
    '@type': i < 7 ? 'Identity' : 'Other',
    label: `Site ${i}`,
    uri: `https://example.org/${i}`,
  }));
  const values = { givenName: { '@value': ' Ada ' }, references };
  const parsed = createProfileEditSchema(policy, 0).parse(
    profileEditDefaults(values),
  );
  expect(
    profileEditContent(values, { ...profileEditDefaults(values), ...parsed })
      .values,
  ).toEqual(values);
});

test('links added in the form are typed CIP-100 references; existing links keep their type', () => {
  const values = profileValuesFromMetadata({ body });
  const defaults = profileEditDefaults(values);
  const { values: next } = profileEditContent(values, {
    ...defaults,
    references: [
      ...defaults.references,
      { label: 'New', uri: 'https://example.org/new' },
    ],
  });
  expect(next.references).toEqual([
    body.references[0],
    { '@type': 'Other', label: 'New', uri: 'https://example.org/new' },
  ]);
});

test('a source context gains term definitions for body fields it does not define, never changing existing ones', () => {
  const source = {
    '@context': {
      CIP119: 'https://example.org/cip119#',
      body: {
        '@id': 'CIP119:body',
        '@context': { givenName: 'https://example.org/custom-name' },
      },
    },
  };
  const document = profileMetadataDocument(
    { givenName: 'Ada', email: 'ada@example.org' },
    source,
  );
  expect(document['@context']).toEqual({
    CIP119: 'https://example.org/cip119#',
    body: {
      '@id': 'CIP119:body',
      '@context': {
        givenName: 'https://example.org/custom-name',
        email: 'CIP119:email',
      },
    },
  });
  expect(source['@context'].body['@context']).toEqual({
    givenName: 'https://example.org/custom-name',
  });
  const vocab = {
    '@context': { body: { '@context': { '@vocab': 'https://example.org/' } } },
  };
  expect(
    profileMetadataDocument({ email: 'a@example.org' }, vocab)['@context'],
  ).toEqual(vocab['@context']);
});
