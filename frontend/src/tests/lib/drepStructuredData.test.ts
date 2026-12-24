import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bech32 } from 'bech32';
import { drepNodeId, drepSubject } from '@/lib/drepStructuredData';
import { profileTabGraph } from '@/lib/profileMetadata';
import { getPublicDRep } from '@/services/requests/getPublicDRep';
import type { SingleDRep } from '../../../types/api';

vi.mock('@/services/requests/getPublicDRep', () => ({
  getPublicDRep: vi.fn(),
}));

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (label: string) => label,
}));

const key = Array<number>(28).fill(0xab);
const encode = (prefix: string, bytes: number[]) =>
  bech32.encode(prefix, bech32.toWords(bytes), 200);
const legacyId = encode('drep', key);
const id = encode('drep', [0x22, ...key]);
const nodeId = `https://www.1694.io/dreps/${legacyId}#drep`;

const published = (body: object, drep: object = {}) =>
  ({
    view: legacyId,
    chain_id: `22${'ab'.repeat(28)}`,
    has_script: false as unknown,
    type: 'drep',
    metadata_url: 'https://metadata.example/drep.jsonld',
    metadata: {
      url: 'https://metadata.example/drep.jsonld',
      json_metadata: { body },
    },
    ...drep,
  }) as SingleDRep;

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://api.example');
});
afterEach(() => vi.unstubAllEnvs());

test('a profile describes the DRep with everything it published', () => {
  expect(
    drepSubject(
      published({
        givenName: { '@value': ' Ada ' },
        bio: 'Works on **open** [governance](https://ada.example).',
        objectives: 'Not used while there is a biography',
        image: { contentUrl: 'https://ada.example/me.png' },
        references: [
          { '@type': 'Link', label: 'X', uri: 'https://x.com/ada' },
          { '@type': 'Identity', label: 'X', uri: 'https://x.com/ada' },
          { label: 'Site', uri: { '@value': 'http://ada.example' } },
        ],
      }),
    ),
  ).toEqual({
    '@type': 'Person',
    '@id': nodeId,
    name: 'Ada',
    description: 'Works on open governance.',
    image:
      'https://api.example/dreps/media?assetUrl=https%3A%2F%2Fada.example%2Fme.png',
    identifier: id,
    sameAs: ['https://x.com/ada', 'http://ada.example/'],
  });
});

test('links and pictures that are not public addresses are left out', () => {
  const uris = [
    'javascript:alert(1)',
    'ipfs://bafyreference',
    'mailto:ada@example.com',
    'https://user:secret@example.com',
    'www.example.com',
    '',
    7,
    null,
  ];
  const subject = drepSubject(
    published({
      givenName: 'Ada',
      image: { contentUrl: 'data:image/png;base64,AAAA' },
      references: [null, ...uris.map((uri) => ({ uri }))],
    }),
  );
  expect(subject?.sameAs).toEqual([]);
  expect(subject?.image).toBeUndefined();
  expect(
    drepSubject(published({ givenName: 'Ada', references: 'broken' }))?.sameAs,
  ).toEqual([]);
});

test('only a linked entity record makes a DRep an organisation', () => {
  const type = (kind?: string) =>
    drepSubject(
      published(
        { givenName: 'Cardano Foundation' },
        kind ? { entity: { slug: 'e', name: 'E', kind } } : {},
      ),
    )?.['@type'];
  expect(type()).toBe('Person');
  expect(type('person')).toBe('Person');
  expect(type('a kind added later')).toBe('Person');
  expect(type('organisation')).toBe('Organization');
  expect(type('dao')).toBe('Organization');
});

test('every form of a DRep ID names the same DRep, and a script another', () => {
  expect(drepNodeId(id)).toBe(nodeId);
  expect(drepNodeId(legacyId)).toBe(nodeId);
  expect(drepNodeId(encode('drep_script', key))).not.toBe(nodeId);
  expect(drepNodeId('not-a-drep')).toBeNull();
  expect(drepNodeId('drep_always_abstain')).toBeNull();
});

const graphOf = async (drep: SingleDRep, locale = 'de') => {
  vi.mocked(getPublicDRep).mockResolvedValue({ status: 'found', drep });
  return profileTabGraph(Promise.resolve({ locale, drepid: id }), 'profile');
};

test('the Profile tab is a profile page about its DRep', async () => {
  const url = `https://www.1694.io/de/dreps/${legacyId}`;
  const graph = await graphOf(published({ givenName: 'Ada' }));
  // toStrictEqual tells an omitted field from an undefined one.
  expect(graph?.['@graph']).toStrictEqual([
    {
      '@type': 'ProfilePage',
      '@id': url,
      url,
      name: 'Ada',
      breadcrumb: { '@id': `${url}#breadcrumbs` },
      mainEntity: { '@id': nodeId },
    },
    expect.objectContaining({ '@type': 'BreadcrumbList' }),
    { '@type': 'Person', '@id': nodeId, name: 'Ada', identifier: id },
  ]);
});

test('a DRep without a name is known by its ID, never by the placeholder', async () => {
  const [page, , drep] =
    (
      await graphOf(
        published(
          {},
          { metadata: null, metadata_url: null, metadata_status: 'missing' },
        ),
      )
    )?.['@graph'] ?? [];
  expect(page).not.toHaveProperty('name');
  expect(drep).toStrictEqual({
    '@type': 'Person',
    '@id': nodeId,
    alternateName: id,
    identifier: id,
  });
});

test('unverified or unreadable metadata and voting options publish nothing', async () => {
  const url = 'https://metadata.example/drep.jsonld';
  const unread = { metadata: { url, json_metadata: null }, metadata_url: url };
  const unanchored = { metadata: null, metadata_url: null };
  for (const drep of [
    published({}, { ...unread, unverified_name: 'Ada' }),
    // A claimed name does not make the changed document trustworthy.
    published({}, { ...unread, unverified_name: 'Ada', drep_name: 'Ada' }),
    published({}, { ...unread, drep_name: 'Ada' }),
    // The read failed before the metadata address was known.
    published({}, { ...unanchored, metadata_status: 'unavailable' }),
    published({}, { ...unanchored, metadata_status: 'invalid' }),
    published({}, { view: 'drep_always_abstain', type: 'voting_option' }),
    published({}, { view: 'drep_always_no_confidence', type: undefined }),
  ])
    expect(await graphOf(drep)).toBeNull();
});

test('a profile that was not found or not read publishes nothing', async () => {
  for (const status of ['not-found', 'failed'] as const) {
    vi.mocked(getPublicDRep).mockResolvedValue({ status });
    expect(
      await profileTabGraph(
        Promise.resolve({ locale: 'en', drepid: id }),
        'profile',
      ),
    ).toBeNull();
  }
});
