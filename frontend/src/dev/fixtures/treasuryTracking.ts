import type {
  MilestoneText,
  ProjectEvidence,
  TrackedMilestone,
} from '@/lib/treasuryTracking';

const instance = '9e65e4ed7d6fd86fc4827d2b45da6d2c601fb920e8bfd794b8ecc619';
const usdm =
  'c48cbb3d5e57ed56e276bc45f99ab39abe94e6cd7ac39fb402da47ad0014df105553444d';
const source = {
  name: 'Cardano treasury contracts',
  url: 'https://example.com/chain',
  readAt: '2026-12-27',
};
const note = 'Read from the chain.';
const missing = (reason: string) => ({
  availability: 'not published' as const,
  reason,
});
const measured = (value: number) => ({
  availability: 'measured' as const,
  value,
  unit: 'ADA' as const,
  source,
  mark: 'verified' as const,
  note,
  scanned: 'Every transaction of the matched treasury contracts.',
});

type Row = [
  position: number,
  label: string,
  ada: string,
  state: TrackedMilestone['state'],
  claimFrom: string,
  txHash: string,
  changedAt: string,
];
/** Project ER-0004a-25 as recorded on Mainnet up to block 14,366,359. It repeats three labels. */
const rows: Row[] = [
  [
    1,
    'm-0',
    '50000',
    'paid',
    '2025-08-21T23:00:00.000Z',
    'a58458cd9b25c1be615150d7057a70ffa0d46bb5a962bc1d3d12a14c006ea1f1',
    '2025-12-08T12:54:50.000Z',
  ],
  [
    2,
    'm-1',
    '10000',
    'cancelled',
    '2025-12-30T00:00:00.000Z',
    'b98aff068d434c312858f3fe6947e9a628ec4be752d28e1726ba4ac3c1dd3cff',
    '2026-07-07T15:06:20.000Z',
  ],
  [
    3,
    'm-2',
    '10000',
    'cancelled',
    '2026-02-28T00:00:00.000Z',
    'b98aff068d434c312858f3fe6947e9a628ec4be752d28e1726ba4ac3c1dd3cff',
    '2026-07-07T15:06:20.000Z',
  ],
  [
    4,
    'm-3',
    '15000',
    'cancelled',
    '2026-07-29T23:00:00.000Z',
    'b98aff068d434c312858f3fe6947e9a628ec4be752d28e1726ba4ac3c1dd3cff',
    '2026-07-07T15:06:20.000Z',
  ],
  [
    5,
    'm-4',
    '10000',
    'cancelled',
    '2026-08-29T23:00:00.000Z',
    'b98aff068d434c312858f3fe6947e9a628ec4be752d28e1726ba4ac3c1dd3cff',
    '2026-07-07T15:06:20.000Z',
  ],
  [
    6,
    'm-5',
    '5000',
    'cancelled',
    '2026-09-29T23:00:00.000Z',
    'b98aff068d434c312858f3fe6947e9a628ec4be752d28e1726ba4ac3c1dd3cff',
    '2026-07-07T15:06:20.000Z',
  ],
  [
    7,
    'm-6',
    '40000',
    'paid',
    '2025-08-21T23:00:00.000Z',
    'a58458cd9b25c1be615150d7057a70ffa0d46bb5a962bc1d3d12a14c006ea1f1',
    '2025-12-08T12:54:50.000Z',
  ],
  [
    8,
    'm-7',
    '9000',
    'cancelled',
    '2025-12-30T00:00:00.000Z',
    'b98aff068d434c312858f3fe6947e9a628ec4be752d28e1726ba4ac3c1dd3cff',
    '2026-07-07T15:06:20.000Z',
  ],
  [
    9,
    'm-8',
    '1000',
    'replaced',
    '2026-02-28T00:00:00.000Z',
    'c82a652e81ead02a6d35da1c633fd66e8585d355d2617053059b0e6207952b3a',
    '2026-07-02T20:51:58.000Z',
  ],
  [
    10,
    'm-9',
    '100000',
    'paid',
    '2025-08-21T23:00:00.000Z',
    'a58458cd9b25c1be615150d7057a70ffa0d46bb5a962bc1d3d12a14c006ea1f1',
    '2025-12-08T12:54:50.000Z',
  ],
  [
    11,
    'm-10',
    '30000',
    'paid',
    '2025-11-30T00:00:00.000Z',
    '34dec690737ed12f7f7af9694806d945b4bef838df89ee69499499d619dba2af',
    '2026-05-13T15:45:25.000Z',
  ],
  [
    12,
    'm-11',
    '30000',
    'replaced',
    '2025-12-30T00:00:00.000Z',
    'c82a652e81ead02a6d35da1c633fd66e8585d355d2617053059b0e6207952b3a',
    '2026-07-02T20:51:58.000Z',
  ],
  [
    13,
    'm-12',
    '30000',
    'replaced',
    '2026-01-30T00:00:00.000Z',
    'c82a652e81ead02a6d35da1c633fd66e8585d355d2617053059b0e6207952b3a',
    '2026-07-02T20:51:58.000Z',
  ],
  [
    14,
    'm-13',
    '10000',
    'replaced',
    '2026-02-28T00:00:00.000Z',
    'c82a652e81ead02a6d35da1c633fd66e8585d355d2617053059b0e6207952b3a',
    '2026-07-02T20:51:58.000Z',
  ],
  [
    15,
    'm-8',
    '998',
    'cancelled',
    '2026-02-28T00:00:00.000Z',
    'b98aff068d434c312858f3fe6947e9a628ec4be752d28e1726ba4ac3c1dd3cff',
    '2026-07-07T15:06:20.000Z',
  ],
  [
    16,
    'm-11',
    '70000',
    'paid',
    '2026-07-15T00:00:00.000Z',
    '0d73fead9bbc84c13fed3fce648215180b4fc1c15ae34d4e4afa1ab894963c47',
    '2026-08-14T12:55:44.000Z',
  ],
  [
    17,
    'm-12',
    '1',
    'cancelled',
    '2026-01-30T00:00:00.000Z',
    'b98aff068d434c312858f3fe6947e9a628ec4be752d28e1726ba4ac3c1dd3cff',
    '2026-07-07T15:06:20.000Z',
  ],
  [
    18,
    'm-13',
    '1',
    'cancelled',
    '2026-02-28T00:00:00.000Z',
    'b98aff068d434c312858f3fe6947e9a628ec4be752d28e1726ba4ac3c1dd3cff',
    '2026-07-07T15:06:20.000Z',
  ],
];
export const er0004a: TrackedMilestone[] = rows.map(
  ([position, id, amount, state, claimFrom, txHash, changedAt]) => ({
    position,
    id,
    asset: 'ADA',
    amount,
    state,
    claimFrom,
    changedAt,
    txHash,
  }),
);
const noText: Omit<MilestoneText, 'position'> = {
  description: null,
  acceptanceCriteria: null,
  evidenceRequired: true,
  pauseReason: null,
  pauseResolution: null,
  resumeReason: null,
  submissions: [],
  approvals: [],
};
/** Every form that Sundae's text takes, read a day before the figures. */
export const evidence: ProjectEvidence = {
  readAt: '2026-12-26T03:00:00.000Z',
  milestones: [
    {
      ...noText,
      position: 1,
      description: 'MS16.2 - Alpha version of the backend',
      acceptanceCriteria:
        'Release in the open source repository.\nLive version on a testnet, <b>with a rough UI</b>.',
      pauseReason: 'No MAFs submitted',
      resumeReason: 'Evidence reviewed and uploaded.',
      submissions: [
        {
          date: '2026-09-02T10:42:26.000Z',
          description: 'Signed acceptance form',
          files: [
            {
              label: 'IOE_MS16.2_MAF_signed',
              url: 'ipfs://bafybeie4hnbuvkrjjfwy6k72325l3t2ph4t2ptkjhoh2zqegb5y634akie',
            },
            { label: 'Report', url: 'https://drive.google.com/file/d/1/view' },
            { label: 'Script', url: 'javascript:alert(1)' },
            { label: null, url: 'http://example.com/plain' },
          ],
        },
      ],
      approvals: [
        {
          decision: 'Approved',
          reason: 'Evidence reviewed and approved.',
          signerKeyHash:
            '69463ff5fe094dd65ef41de954edf61ce3cd6d3e9861060dbbc434fd',
          date: '2026-09-02T14:55:52Z',
        },
      ],
    },
    { ...noText, position: 2, evidenceRequired: false },
    { ...noText, position: 3 },
    {
      ...noText,
      position: 4,
      pauseReason: 'No MAF Submitted',
      pauseResolution: 'MAF to be submitted',
      resumeReason: 'About an older pause',
    },
  ],
};
export const READ_AT = '2026-12-27T09:15:00.000Z';
export const reading = (
  state: 'current' | 'stale' | 'unbalanced' | 'not-read' | 'off' = 'current',
) => ({
  state,
  readAt: state === 'not-read' || state === 'off' ? null : READ_AT,
  block: state === 'not-read' || state === 'off' ? null : 14366359,
});
const project = {
  id: 'ER-0004a-25',
  instance,
  title: 'Product Committee - Local Gatherings, Business Calls, Workshops',
  currency: 'ADA',
  source,
  projectUrl: `https://treasury.sundae.fi/budgets/${instance}/project/ER-0004a-25`,
  link: 'matched' as const,
  note,
  sharedWith: [] as string[],
  milestones: er0004a,
  evidence: evidence as ProjectEvidence | null,
};
const ada = (state: 'current' | 'stale' = 'current') => ({
  mode: 'ada' as const,
  availability: 'measured' as const,
  matched: true,
  contracts: [project],
  parts: { paid: 290000, scheduled: 0, paused: 0, cancelled: 60000 },
  noMatchedContract: measured(7000),
  basis: 'project' as const,
  reading: reading(state),
  wholeContracts: [],
});
const stablecoinMilestones: TrackedMilestone[] = (
  ['paid', 'scheduled', 'scheduled', 'paused'] as const
).flatMap((state, i) =>
  [
    { asset: 'ADA', amount: '1.18956' },
    { asset: 'USDM', amount: '18474.4974' },
  ].map((pays) => ({
    ...pays,
    id: `MS-${i + 1}`,
    position: i + 1,
    state,
    claimFrom: `202${i === 2 ? 9 : 6}-08-0${i + 1}T00:00:00.000Z`,
    changedAt: '2026-08-20T10:00:00.000Z',
    txHash: String(i + 1).repeat(64),
  })),
);
const unavailable = (
  basis:
    | 'project'
    | 'contract'
    | 'wallet'
    | 'unmatched'
    | 'unknown-contract'
    | 'not-enacted',
  at: ReturnType<typeof reading> | null = null,
) => ({
  mode: 'unavailable' as const,
  availability: 'not imported' as const,
  reason: 'The API gives its reason in English only.',
  matched: false,
  contracts: [] as (typeof project)[],
  noMatchedContract: missing('No project.'),
  basis,
  reading: at,
  wholeContracts: [] as (typeof amaruMarketing)[],
});
/** The Amaru 2025 marketing contract, with a token that has no known ticker. */
const amaruMarketing = {
  instanceId: '75310aa236524e241ff5f526bf3f7f5e164646579de9b600c080ec6e',
  label: 'Amaru Marketing' as string | null,
  registryTx: 'a'.repeat(64),
  reading: reading(),
  assets: [
    {
      unit: 'lovelace',
      ticker: 'ADA',
      decimals: 6,
      received: '100000000000',
      otherIn: '15855930',
      movedIn: '0',
      paid: '0',
      sentOut: '60250000000',
      movedOut: '0',
      depositOut: '0',
      returned: '39750000000',
      held: '15855930',
    },
    {
      unit: usdm,
      ticker: 'USDM',
      decimals: 6,
      received: '0',
      otherIn: '50445080578',
      movedIn: '0',
      paid: '0',
      sentOut: '50000000000',
      movedOut: '0',
      depositOut: '0',
      returned: '0',
      held: '445080578',
    },
    {
      unit: 'f0ff48bbb7bbe9d59a40f1ce90e9e9d0ff5002ec48f232b49ca0fb9a000de1406d61726b6574696e6740616d617275',
      ticker:
        'f0ff48bbb7bbe9d59a40f1ce90e9e9d0ff5002ec48f232b49ca0fb9a000de1406d61726b6574696e6740616d617275',
      decimals: 0,
      received: '0',
      otherIn: '1',
      movedIn: '0',
      paid: '0',
      sentOut: '0',
      movedOut: '0',
      depositOut: '0',
      returned: '0',
      held: '1',
    },
  ] as
    | {
        unit: string;
        ticker: string;
        decimals: number;
        received: string;
        otherIn: string;
        movedIn: string;
        paid: string;
        sentOut: string;
        movedOut: string;
        depositOut: string;
        returned: string;
        held: string;
      }[]
    | null,
  uncollected: '0' as string | null,
  reason: null as string | null,
};
export const wholeContract = () => amaruMarketing;

