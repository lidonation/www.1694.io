import type {
  ChangesItem,
  Claim,
  Dispute,
  PlutusItem,
  ReviewEntity,
} from '@/services/requests/reviewer';

/** Review API answers in #614's shapes, with the boards' sample data. */
export const reviewer = 'stake1u8rvqreviewerxxxxxxxxxxxxxxq4lnz';
export const kijani: ReviewEntity = {
  id: 'ent_kijani',
  slug: 'kijani-labs',
  name: 'Kijani Labs',
  kind: 'company',
  initials: 'KL',
  logo: null,
  managers: 0,
  domain: 'kijanilabs.example',
};
export const openLedger: ReviewEntity = {
  ...kijani,
  id: 'ent_open_ledger',
  slug: 'open-ledger-tools',
  name: 'Open Ledger Tools',
  kind: 'open_source_project',
  initials: 'OL',
  managers: 1,
  domain: 'openledger.example',
};
export const claimId = '854e0ad6-488f-4efb-81f9-41b45bd390d2';
export const otherClaimId = '1b0a3c6e-9d2f-4a51-8c7e-3f6b2d9e0a14';
export const claim: Claim = {
  id: claimId,
  entityId: kijani.id,
  state: 'submitted',
  queueState: 'submitted',
  name: 'Amina Otieno',
  role: 'Operations lead',
  email: 'amina@kijanilabs.example',
  emailConfirmedAt: '2026-12-03T11:42:00Z',
  emailLinkSentAt: null,
  emailLinkExpiresAt: null,
  code: '1694-claim-7Q4K-M2XD',
  publishedCodeUrl: 'https://kijanilabs.example/news/1694-claim',
  note: 'I run operations and the shared mailbox.',
  stakeKey: 'stake1uxmsp56claimantxxxxxxxxxxxxxx5xe6x',
  submittedAt: '2026-12-03T10:00:00Z',
  reviewStartedAt: null,
  reviewStartedBy: null,
  decidedAt: null,
  reason: null,
  entity: kijani,
};
export const inReview: Claim = {
  ...claim,
  state: 'in_review',
  queueState: 'in_review',
  reviewStartedAt: '2026-12-05T09:00:00Z',
  reviewStartedBy: reviewer,
};
export const unconfirmed: Claim = {
  ...claim,
  id: otherClaimId,
  queueState: 'waiting_for_email',
  name: 'Tomás Ferreira',
  emailConfirmedAt: null,
  emailLinkSentAt: '2026-12-04T08:00:00Z',
  emailLinkExpiresAt: '2026-12-05T08:00:00Z',
};
export const disputeId = 'dsp_6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';
export const dispute: Dispute = {
  reference: disputeId,
  entityId: kijani.id,
  state: 'open',
  subject: 'wrong_wallet',
  text: 'The second wallet is the deposit return address of another author&#39;s action.',
  email: 'reader@example.org',
  account: null,
  submittedAt: '2026-12-02T10:00:00Z',
  closedAt: null,
  outcome: null,
  changed: null,
  entity: { ...kijani, managers: 2 },
};
const change = {
  entityId: kijani.id,
  submittedAt: '2026-12-04T10:00:00Z',
  state: 'pending' as const,
  decidedAt: null,
  reason: null,
};
export const changes: ChangesItem = {
  entity: kijani,
  checkedDomains: ['kijanilabs.example'],
  submittedAt: '2026-12-04T10:00:00Z',
  changes: [
    {
      ...change,
      id: '0b9b1b0e-1111-4c1a-9a51-000000000001',
      field: 'name',
      oldValue: 'Kijani Labs',
      newValue: 'Kijani Labs Ltd',
    },
    {
      ...change,
      id: '0b9b1b0e-1111-4c1a-9a51-000000000002',
      field: 'website',
      oldValue: 'https://kijanilabs.example',
      newValue: 'https://kijani.example',
    },
    {
      ...change,
      id: '0b9b1b0e-1111-4c1a-9a51-000000000003',
      field: 'logo',
      oldValue: null,
      newValue: {
        light: '/entity-logos/9f1d',
        dark: '/entity-logos/9f1d',
        permission:
          'I have the right to use this logo, and 1694.io may show it.',
      },
    },
  ],
};
export const counts = {
  ties: 0,
  treasury: 0,
  kinds: 0,
  claims: 4,
  disputes: 2,
  changes: 1,
  plutus: 1,
  total: 8,
};
export const plutusId = '7d2b6c1e-5a3f-4e8b-9c0d-1f2e3a4b5c6d';
export const otherPlutusId = '2f8e4a6c-1b3d-4f5a-8e7c-9d0b1a2c3e4f';
const actionHash =
  '5a1f0c3e9b7d2a4f6e8c1b3d5f7a9c2e4b6d8f0a1c3e5b7d9f2a4c6e8b0de2c9';
/** The boards' Plutus item: Open Ledger Tools, waiting since 3 December 2026. */
export const plutus: PlutusItem = {
  id: plutusId,
  entity: { id: openLedger.id, name: openLedger.name, slug: openLedger.slug },
  action: {
    ref: `${actionHash}#0`,
    id: 'gov_action1q8wl0vexamplexxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxa7tfz',
    title: 'Treasury withdrawal: Open Ledger Tools, 2027 maintenance',
    stakeAddress: 'stake17q9xk3dexamplexxxxxxxxxxxxxxxxxxxxxxxxxxpl0m4c2',
  },
  transaction: {
    hash: '9c41e2a7d3f5b8c0e2a4f6b8d0c2e4a6f8b0d2c4e6a8f0b2d4c6e8a0f2b4b07d',
    index: 3,
    blockHeight: 11482906,
    blockTime: '2026-12-03T14:08:00Z',
    metadata: {
      '1694': {
        entity: openLedger.id,
        action: [actionHash, 0],
        nonce: '041608b12596a19178d9434cf1a2c4bc',
      },
    },
  },
  script: {
    hash: 'a3f9c0d2e4b6a8c0d2e4f6a8b0c2d4e6f8a0b2c4d6e8f0a2b441be77',
    version: 'plutusV3',
    size: 2184,
    cbor: '5908850100003232323232323223225333004323232323253330093370e90011',
    explorerUrl:
      'https://preview.cardanoscan.io/transaction/9c41e2a7d3f5b8c0e2a4f6b8d0c2e4a6f8b0d2c4e6a8f0b2d4c6e8a0f2b4b07d',
  },
  issuedAt: '2026-12-02T18:40:00Z',
  foundAt: '2026-12-03T14:08:00Z',
};
