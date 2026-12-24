import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import fixture from '../../../cypress/fixtures/entity-profile.json';
import { entityKinds } from '@/lib/entityDirectory';
import { entityProfileFromBody } from '@/lib/entityProfile';
import { entitySubject } from '@/lib/entityStructuredData';
import { pageGraph } from '@/lib/webpageStructuredData';

const recorded = { source: 'public_record', recordedOn: '2026-12-02' };
const id =
  'https://www.1694.io/cardano-treasury-funded-entities/kijani-labs#entity';
const logo = (path: string) => ({
  ...recorded,
  value: { light: path, dark: path, permission: 'Shown with permission' },
});
const catalogueLogo = logo('/images/funding-groups/intersect.svg');
const link = (kind: string, value: string) => ({ ...recorded, kind, value });

// Through the API contract, so a case cannot use a record the page would refuse.
function subject(identity: object = {}, rest: object = {}) {
  const result = entityProfileFromBody({
    ...fixture,
    ...rest,
    identity: { ...fixture.identity, ...identity },
  });
  if (result.status !== 'found') throw new Error('Outside the API contract');
  return entitySubject(result.value);
}

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://api.example/');
});
afterEach(() => vi.unstubAllEnvs());

test('an entity is described with its name, logo and official links only', () => {
  expect(
    subject(
      {
        status: { ...recorded, value: 'claimed_wallet_linked' },
        description: { ...recorded, value: 'Builds stake pool tooling.' },
        logo: catalogueLogo,
        links: [
          link('x', 'https://x.com/kijani'),
          link('website', 'https://kijanilabs.example'),
          link('github', 'https://github.com/kijani'),
          link('cardano_forum', 'https://forum.cardano.org/u/kijani'),
        ],
      },
      {
        linkedWallets: [
          {
            stakeAddress: 'stake_test1uqexample',
            action: { id: 'gov_action1example', title: null },
            method: 'signed_message',
            provedAt: '2026-11-20',
            sharedWithActions: 0,
          },
        ],
      },
    ),
    // Equality also proves that wallets, claim status and funds stay out.
  ).toEqual({
    '@type': 'Organization',
    '@id': id,
    name: 'Kijani Labs',
    description: 'Builds stake pool tooling.',
    logo: {
      '@type': 'ImageObject',
      url: 'https://www.1694.io/images/funding-groups/intersect.svg',
    },
    url: 'https://kijanilabs.example',
    sameAs: [
      'https://x.com/kijani',
      'https://github.com/kijani',
      'https://forum.cardano.org/u/kijani',
    ],
  });
});

test('an entity without a description, logo or website leaves them out', () => {
  const graph = pageGraph({
    locale: 'en',
    path: '/cardano-treasury-funded-entities/kijani-labs',
    indexable: true,
    name: 'Kijani Labs',
    inLanguage: null,
    mainEntity: subject({ links: [link('x', 'https://x.com/kijani')] }),
  });
  // toStrictEqual tells an omitted field from an empty one.
  expect(graph?.['@graph'][1]).toStrictEqual({
    '@type': 'Organization',
    '@id': id,
    name: 'Kijani Labs',
    sameAs: ['https://x.com/kijani'],
  });
});

test.each(entityKinds)('the type follows the recorded kind %s', (kind) => {
  const expected =
    { person: 'Person', open_source_project: 'Project' }[kind as string] ??
    'Organization';
  const node = subject({
    kind: { ...recorded, value: kind },
    logo: catalogueLogo,
  });
  expect(node['@type']).toBe(expected);
  // schema.org gives a person an image; only organisations have a logo.
  const [used, unused] =
    kind === 'person' ? ['image', 'logo'] : ['logo', 'image'];
  expect(node[used]).toMatchObject({ '@type': 'ImageObject' });
  expect(node[unused]).toBeUndefined();
});

test('an uploaded logo keeps the API address the page shows', () => {
  const path = '/entity-logos/89a9e3b2-e031-4d18-bcb8-c530008f6ae4';
  expect(subject({ logo: logo(path) }).logo).toEqual({
    '@type': 'ImageObject',
    url: `https://api.example${path}`,
  });
});
