import type {
  ChangesItem,
  Claim,
  Dispute,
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
export const counts = { claims: 4, disputes: 2, changes: 1, total: 7 };
