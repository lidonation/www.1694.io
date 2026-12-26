import { expect, test } from 'vitest';
import {
  constitutionHistorySchema,
  constitutionView,
  type ConstitutionHistory,
} from '@/lib/constitutionHistory';
import { constitutionSubject } from '@/lib/constitutionStructuredData';
import { pageGraph } from '@/lib/webpageStructuredData';
import type { ConstitutionTextResult } from '@/services/requests/getConstitutionText';
import mainnet from '../../../cypress/fixtures/constitution/mainnet-matched.json';
import preview from '../../../cypress/fixtures/constitution/preview-matched.json';
import unavailable from '../../../cypress/fixtures/constitution/mainnet-unavailable.json';
import unmatched from '../../../cypress/fixtures/constitution/mainnet-unmatched.json';

const page =
  'https://www.1694.io/learn/cardano-governance-constitution?version=';
const matched = constitutionHistorySchema.parse(mainnet);
const part = (slug: string, title: string | null) => ({
  slug,
  title,
  label: slug,
  sections: [],
});
const read: ConstitutionTextResult = {
  textCheck: 'match',
  textSource: 'ipfs.2lovelaces.com',
  text: {
    title: 'CARDANO CONSTITUTION',
    parts: [
      part('text', null),
      part('preamble', 'PREAMBLE'),
      part('article-i', 'ARTICLE I. CARDANO BLOCKCHAIN TENETS'),
    ],
  },
};

/** The constitution a page publishes, read back from its JSON as a crawler does. */
function published(
  history: ConstitutionHistory,
  requested?: string,
  result: ConstitutionTextResult | undefined = read,
) {
  const view = constitutionView(history, requested);
  const graph = pageGraph({
    locale: 'de',
    path: '/learn/cardano-governance-constitution',
    indexable: true,
    name: 'Cardano-Verfassung',
    inLanguage: 'en',
    mainEntity: constitutionSubject(
      history.versions.find(({ id }) => id === view.selectedId),
      view,
      result,
    ),
  });
  return graph && JSON.parse(JSON.stringify(graph))['@graph'].at(-1);
}

test('the version in force is Cardano legislation with its source and headed parts', () => {
  expect(published(matched)).toEqual({
    '@type': 'Legislation',
    '@id': `${page}2.4#constitution`,
    name: 'Cardano Constitution 2 (v2.4)',
    version: '2.4',
    url: expect.stringMatching(
      /^https:\/\/.+bafkreieyuknozbtewyurfqoagvplvykadn6a4u6wglupavdz46bbsnnl6e$/,
    ),
    identifier: {
      '@type': 'PropertyValue',
      propertyID: 'blake2b-256',
      value: 'b368bdad83c727bbfe86425575233fb914eb76d05d89497f7790cf007fd95f52',
    },
    inLanguage: 'en',
    legislationJurisdiction: 'Cardano',
    legislationLegalForce: 'https://schema.org/InForce',
    hasPart: [
      { '@type': 'Legislation', name: 'PREAMBLE' },
      { '@type': 'Legislation', name: 'ARTICLE I. CARDANO BLOCKCHAIN TENETS' },
    ],
  });
});

test.each(['1.0', 'interim', '2.3'])(
  'version %s is not in force beside the one the ledger confirms',
  (id) => {
    expect(published(matched, id)).toMatchObject({
      '@id': `${page}${id}#constitution`,
      version: id,
      legislationLegalForce: 'https://schema.org/NotInForce',
    });
  },
);

test.each([
  ['unavailable', unavailable],
  ['unmatched', unmatched],
])('an %s ledger never says which version is in force', (_, fixture) => {
  const history = constitutionHistorySchema.parse(fixture);
  for (const { id, name } of history.versions) {
    const subject = published(history, id);
    expect(subject).toMatchObject({ name });
    expect(subject).not.toHaveProperty('legislationLegalForce');
  }
});

test('unknown facts are left out, not published empty', () => {
  const history = constitutionHistorySchema.parse(preview);
  const enacted = history.versions.find(({ status }) => status === 'in_force');
  // Named after its governance action only, at an address that is not a link.
  enacted!.anchor!.url = 'constitution.txt';
  expect(
    Object.keys(
      published(history, undefined, {
        ...read,
        text: { title: null, parts: [part('text', null)] },
      }),
    ),
  ).toEqual([
    '@type',
    '@id',
    'name',
    'identifier',
    'inLanguage',
    'legislationJurisdiction',
    'legislationLegalForce',
  ]);
});

test.each<[string, ConstitutionTextResult | undefined]>([
  ['was not read', undefined],
  ['is unreachable', { ...read, textCheck: 'unreachable', text: null }],
  ['does not match its on-chain hash', { ...read, textCheck: 'mismatch' }],
])('a text that %s publishes nothing', (_, result) => {
  const view = constitutionView(matched, '2.4');
  expect(constitutionSubject(matched.versions[0], view, result)).toBeNull();
});
