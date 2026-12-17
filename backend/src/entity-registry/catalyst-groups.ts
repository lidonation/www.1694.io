/**
 * Entities whose Project Catalyst group on Catalyst Explorer is confirmed by
 * name and website. Only the link is kept here; proposals are read live.
 * A 1694.io slug need not match the group slug (Blink Labs is `blinklabs-io`).
 */
export interface CatalystGroupLink {
  id: string;
  slug: string;
  recordedOn: string;
  evidence: string;
}

export const catalystGroups: Readonly<Record<string, CatalystGroupLink>> = {
  'blink-labs': {
    id: 'fa4791d6-c3ed-4096-9e25-640ce2cbdcb3',
    slug: 'blinklabs-io',
    recordedOn: '2026-12-17',
    evidence:
      'Catalyst Explorer group "Blink Labs", website https://blinklabs.io',
  },
  'cardano-foundation': {
    id: '00f77d72-8bf4-4fb2-86b6-e526447b3e41',
    slug: 'cardano-foundation',
    recordedOn: '2026-12-17',
    evidence:
      'Catalyst Explorer group "Cardano Foundation", website https://cardanofoundation.org/',
  },
  mlabs: {
    id: '94473a4d-5914-412d-a2f1-d088643c0810',
    slug: 'mlabs',
    recordedOn: '2026-12-17',
    evidence:
      'Catalyst Explorer group "MLabs"; profile links https://mlabs.city',
  },
  txpipe: {
    id: '93b9c1c2-c450-4c58-b4fb-fda8937db3c0',
    slug: 'txpipe',
    recordedOn: '2026-12-17',
    evidence: 'Catalyst Explorer group "txpipe", website https://txpipe.io',
  },
};

export function catalystGroupFor(slug: string): CatalystGroupLink | null {
  return Object.hasOwn(catalystGroups, slug) ? catalystGroups[slug] : null;
}
