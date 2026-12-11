import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  validateMetadataSchema,
  saveMetadataSchema,
} from '../dto/validateMetadataDto';
import { PROFILE_LIMITS as L } from './profile-limits';
import {
  Address,
  EnterpriseAddress,
  Credential,
  Ed25519KeyHash,
} from '@emurgo/cardano-serialization-lib-nodejs';

const document = (body: Record<string, unknown> = {}) => ({
  metadata: { body: { givenName: 'Ada', ...body } },
});
const valid = (body: Record<string, unknown>) =>
  saveMetadataSchema.safeParse(document(body)).success;
const errorPath = (body: Record<string, unknown>, path: string) => {
  const result = saveMetadataSchema.safeParse(document(body));
  expect(result.success).toBe(false);
  if (!result.success)
    expect(result.error.issues.map((x) => x.path.join('.'))).toContain(
      `metadata.body.${path}`,
    );
};
afterEach(() => vi.unstubAllEnvs());
describe('profile publication policy', () => {
  it.each([
    ['givenName', L.nameCharacters],
    ['objectives', L.statementCharacters],
    ['motivations', L.statementCharacters],
    ['qualifications', L.statementCharacters],
    ['bio', L.bioCharacters],
  ])(
    'enforces the inclusive %s UTF16 boundary in plain and JSON-LD values',
    (field, max) => {
      for (const wrap of [
        (x: string) => x,
        (x: string) => ({ '@value': x, '@language': 'ja' }),
      ]) {
        expect(valid({ [field]: wrap('文'.repeat(max)) })).toBe(true);
        errorPath({ [field]: wrap('文'.repeat(max + 1)) }, field);
        expect(valid({ [field]: wrap('😀'.repeat(max / 2)) })).toBe(true);
        errorPath({ [field]: wrap('😀'.repeat(max / 2) + 'x') }, field);
      }
    },
  );
  it('requires a nonblank name and rejects malformed known fields', () => {
    for (const givenName of ['', '  ', null, [], { '@value': 5 }])
      errorPath({ givenName }, 'givenName');
    expect(saveMetadataSchema.safeParse({ metadata: {} }).success).toBe(false);
    errorPath({ objectives: 5 }, 'objectives');
  });
  it('enforces per-kind link counts and labels', () => {
    const link = {
      '@type': 'Other',
      label: 'x'.repeat(L.linkLabelCharacters),
      uri: 'https://example.org',
    };
    expect(valid({ references: Array(L.linksPerKind).fill(link) })).toBe(true);
    errorPath(
      { references: Array(L.linksPerKind + 1).fill(link) },
      'references',
    );
    expect(
      valid({
        references: [
          ...Array(L.linksPerKind).fill(link),
          ...Array(L.linksPerKind).fill({ ...link, '@type': 'Identity' }),
        ],
      }),
    ).toBe(true);
    errorPath(
      { references: [{ ...link, label: link.label + 'x' }] },
      'references.0.label',
    );
    errorPath({ references: [{ ...link, label: ' ' }] }, 'references.0.label');
  });
  it('enforces URL length and allowed schemes without changing the document', () => {
    const uri = 'https://example.org/' + 'x'.repeat(L.linkUrlCharacters - 20);
    const link = { label: 'a', uri };
    expect(uri.length).toBe(L.linkUrlCharacters);
    expect(valid({ references: [link] })).toBe(true);
    expect(
      valid({ references: [{ ...link, uri: 'HTTPS://example.org' }] }),
    ).toBe(true);
    for (const bad of [
      uri + 'x',
      'http://example.org',
      'javascript:alert(1)',
      'https:example.org',
      'https://u:p@example.org',
      'ipfs:',
    ])
      errorPath({ references: [{ ...link, uri: bad }] }, 'references.0.uri');
    expect(
      valid({ references: [{ ...link, uri: 'ipfs://bafyexample/path' }] }),
    ).toBe(true);
  });
  it('enforces optional email length and syntax', () => {
    const email =
      'a'.repeat(64) +
      '@' +
      'b'.repeat(63) +
      '.' +
      'c'.repeat(63) +
      '.' +
      'd'.repeat(61);
    expect(email.length).toBe(L.emailCharacters);
    expect(valid({ email })).toBe(true);
    errorPath({ email: email + 'x' }, 'email');
    errorPath({ email: 'not-an-email' }, 'email');
    expect(valid({ email: '' })).toBe(true);
  });
  it('bounds UTF8 compact document bytes while retaining arbitrary extensions verbatim', () => {
    const extension = { value: '' };
    const input = document({ extra: extension });
    const size = Buffer.byteLength(JSON.stringify(input.metadata));
    extension.value = 'x'.repeat(L.metadataBytes - size);
    expect(saveMetadataSchema.parse(input)).toEqual(input);
    extension.value += 'x';
    const result = saveMetadataSchema.safeParse(input);
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues[0].path).toEqual(['metadata']);
  });
  it('validates payment address form and network, not an arbitrary text cap', () => {
    vi.stubEnv('AUTH_NETWORK_ID', '0');
    const credential = Credential.from_keyhash(
      Ed25519KeyHash.from_bytes(Buffer.alloc(28, 1)),
    );
    const address = (network: number) =>
      EnterpriseAddress.new(network, credential).to_address().to_bech32();
    expect(valid({ paymentAddress: address(0) })).toBe(true);
    errorPath({ paymentAddress: address(1) }, 'paymentAddress');
    errorPath({ paymentAddress: 'stake_test1bad' }, 'paymentAddress');
    expect(valid({ paymentAddress: '' })).toBe(true);
    expect(Address.from_bech32(address(0)).network_id()).toBe(0);
  });
});