/** Every page state of #864, as the API sends it. */
export const trackedDistributions = {
  ada: ada(),
  stale: ada('stale'),
  shared: {
    ...ada(),
    contracts: [{ ...project, sharedWith: [`${'b'.repeat(64)}#2`] }],
    noMatchedContract: missing('Shared.'),
  },
  stablecoin: {
    ...ada(),
    mode: 'milestones' as const,
    contracts: [
      { ...project, currency: 'USDM', milestones: stablecoinMilestones },
    ],
    completed: 1,
    total: 4,
    parts: undefined,
    noMatchedContract: missing('Paid in a stablecoin.'),
  },
  contract: {
    ...unavailable('contract', reading()),
    wholeContracts: [amaruMarketing],
  },
  wallet: unavailable('wallet'),
  unmatched: unavailable('unmatched'),
  'unknown-contract': unavailable('unknown-contract'),
  'not-enacted': unavailable('not-enacted'),
  unbalanced: unavailable('project', reading('unbalanced')),
  'not-read': unavailable('project', reading('not-read')),
  off: unavailable('project', reading('off')),
};
export type TrackedState = keyof typeof trackedDistributions;
/** The same states on a proposal's record. With nothing read, the API sends no return either. */
export function trackedProposal(state: TrackedState) {
  const distribution = trackedDistributions[state];
  const unread =
    distribution.mode === 'unavailable' && distribution.basis !== 'contract';
  return {
    distribution,
    ...(unread ? { returned: missing('No figure.') } : {}),
  };
}

