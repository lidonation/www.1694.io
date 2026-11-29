import { expect, test } from 'vitest';
import { bech32 } from 'bech32';
import {
  createProfileEditSchema,
  profileEditDefaults,
  profileEditContent,
} from '@/lib/profileEdit';
import { PROFILE_LIMITS } from '../../../../backend/src/common/profile-limits';
const policy = {
  ...PROFILE_LIMITS,
  imageMimeTypes: [...PROFILE_LIMITS.imageMimeTypes],
  urlSchemes: [...PROFILE_LIMITS.urlSchemes],
};
const valid = { profileName: ' Alice ', references: [] };
const parse = (values: object) =>
  createProfileEditSchema(policy, 0).safeParse({ ...valid, ...values });
const addr = (network: number, kind = 6) =>
  bech32.encode(
    network ? 'addr' : 'addr_test',
    bech32.toWords([kind * 16 + network, ...Array(28).fill(1)]),
    1023,
  );

test('trims and requires name; optional values stay empty without a wallet fallback', () => {
  expect(parse({}).data?.profileName).toBe('Alice');
  expect(parse({ profileName: '   ' }).success).toBe(false);
  expect(profileEditDefaults({ givenName: 'Published' }).paymentAddress).toBe(
    '',
  );
  expect(parse({ profileEmail: '', paymentAddress: '' }).success).toBe(true);
});
test('uses shared UTF-16 text/link boundaries without truncating values', () => {
  for (const [key, max] of [
    ['profileName', policy.nameCharacters],
    ['objectives', policy.statementCharacters],
    ['motivations', policy.statementCharacters],
    ['qualifications', policy.statementCharacters],
  ] as const) {
    expect(parse({ [key]: 'a'.repeat(max) }).success).toBe(true);
    expect(parse({ [key]: 'a'.repeat(max + 1) }).success).toBe(false);
  }
  expect(parse({ profileName: '😀'.repeat(40) }).success).toBe(true);
  expect(parse({ profileName: '😀'.repeat(41) }).success).toBe(false);
  expect(parse({ profileEmail: 'bad' }).success).toBe(false);
});
test('accepts only a well-formed payment address on this network', () => {
  expect(parse({ paymentAddress: addr(0) }).success).toBe(true);
  for (const value of [addr(1), 'not-an-address', addr(0, 14)])
    expect(parse({ paymentAddress: value }).success).toBe(false);
  expect(
    createProfileEditSchema(policy, NaN).safeParse({
      ...valid,
      paymentAddress: addr(0),
    }).success,
  ).toBe(false);
});
test('keeps duplicate links; validates schemes, labels, counts and URL length', () => {
  const link = { label: 'Same label', uri: 'https://example.org' };
  expect(parse({ references: [link, link] }).data?.references).toHaveLength(2);
  for (const uri of [
    'http://example.org',
    'javascript:alert(1)',
    'https://u:p@example.org',
    '/relative',
    'https:example.org',
  ])
    expect(parse({ references: [{ ...link, uri }] }).success).toBe(false);
  expect(
    parse({
      references: [{ label: 'a'.repeat(80), uri: 'ipfs://bafyexample/file' }],
    }).success,
  ).toBe(true);
  expect(
    parse({ references: [{ ...link, label: 'a'.repeat(81) }] }).success,
  ).toBe(false);
  expect(parse({ references: Array(7).fill(link) }).success).toBe(true);
  expect(parse({ references: Array(8).fill(link) }).success).toBe(false);
  expect(
    parse({
      references: [
        {
          ...link,
          uri: 'https://example.org/' + 'a'.repeat(policy.linkUrlCharacters),
        },
      ],
    }).success,
  ).toBe(false);
});
test('rejects wrong-type/oversize pictures but accepts the shared boundary', () => {
  expect(
    parse({
      profileUrl: new File([new Uint8Array(policy.imageBytes)], 'p.png', {
        type: 'image/png',
      }),
    }).success,
  ).toBe(true);
  expect(
    parse({
      profileUrl: new File([new Uint8Array(policy.imageBytes + 1)], 'p.png', {
        type: 'image/png',
      }),
    }).success,
  ).toBe(false);
  expect(
    parse({ profileUrl: new File(['GIF89a'], 'p.gif', { type: 'image/gif' }) })
      .success,
  ).toBe(false);
});
test('a single draft keeps references, optional metadata, and its local image', () => {
  const image = new File(['picture'], 'p.png', { type: 'image/png' });
  const base = {
    givenName: 'Published',
    bio: 'Kept bio',
    custom: { extension: true },
  };
  const values = {
    ...profileEditDefaults(base),
    profileName: 'New name',
    references: [{ label: 'A', uri: 'https://example.org' }],
    profileUrl: image,
  };
  const result = profileEditContent(base, values);
  expect(result.values).toMatchObject({
    givenName: 'New name',
    bio: 'Kept bio',
    custom: { extension: true },
    references: values.references,
  });
  expect(result.image).toBe(image);
  expect(result.values).not.toHaveProperty('paymentAddress');
});

test('Edit leaves bio and other advanced metadata untouched, including historical over-limit bio', () => {
  const base = {
    givenName: 'Published',
    bio: 'a'.repeat(policy.bioCharacters + 1),
    custom: 'kept',
  };
  const data = createProfileEditSchema(policy, 0).parse(
    profileEditDefaults(base),
  );
  expect(
    profileEditContent(base, { ...profileEditDefaults(base), ...data }).values
      .bio,
  ).toBe(base.bio);
});
