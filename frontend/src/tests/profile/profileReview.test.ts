import { expect, test } from 'vitest';
import {
  blankReviewValue,
  profileReviewRows,
  reviewDocument,
  prepareProfileReview,
} from '@/lib/profileReview';
import type { ProfileDraft } from '@/lib/profileDraft';
const published = {
  body: {
    givenName: { '@value': 'Ada' },
    objectives: 'Old',
    references: [{ label: 'Web', uri: 'https://old.example' }],
  },
};
const draft = (values: Record<string, unknown>): ProfileDraft => ({
  values,
  baseHash: 'base',
  savedAt: 1,
});
test('reports only objectives and the new link, with retained name unchanged', () => {
  const document = reviewDocument(
    draft({
      givenName: 'Ada',
      objectives: 'New',
      references: [
        ...published.body.references,
        { label: 'New', uri: 'https://new.example' },
      ],
    }),
    published,
  );
  const rows = profileReviewRows(published, document);
  expect(rows.filter((r) => r.changed).map((r) => r.key)).toEqual([
    'objectives',
    'references.1',
  ]);
  expect(rows.find((r) => r.key === 'givenName')?.changed).toBe(false);
});
test('compares values rather than flags, key ordering or JSON-LD text wrappers', () => {
  const d = draft({
    references: published.body.references,
    objectives: 'Old',
    givenName: 'Ada',
  });
  expect(
    profileReviewRows(published, reviewDocument(d, published)).some(
      (r) => r.changed,
    ),
  ).toBe(false);
});
test('includes contact, payment and unknown nested changes without executing markup', () => {
  const before = {
    body: {
      email: 'old@example.org',
      paymentAddress: 'addr_old',
      extra: { label: '<script>' },
    },
  };
  const rows = profileReviewRows(before, {
    body: {
      email: 'new@example.org',
      paymentAddress: 'addr_new',
      extra: { label: '<img>' },
    },
  });
  expect(rows.filter((r) => r.changed).map((r) => r.key)).toEqual([
    'email',
    'extra',
    'paymentAddress',
  ]);
});
test('preserves source context, envelope and nested advanced values in exact prepared bytes', () => {
  const sourceDocument = {
    '@context': { custom: 'https://example.org/custom' },
    extra: { a: 1 },
    body: {},
    authors: [{ signature: 'discard' }],
  };
  const d = {
    ...draft({
      givenName: 'Ada',
      custom: { '@value': 'hello', '@language': 'en' },
    }),
    sourceDocument,
  };
  const doc = reviewDocument(d, published);
  expect(doc['@context']).toEqual(sourceDocument['@context']);
  expect(doc.extra).toEqual({ a: 1 });
  expect(doc.body).toEqual(d.values);
  expect(doc.authors).toEqual([]);
  const p = prepareProfileReview(
    { stakeAddress: 'owner', drepId: 'drep', network: 0 },
    d,
    doc,
  );
  expect(p.hash).toMatch(/^[a-f0-9]{64}$/);
  expect(p.draft).toBe(d);
});
test('list removals and typed values remain visible', () => {
  const rows = profileReviewRows(published, {
    body: {
      givenName: { '@value': 'Ada', '@language': 'en' },
      objectives: 'Old',
      references: [],
    },
  });
  expect(rows.filter((r) => r.changed).map((r) => r.key)).toEqual([
    'givenName',
    'references.0',
  ]);
});
test('a local picture is a changed field even if the old document is unchanged', () => {
  expect(
    profileReviewRows(published, published, true).find((r) => r.key === 'image')
      ?.changed,
  ).toBe(true);
});

test('blank-to-blank is no change, including an empty typed link', () => {
  const rows = profileReviewRows(
    { body: { bio: '', motivations: [], references: [] } },
    {
      body: {
        objectives: { '@value': ' ' },
        references: [{ '@type': 'Link', label: '', uri: '' }],
      },
    },
  );
  expect(rows.filter((r) => r.changed)).toEqual([]);
});

test('blankReviewValue treats only empty content as blank', () => {
  expect(blankReviewValue(undefined)).toBe(true);
  expect(blankReviewValue({ '@value': '  ' })).toBe(true);
  expect(blankReviewValue([{ '@type': 'Link', uri: '' }])).toBe(true);
  expect(blankReviewValue({ '@type': 'Link', uri: 'https://a.example' })).toBe(
    false,
  );
  expect(blankReviewValue(0)).toBe(false);
  expect(blankReviewValue(false)).toBe(false);
});