const trackingState = {
  project: 'project',
  contract: 'contract',
  wallet: 'wallet',
  unmatched: 'unmatched',
  'unknown-contract': 'unmatched',
  'not-enacted': 'unmatched',
} as const;
/** The treasury card of the action page in one of those states. */
export function trackedTreasury(state: TrackedState) {
  const distribution = trackedDistributions[state];
  const { basis } = distribution;
  const listed = basis === 'project';
  return {
    withdrawals: [
      {
        address: `stake1${'x'.repeat(53)}`,
        amountLovelace: '357000000000',
        isScript: basis !== 'wallet',
      },
    ],
    withdrawalsAvailability: 'measured' as const,
    awarded: {
      availability: 'measured' as const,
      amountLovelace: '357000000000',
    },
    distributed:
      state === 'ada' || state === 'stale'
        ? measured(290000)
        : missing('No figure.'),
    returned:
      listed && distribution.mode !== 'unavailable'
        ? {
            availability: 'not attributable' as const,
            reason: 'Shared contract.',
            scope: 'cycle' as const,
            figure: measured(23178772),
          }
        : missing('No figure.'),
    distribution: {
      parts: null,
      completed: null,
      total: null,
      reason: '',
      ...distribution,
    },
    tracking: {
      state: trackingState[basis],
      matches:
        basis === 'project'
          ? [{ instanceId: instance, projectId: project.id, vendor: null }]
          : [],
    },
    netChangeLimit: null,
  };
}
