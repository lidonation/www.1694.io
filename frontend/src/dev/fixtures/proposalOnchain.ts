import { envelope } from '@/dev/fixtures/proposalDetail';
import { canonicalActionId } from '@/lib/external/urls';
import { er0004a, reading } from './treasuryTracking';
const source = {
  name: 'Chain reader',
  url: 'https://example.com/chain',
  readAt: '2026-11-19',
};
const figure = (value: number) => ({
  availability: 'measured' as const,
  value,
  unit: 'ADA' as const,
  source,
  note: 'Read from the chain.',
});
const fixtureKind: Record<string, string> = {
  'cardano-builder-dao': 'award',
  alphagrowth: 'programme',
};
export const onchainEnvelope = (group = 'intersect') => ({
  data: null,
  record: {
    ...envelope.record,
    id: 'onchain',
    title: '₳ Funding for libraries',
    kind: fixtureKind[group] ?? 'proposal',
    group: { slug: group, name: group, mechanism: { kind: 'none-published' } },
    requested: figure(100),
    awarded: figure(100),
    paid:
      group === 'amaru'
        ? { availability: 'not published', reason: 'Payments not public' }
        : figure(25),
    steps: [
      {
        position: 1,
        key: 'submitted',
        label: 'Submission',
        where: 'off-chain',
        detail: 'Published application',
        state: 'reached',
      },
      {
        position: 2,
        key: 'ratified',
        label: 'Ratification',
        where: 'on-chain',
        detail: 'Vote recorded',
        state: 'at this step',
      },
      {
        position: 3,
        key: 'contract',
        label: 'Contract completed',
        where: 'dao-contract',
        detail: 'Contract payments',
        state: 'not reached',
      },
    ],
    vendor: { value: 'Library vendor' },
    administrator: 'Treasury administrator',
    action:
      group === 'cardano-builder-dao'
        ? null
        : {
            id: canonicalActionId({ id: 'a'.repeat(64), index: 1 }),
            txHash: 'a'.repeat(64),
            certIndex: 1,
            title: '₳ Funding for libraries',
            governanceType: 'treasury_withdrawals',
            status: 'enacted',
            depositLovelace: '100000000000',
            metadata: {
              url: 'https://example.com/' + 'anchor'.repeat(24),
              hash: 'b'.repeat(64),
            },
            withdrawalsAvailability: 'measured',
            withdrawals: [
              {
                address: 'stake1' + 'x'.repeat(100),
                amountLovelace: '100000000',
                isScript: true,
              },
              {
                address: 'stake1' + 'y'.repeat(100),
                amountLovelace: '200000000',
                isScript: false,
              },
            ],
            lifecycle: {
              submission: { epoch: 500, date: '2026-01-01' },
              ratification: { epoch: 501, date: null },
              enactment: { epoch: 502, date: '2026-01-11' },
            },
            votingBodies: ['drep', 'committee', 'spo'],
            tallyState: 'final',
            tallies: ['drep', 'committee', 'spo'].map((body) => ({
              body,
              yes: 7,
              no: 2,
              abstain: 1,
              yesStakeLovelace: '7',
              noStakeLovelace: '2',
              abstainStakeLovelace: '1',
              yesPercentage: 77.78,
              noPercentage: 22.22,
              explicitNoPercentage: null,
              threshold: body === 'drep' ? 67 : 66.67,
              membersSeated: 10,
              seatedYes: 7,
              seatedNo: 2,
              seatedAbstain: 1,
              seatedNotVoted: null,
              availability: [],
            })),
          },
    recipientAddress: 'stake1' + 'z'.repeat(100),
    distributionTransaction: 'c'.repeat(64),
    lumpSumAction: {
      availability: 'not imported',
      id: 'd'.repeat(64) + '#0',
      reason: 'Not indexed',
    },
    distribution: {
      mode: 'ada',
      availability: 'measured',
      matched: true,
      contracts: [
        {
          id: 'EC-0001-25',
          currency: 'ADA',
          source,
          projectUrl: `https://treasury.sundae.fi/budgets/${'e'.repeat(56)}/project/EC-0001-25`,
          link: 'matched',
          note: 'Matched by recipient.',
          milestones: er0004a.slice(0, 3),
        },
      ],
      basis: 'project',
      reading: reading(),
      wholeContracts: [],
      parts: { paid: 25, scheduled: 25, paused: 10, cancelled: 10 },
      noMatchedContract: figure(30),
    },
    returned:
      group === 'intersect'
        ? {
            availability: 'not attributable',
            reason: 'Shared contract sweep',
            scope: 'cycle',
            figure: { ...figure(23178772), scanned: 'Shared contract returns' },
          }
        : {
            ...figure(group === 'amaru' ? 920400 : 0),
            scanned:
              'Two distribution transactions; other transactions were not scanned.',
          },
    sources: [source],
    roundReportedFigures: [],
  },
});
