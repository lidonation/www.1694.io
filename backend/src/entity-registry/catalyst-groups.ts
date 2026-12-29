import curated from './data/catalyst-proposals-2026-12-28.json';

/**
 * Entities whose Project Catalyst group on Catalyst Explorer is confirmed by
 * name and website. Only the link is kept here; proposals are read live.
 * A 1694.io slug need not match the group slug (Blink Labs is `blinklabs-io`), and an
 * entity may run several groups; the first is the one its card links to.
 */
export interface CatalystGroupLink {
  id: string;
  slug: string;
  recordedOn: string;
  evidence: string;
}

export const catalystGroups: Readonly<
  Record<string, readonly [CatalystGroupLink, ...CatalystGroupLink[]]>
> = {
  'blink-labs': [
    {
      id: 'fa4791d6-c3ed-4096-9e25-640ce2cbdcb3',
      slug: 'blinklabs-io',
      recordedOn: '2026-12-17',
      evidence:
        'Catalyst Explorer group "Blink Labs", website https://blinklabs.io',
    },
  ],
  'cardano-foundation': [
    {
      id: '00f77d72-8bf4-4fb2-86b6-e526447b3e41',
      slug: 'cardano-foundation',
      recordedOn: '2026-12-17',
      evidence:
        'Catalyst Explorer group "Cardano Foundation", website https://cardanofoundation.org/',
    },
  ],
  mlabs: [
    {
      id: '94473a4d-5914-412d-a2f1-d088643c0810',
      slug: 'mlabs',
      recordedOn: '2026-12-17',
      evidence:
        'Catalyst Explorer group "MLabs"; profile links https://mlabs.city',
    },
  ],
  txpipe: [
    {
      id: '93b9c1c2-c450-4c58-b4fb-fda8937db3c0',
      slug: 'txpipe',
      recordedOn: '2026-12-17',
      evidence: 'Catalyst Explorer group "txpipe", website https://txpipe.io',
    },
  ],
  'anastasia-labs': [
    {
      id: 'e76ddd73-86bb-42aa-8a9d-6f0fabce3ed7',
      slug: 'anastasia-labs',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "Anastasia Labs", website https://anastasialabs.com/',
    },
  ],
  andamio: [
    {
      id: 'a8cf0ec5-f978-4dc1-8dcd-d4c2f83c15e7',
      slug: 'andamio',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "Andamio platform by GimbaLabs", website https://www.andamio.io/',
    },
  ],
  dcspark: [
    {
      id: '172e7811-cb80-4324-9adb-049f310530b8',
      slug: 'dcspark',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "dcSpark", website https://www.dcspark.io/',
    },
  ],
  dripdropz: [
    {
      id: 'a88bacf5-cd9b-4481-b7c0-ab96aabf15f7',
      slug: 'dripdropz',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "DripDropz", website https://dripdropz.io/',
    },
  ],
  'five-binaries': [
    {
      id: '84005cb9-7d49-4dcd-a4c2-d4bc337ed795',
      slug: 'five-binaries',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "Five Binaries", website https://fivebinaries.com/',
    },
  ],
  gimbalabs: [
    {
      id: '23c8513f-9841-41a5-b256-c406d05bd0de',
      slug: 'gimbalabs',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "Gimbalabs", website https://gimbalabs.com/gimbalgrid',
    },
  ],
  'indigo-foundation': [
    {
      id: '212cd583-1d76-4347-9cd0-be82d83b0a1d',
      slug: 'indigo',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "Indigo", website http://www.indigoprotocol.io/',
    },
  ],
  'lido-nation': [
    {
      id: '1fc52cc2-94a8-4ad8-9aae-96cdd227c341',
      slug: 'lidonation',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "LIDO Nation Foundation", website https://www.lidonation.com',
    },
  ],
  'liqwid-labs': [
    {
      id: '3471554d-a19f-44df-99e8-088002281a04',
      slug: 'liqwid',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "Liqwid", website https://liqwid.finance/',
    },
  ],
  'nft-dao': [
    {
      id: '471f17b2-dfb7-4626-a2cc-263709064892',
      slug: 'nft-dao',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "NFT-DAO", website https://nft-dao.org/',
    },
  ],
  nftcdn: [
    {
      id: '66a28720-02d2-46bd-adaa-afc9fcf0e80f',
      slug: 'nftcdn',
      recordedOn: '2026-12-21',
      evidence: 'Catalyst Explorer group "nftcdn", website https://nftcdn.io/',
    },
  ],
  nufi: [
    {
      id: '127ecfde-6069-461e-b5b9-ac45bf4ac535',
      slug: 'nufi',
      recordedOn: '2026-12-21',
      evidence: 'Catalyst Explorer group "Nufi", website https://nu.fi',
    },
  ],
  photrek: [
    {
      id: 'ad9ba3b2-ff83-46d2-804d-b78bfb6fdc1d',
      slug: 'photrek',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "Photrek", website https://www.photrek.io/',
    },
  ],
  'rare-network': [
    {
      id: '628d8462-0c44-4459-bd73-e31b408d5bac',
      slug: 'rare-network',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "Rare Network", website https://rareevo.io/',
    },
  ],
  socious: [
    {
      id: 'e830d441-3e67-4a5a-84fe-ceaed101f53a',
      slug: 'socious-dao',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "Socious.io", website https://socious.io',
    },
  ],
  strica: [
    {
      id: '8487db0d-fdd8-4f82-a251-65fb97876f7a',
      slug: 'stricahq',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "StricaHQ", website https://strica.io/',
    },
  ],
  'sundaeswap-labs': [
    {
      id: '90886f64-e7b1-4995-ab33-fe26989e3ea1',
      slug: 'sundae-labs',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "Sundae Labs", website https://sundae.fi/',
    },
  ],
  wada: [
    {
      id: '06ee98cd-eaf0-4f25-bd97-f13895ed6849',
      slug: 'wada',
      recordedOn: '2026-12-21',
      evidence: 'Catalyst Explorer group "Wada", website https://www.wada.org/',
    },
  ],
  'wolfram-blockchain-labs': [
    {
      id: '05cc7017-9588-4fc9-b902-349dbaa318c5',
      slug: 'wolfram-blockchain-labs',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "Wolfram Blockchain Labs", website https://www.wolframblockchainlabs.com/',
    },
  ],
  charli3: [
    {
      id: '46d6d3b4-d3d5-404d-b62d-486ea5e546c8',
      slug: 'charlie3',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "CHARLi3", website https://charli3.io, the same domain as the entity',
    },
  ],
  dexhunter: [
    {
      id: '57ff8d2a-ab78-401a-a1ba-e8d071c1308d',
      slug: 'dexhunter',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "DexHunter", website https://www.dexhunter.io/, the same domain as the entity',
    },
  ],
  directed: [
    {
      id: '7a371d38-0482-42ef-871f-eccbfc848c9e',
      slug: 'direct-ed',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "DirectEd", website https://directed.dev/, the same domain as the entity',
    },
  ],
  'kora-labs': [
    {
      id: '584f3add-fe8a-4e13-b859-e6742d47756f',
      slug: 'adahandle',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "$handle" (website https://mint.handle.me/) is Ada Handle, the product of Kora Labs; koralabs.io names Handle',
    },
  ],
  minswap: [
    {
      id: '6b3de65b-d7a0-4831-bf61-8095f57b7c32',
      slug: 'minswaplabs',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "Minswap Labs", website https://minswap.org/, the same domain as the entity',
    },
  ],
  muesliswap: [
    {
      id: '12903089-d90b-4431-ad74-9cd6afc9e321',
      slug: 'muesliswap',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "muesliswap", website https://muesliswap.com/, the same domain as the entity',
    },
  ],
  nmkr: [
    {
      id: '963730e7-a9cd-49e3-9ceb-e13923726b33',
      slug: 'nft-maker',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "NMKR", website https://www.nmkr.io/, the same domain as the entity',
    },
  ],
  'sidan-lab': [
    {
      id: '01a0ed04-4ba0-70ad-aa2a-c2ff5a5ddcca',
      slug: 'sidan-lab',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "SIDAN Lab", website https://sidan.io, the same domain as the entity',
    },
  ],
  'sustainable-ada': [
    {
      id: '0280e5a2-73b2-4f94-a686-b86006c4a243',
      slug: 'sustainable-ada',
      recordedOn: '2026-12-21',
      evidence:
        'Catalyst Explorer group "Sustainable Ada", website https://sustainableada.com/, the same domain as the entity',
    },
  ],
  hlabs: [
    {
      id: '01a29a83-d275-7194-a178-657ea0d81c63',
      slug: 'hlabs',
      recordedOn: '2026-12-22',
      evidence:
        'Catalyst Explorer group "HLabs (Harmonic Laboratories)", website https://www.harmoniclabs.tech/, the same domain as the entity',
    },
  ],
  'atrium-lab': [
    {
      id: '59e5bd71-4b15-4f0d-8469-3023ea989685',
      slug: 'atrium-lab',
      recordedOn: '2026-12-28',
      evidence:
        'Catalyst Explorer group "Atrium Lab", website https://www.atriumlab.io/, whose proposals describe the Âtrium platform the entity builds',
    },
  ],
  taptools: [
    {
      id: '7cacf209-2f07-4dac-a231-c52992c3c1c9',
      slug: 'taptools',
      recordedOn: '2026-12-28',
      evidence:
        'Catalyst Explorer group "TapTools", website https://taptools.io, the same domain as the entity',
    },
  ],
  'newm-foundation': [
    {
      id: '76054180-f0c4-4629-ac8d-415feef8a3c3',
      slug: 'newm',
      recordedOn: '2026-12-28',
      evidence:
        'Catalyst Explorer group "NEWM", website https://newm.io/, the platform the NEWM Foundation supports',
    },
  ],
  'snek-foundation': [
    {
      id: '8f84c1ea-e01f-4c05-bd03-9007cc88ce85',
      slug: 'snek',
      recordedOn: '2026-12-28',
      evidence:
        'Catalyst Explorer group "snek", website https://www.snek.com/, the same domain as the entity; it holds the proposals of both the Snek Labs and the Snek Foundation profiles',
    },
  ],
  'voltaire-swarm': [
    {
      id: 'af2a1c2a-340b-4860-b7a9-c79ae0c55152',
      slug: 'swarm',
      recordedOn: '2026-12-28',
      evidence:
        'Catalyst Explorer group "SWARM", website https://catalystswarm.com, the group named in the entity catalogue\'s own evidence',
    },
  ],
  clarity: [
    {
      id: 'c2f63727-d21a-4d7e-9310-11304027d59c',
      slug: 'clear-contracts',
      recordedOn: '2026-12-28',
      evidence:
        'Catalyst Explorer group "Clear Contracts", website https://clearcontracts.com, the vendor the entity catalogue records as "Clarity/Clear Contracts"; 24 of its 25 proposals are by the Clarity Protocol profile',
    },
  ],
};

export function catalystGroupsFor(slug: string): readonly CatalystGroupLink[] {
  return Object.hasOwn(catalystGroups, slug) ? catalystGroups[slug] : [];
}

/** Why a proposal is tied to an entity without a group that holds it. */
export interface CatalystProposalLink {
  id: string;
  fund: string;
  title: string;
  /**
   * `profile`: the entity's own Catalyst profile is on the team. The others
   * also need one of its people as proposer. `title`: the title names the
   * entity, or an earlier or short name of it. `website`: the text cites the
   * entity's website. `summary`: the summary names the entity as the one doing
   * the work. `group`: a Catalyst Explorer group of the same people, not linked
   * as a whole, holds it. `team`: the same team account is on another linked
   * proposal that names the entity.
   */
  basis: string;
  /** Null when the profile name on Catalyst Explorer is not usable. */
  proposer: string | null;
}

/**
 * Proposals of an entity that no linked group holds, matched by hand on 28
 * December 2026. Most teams have no Catalyst Explorer group, or one that misses
 * proposals. Only the ids are used at run time; proposals are still read live.
 */
export const catalystProposalLinks: Readonly<
  Record<string, readonly CatalystProposalLink[]>
> = curated.entities;

export function catalystProposalIdsFor(slug: string): readonly string[] {
  return Object.hasOwn(catalystProposalLinks, slug)
    ? catalystProposalLinks[slug].map((link) => link.id)
    : [];
}

/** Every entity with something to read on Catalyst Explorer. */
export const catalystSlugs: readonly string[] = [
  ...new Set([
    ...Object.keys(catalystGroups),
    ...Object.keys(catalystProposalLinks),
  ]),
];

/** Whether Catalyst Explorer has anything to read for the entity. */
export function hasCatalystProposals(slug: string): boolean {
  return (
    catalystGroupsFor(slug).length > 0 ||
    catalystProposalIdsFor(slug).length > 0
  );
}