it('bounds anchor URLs in UTF-8 bytes, not UTF16 characters', () => {
  const prefix = 'https://example.org/';
  const url = prefix + 'é'.repeat((L.anchorUrlBytes - prefix.length) / 2);
  expect(Buffer.byteLength(url)).toBe(L.anchorUrlBytes);
  expect(validateMetadataSchema.safeParse({ hash: 'ab', url }).success).toBe(
    true,
  );
  const result = validateMetadataSchema.safeParse({
    hash: 'ab',
    url: url + 'x',
  });
  expect(result.success).toBe(false);
  if (!result.success) expect(result.error.issues[0].path).toEqual(['url']);
});

it('preserves property order and extension bytes covered by the owner hash', () => {
  const input = {
    metadata: {
      custom: { z: 1, a: '文' },
      body: {
        email: '',
        custom: 'kept',
        givenName: { '@language': 'ja', '@value': 'Ada' },
      },
      hashAlgorithm: 'blake2b-256',
    },
  };
  const original = JSON.stringify(input.metadata);
  expect(JSON.stringify(saveMetadataSchema.parse(input).metadata)).toBe(
    original,
  );
});

it('preserves the existing vote-rationale caller without a profile-validation escape', () => {
  const metadata = {
    '@context': {
      CIP100:
        'https://github.com/cardano-foundation/CIPs/blob/master/CIP-0100/README.md#',
      body: { '@id': 'CIP100:body', '@context': { comment: 'CIP100:comment' } },
    },
    hashAlgorithm: 'blake2b-256',
    body: { comment: { '@value': 'Rationale', '@language': 'en-us' } },
    authors: [],
  };
  expect(JSON.stringify(saveMetadataSchema.parse({ metadata }).metadata)).toBe(
    JSON.stringify(metadata),
  );
  expect(
    saveMetadataSchema.safeParse({
      metadata: {
        ...metadata,
        body: { ...metadata.body, givenName: 'x'.repeat(L.nameCharacters + 1) },
      },
    }).success,
  ).toBe(false);
});

it('validates prepared text but keeps its original UTF8 bytes, including whitespace', () => {
  const metadataText =
    JSON.stringify({ body: { givenName: 'Ada 文' } }, null, 2) + '\n';
  expect(saveMetadataSchema.parse({ metadataText })).toEqual({
    metadata: metadataText,
  });
  for (const text of [
    'null',
    '{',
    '{}',
    JSON.stringify({ body: { givenName: '' } }),
  ])
    expect(saveMetadataSchema.safeParse({ metadataText: text }).success).toBe(
      false,
    );
  expect(
    saveMetadataSchema.safeParse({
      metadataText,
      metadata: { body: { givenName: 'Ada' } },
    }).success,
  ).toBe(false);
});
