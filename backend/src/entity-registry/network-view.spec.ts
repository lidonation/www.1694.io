import { expect, it } from 'vitest';
import { networkView, type NetworkRecords } from './network-view';
import type { RelatedLink } from './network-view.contract';

const urlsOf = (evidence: string) => {
  const entity = (id: string) => ({
    id,
    slug: id,
    name: id,
    kind: 'company',
    status: 'unclaimed',
    groups: [],
  });
  const records: NetworkRecords = {
    entities: [entity('a'), entity('b')],
    relationships: [
      {
        entityId: 'a',
        ofEntityId: 'b',
        kind: 'parent',
        startedOn: null,
        endedOn: null,
        source: { basis: 'public_record', recordedOn: '2026-12-31', evidence },
      },
    ],
    people: [],
  };
  const nothing = { reads: [], administered: [], unavailable: [] };
  const { links } = networkView(
    records,
    new Map([
      ['a', nothing],
      ['b', nothing],
    ]),
    new Map(),
  );
  return (links[0] as RelatedLink).source.urls;
};

it.each([
  ['Named at https://example.test/team.', 'https://example.test/team'],
  ['On its page (https://example.test/team).', 'https://example.test/team'],
  ['See https://example.test/A_(b).', 'https://example.test/A_(b)'],
  ['An article (https://example.test/A_(b)).', 'https://example.test/A_(b)'],
])('reads the address in "%s"', (evidence, address) => {
  expect(urlsOf(evidence)).toEqual([address]);
});
