import { describe, it, test, expect } from 'vitest';
import { cipStandardSchema, cip100MetadataSchema } from './cipMetadataSchema';
import { MetadataStandard, MetadataValidationStatus } from '../types';
import { validateMetadataStandard } from '../validateMetadataStandard';

/**
 * Inputs for the CIP-100 metadata schema, with the verdict the former Joi
 * schema gave each one (recorded by running Joi 18.3.2 side by side before it
 * was removed). The Zod port must agree on every case.
 */
const CIP100_URL =
  'https://github.com/cardano-foundation/CIPs/blob/master/CIP-0100/README.md#';
const CIP119_URL =
  'https://github.com/cardano-foundation/CIPs/blob/master/CIP-0119/README.md#';

const context = {
  '@language': 'en-us',
  CIP100: CIP100_URL,
  CIP119: CIP119_URL,
  hashAlgorithm: 'CIP100:hashAlgorithm',
  body: { '@id': 'CIP119:body', '@context': {} },
  authors: { '@id': 'CIP100:authors' },
};
const body = {
  bio: 'I vote',
  givenName: 'Ada',
  email: 'ada@example.org',
  references: [{ label: 'site', uri: 'https://example.org' }],
};
const valid = {
  '@context': context,
  authors: [],
  hashAlgorithm: 'blake2b-256',
  body,
};

const without = <T extends object>(object: T, key: string) => {
  const copy = { ...object } as Record<string, unknown>;
  delete copy[key];
  return copy;
};

const cip100Cases: Array<[string, unknown, boolean]> = [
  ['complete document', valid, true],
  ['only hashAlgorithm', { hashAlgorithm: 'blake2b-256' }, true],
  ['missing hashAlgorithm', without(valid, 'hashAlgorithm'), false],
  ['wrong hashAlgorithm', { ...valid, hashAlgorithm: 'sha256' }, false],
  ['hashAlgorithm empty', { ...valid, hashAlgorithm: '' }, false],
  [
    'hashAlgorithm as JSON-LD object',
    { ...valid, hashAlgorithm: { '@value': 'blake2b-256' } },
    false,
  ],
  ['unknown top-level key', { ...valid, extra: 1 }, false],
  ['null document', null, false],
  ['array document', [valid], false],
  ['string document', 'metadata', false],
  ['@context absent', without(valid, '@context'), true],
  ['@context null', { ...valid, '@context': null }, false],
  ['@context array', { ...valid, '@context': [context] }, false],
  [
    '@context minimal',
    { ...valid, '@context': without(without(context, 'body'), 'authors') },
    true,
  ],
  [
    '@context missing @language',
    { ...valid, '@context': without(context, '@language') },
    false,
  ],
  [
    '@context empty @language',
    { ...valid, '@context': { ...context, '@language': '' } },
    false,
  ],
  [
    '@context numeric @language',
    { ...valid, '@context': { ...context, '@language': 1 } },
    false,
  ],
  [
    '@context wrong CIP100 url',
    { ...valid, '@context': { ...context, CIP100: 'https://example.org' } },
    false,
  ],
  [
    '@context missing CIP119',
    { ...valid, '@context': without(context, 'CIP119') },
    false,
  ],
  [
    '@context wrong hashAlgorithm',
    { ...valid, '@context': { ...context, hashAlgorithm: 'x' } },
    false,
  ],
  [
    '@context unknown key',
    { ...valid, '@context': { ...context, extra: 'x' } },
    false,
  ],
  [
    '@context body free-form keys',
    { ...valid, '@context': { ...context, body: { anything: [1, 2] } } },
    true,
  ],
  [
    '@context body array',
    { ...valid, '@context': { ...context, body: [] } },
    false,
  ],
  [
    '@context body string',
    { ...valid, '@context': { ...context, body: 'x' } },
    false,
  ],
  [
    '@context authors null',
    { ...valid, '@context': { ...context, authors: null } },
    false,
  ],
  ['authors absent', without(valid, 'authors'), true],
  [
    'authors with items',
    { ...valid, authors: [{ name: 'Ada' }, 'x', 1] },
    true,
  ],
  ['authors object', { ...valid, authors: {} }, false],
  ['authors string', { ...valid, authors: 'Ada' }, false],
  ['body absent', without(valid, 'body'), true],
  ['body null', { ...valid, body: null }, false],
  ['body array', { ...valid, body: [] }, false],
  ['body only email', { ...valid, body: { email: 'a@b.c' } }, true],
  ['body empty email', { ...valid, body: { email: '' } }, true],
  ['body missing email', { ...valid, body: without(body, 'email') }, false],
  ['body numeric email', { ...valid, body: { ...body, email: 5 } }, false],
  [
    'body empty bio and givenName',
    { ...valid, body: { ...body, bio: '', givenName: '' } },
    true,
  ],
  [
    'body numeric givenName',
    { ...valid, body: { ...body, givenName: 7 } },
    false,
  ],
  ['body null bio', { ...valid, body: { ...body, bio: null } }, false],
  [
    'body references object',
    { ...valid, body: { ...body, references: {} } },
    false,
  ],
  [
    'body unknown key (e.g. CIP-119 paymentAddress)',
    { ...valid, body: { ...body, paymentAddress: 'addr1' } },
    false,
  ],
  [
    'body undefined optional key',
    { ...valid, body: { ...body, bio: undefined } },
    true,
  ],
  ['undefined @context value', { ...valid, '@context': undefined }, true],
];

describe('CIP-100 metadata schema (Zod port of the Joi schema)', () => {
  test.each(cip100Cases)('%s -> accepted: %p', (_name, input, accepted) => {
    expect(cip100MetadataSchema.safeParse(input).success).toBe(accepted);
  });

  it('is registered for the CIP100 standard', () => {
    expect(cipStandardSchema[MetadataStandard.CIP100]).toBe(
      cip100MetadataSchema,
    );
  });

  it('names the offending key when rejecting unknown keys', () => {
    const result = cip100MetadataSchema.safeParse({
      hashAlgorithm: 'blake2b-256',
      body: { email: '', paymentAddress: 'addr1' },
    });
    expect(result.success).toBe(false);
    expect(result.error.issues[0]).toMatchObject({
      code: 'unrecognized_keys',
      keys: ['paymentAddress'],
      path: ['body'],
    });
  });
});

describe('validateMetadataStandard', () => {
  it('accepts JSON-LD values after normalising them', async () => {
    await expect(
      validateMetadataStandard(
        {
          hashAlgorithm: { '@value': 'blake2b-256' },
          body: {
            givenName: { '@value': 'Ada' },
            email: { '@value': '' },
            references: '[{"label":"x"}]',
          },
        },
        MetadataStandard.CIP100,
      ),
    ).resolves.toBeUndefined();
  });

  it('turns schema failures into INCORRECT_FORMAT', async () => {
    await expect(
      validateMetadataStandard(
        { hashAlgorithm: 'sha256' },
        MetadataStandard.CIP100,
      ),
    ).rejects.toBe(MetadataValidationStatus.INCORRECT_FORMAT);
  });

  it('skips validation for a standard without a schema', async () => {
    await expect(
      validateMetadataStandard({}, 'CIP999' as MetadataStandard),
    ).resolves.toBeUndefined();
  });
});
