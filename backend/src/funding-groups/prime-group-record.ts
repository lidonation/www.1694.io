/** Group copy the Operating Group's published record replaced: [path, before, after]. */
export const PRIME_GROUP_COPY = [
  [
    '{description}',
    'A company running Cardano PRIME, with recommendations reviewed by a five-member Operating Group. 1694.io shows the record and does not run the process.',
    'A company running Cardano PRIME, with recommendations reviewed by a seven-member Operating Group. 1694.io shows the record and does not run the process.',
  ],
  [
    '{mechanism,how}',
    'A five-member Operating Group reviews recommendations; Intersect and the custodian execute.',
    'A seven-member Operating Group reviews recommendations; Intersect and the custodian execute.',
  ],
  [
    '{mechanism,passed}',
    'Operating Group votes to release Phase 3; decisions so far: not published.',
    'A grant passes when at least 51% of the Operating Group votes yes. Releasing Phase 3 needs its own vote.',
  ],
] as const;

/** The report the new copy is read from, listed with the group's sources. */
export const PRIME_GROUP_SOURCE = {
  key: 'prime_report_1',
  label: 'AlphaGrowth: Cardano PRIME Quarterly Report 1',
  url: 'https://blue-careful-catshark-349.mypinata.cloud/ipfs/bafybeifsjl67pok5pyyu5pk6toaim7o4axdm7e6nvon4biumn3xiv3ieje',
  readAt: '2026-12-27',
  parts: ['description', 'mechanism'],
};

/** Evidence for the decision rule: [before, after]. */
export const PRIME_GROUP_EVIDENCE = [
  {
    path: 'mechanism.passed',
    mark: 'unknown',
    sources: ['ag_prime_page'],
    note: 'Operating Group release gate is published; numeric vote threshold and decisions so far were not published.',
  },
  {
    path: 'mechanism.passed',
    mark: 'reported',
    sources: ['prime_report_1'],
    note: 'The report gives seven members, a 51% threshold by affirmative vote and the result of each wave.',
  },
] as const;
