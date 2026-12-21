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
  'anastasia-labs': {
    id: 'e76ddd73-86bb-42aa-8a9d-6f0fabce3ed7',
    slug: 'anastasia-labs',
    recordedOn: '2026-12-21',
    evidence:
      'Catalyst Explorer group "Anastasia Labs", website https://anastasialabs.com/',
  },
  andamio: {
    id: 'a8cf0ec5-f978-4dc1-8dcd-d4c2f83c15e7',
    slug: 'andamio',
    recordedOn: '2026-12-21',
    evidence:
      'Catalyst Explorer group "Andamio platform by GimbaLabs", website https://www.andamio.io/',
  },
  dcspark: {
    id: '172e7811-cb80-4324-9adb-049f310530b8',
    slug: 'dcspark',
    recordedOn: '2026-12-21',
    evidence:
      'Catalyst Explorer group "dcSpark", website https://www.dcspark.io/',
  },
  dripdropz: {
    id: 'a88bacf5-cd9b-4481-b7c0-ab96aabf15f7',
    slug: 'dripdropz',
    recordedOn: '2026-12-21',
    evidence:
      'Catalyst Explorer group "DripDropz", website https://dripdropz.io/',
  },
  'five-binaries': {
    id: '84005cb9-7d49-4dcd-a4c2-d4bc337ed795',
    slug: 'five-binaries',
    recordedOn: '2026-12-21',
    evidence:
      'Catalyst Explorer group "Five Binaries", website https://fivebinaries.com/',
  },
  gimbalabs: {
    id: '23c8513f-9841-41a5-b256-c406d05bd0de',
    slug: 'gimbalabs',
    recordedOn: '2026-12-21',
    evidence:
      'Catalyst Explorer group "Gimbalabs", website https://gimbalabs.com/gimbalgrid',
  },
  'indigo-foundation': {
    id: '212cd583-1d76-4347-9cd0-be82d83b0a1d',
    slug: 'indigo',
    recordedOn: '2026-12-21',
    evidence:
      'Catalyst Explorer group "Indigo", website http://www.indigoprotocol.io/',
  },
  'lido-nation': {
    id: '1fc52cc2-94a8-4ad8-9aae-96cdd227c341',
    slug: 'lidonation',
    recordedOn: '2026-12-21',
    evidence:
      'Catalyst Explorer group "LIDO Nation Foundation", website https://www.lidonation.com',
  },
  'liqwid-labs': {
    id: '3471554d-a19f-44df-99e8-088002281a04',
    slug: 'liqwid',
    recordedOn: '2026-12-21',
    evidence:
      'Catalyst Explorer group "Liqwid", website https://liqwid.finance/',
  },
  'nft-dao': {
    id: '471f17b2-dfb7-4626-a2cc-263709064892',
    slug: 'nft-dao',
    recordedOn: '2026-12-21',
    evidence: 'Catalyst Explorer group "NFT-DAO", website https://nft-dao.org/',
  },
  nftcdn: {
    id: '66a28720-02d2-46bd-adaa-afc9fcf0e80f',
    slug: 'nftcdn',
    recordedOn: '2026-12-21',
    evidence: 'Catalyst Explorer group "nftcdn", website https://nftcdn.io/',
  },
  nufi: {
    id: '127ecfde-6069-461e-b5b9-ac45bf4ac535',
    slug: 'nufi',
    recordedOn: '2026-12-21',
    evidence: 'Catalyst Explorer group "Nufi", website https://nu.fi',
  },
  photrek: {
    id: 'ad9ba3b2-ff83-46d2-804d-b78bfb6fdc1d',
    slug: 'photrek',
    recordedOn: '2026-12-21',
    evidence:
      'Catalyst Explorer group "Photrek", website https://www.photrek.io/',
  },
  'rare-network': {
    id: '628d8462-0c44-4459-bd73-e31b408d5bac',
    slug: 'rare-network',
    recordedOn: '2026-12-21',
    evidence:
      'Catalyst Explorer group "Rare Network", website https://rareevo.io/',
  },
  socious: {
    id: 'e830d441-3e67-4a5a-84fe-ceaed101f53a',
    slug: 'socious-dao',
    recordedOn: '2026-12-21',
    evidence:
      'Catalyst Explorer group "Socious.io", website https://socious.io',
  },
  strica: {
    id: '8487db0d-fdd8-4f82-a251-65fb97876f7a',
    slug: 'stricahq',
    recordedOn: '2026-12-21',
    evidence: 'Catalyst Explorer group "StricaHQ", website https://strica.io/',
  },
  'sundaeswap-labs': {
    id: '90886f64-e7b1-4995-ab33-fe26989e3ea1',
    slug: 'sundae-labs',
    recordedOn: '2026-12-21',
    evidence:
      'Catalyst Explorer group "Sundae Labs", website https://sundae.fi/',
  },
  wada: {
    id: '06ee98cd-eaf0-4f25-bd97-f13895ed6849',
    slug: 'wada',
    recordedOn: '2026-12-21',
    evidence: 'Catalyst Explorer group "Wada", website https://www.wada.org/',
  },
  'wolfram-blockchain-labs': {
    id: '05cc7017-9588-4fc9-b902-349dbaa318c5',
    slug: 'wolfram-blockchain-labs',
    recordedOn: '2026-12-21',
    evidence:
      'Catalyst Explorer group "Wolfram Blockchain Labs", website https://www.wolframblockchainlabs.com/',
  },
};

export function catalystGroupFor(slug: string): CatalystGroupLink | null {
  return Object.hasOwn(catalystGroups, slug) ? catalystGroups[slug] : null;
}
