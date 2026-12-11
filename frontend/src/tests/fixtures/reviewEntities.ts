import { openLedger, claimId } from './review';

export const linkId = 'c0d0e0f0-1111-4111-8111-111111111111';
export const actionRef = `${'a'.repeat(64)}#0`;
export const reviewEntityDetail = {
  entity: openLedger,
  status: 'claimed_wallet_linked' as const,
  waiting: { claims: 1, changes: 0, ties: 2 },
  linksInForce: [
    {
      id: linkId,
      stakeAddress: 'stake_test1uqexample',
      action: {
        ref: actionRef,
        id: 'gov_action1example',
        title: 'Work plan for 2027',
      },
      method: 'signed_message' as const,
      state: 'linked' as const,
      provedAt: '2026-11-20T12:00:00Z',
      sharedWithActions: 0,
    },
  ],
  endedLinks: [],
  managers: [
    {
      claimId,
      name: 'Amina Otieno',
      role: 'Operations lead',
      approvedAt: '2026-11-14T12:00:00Z',
    },
  ],
  actions: [
    {
      ref: actionRef,
      id: 'gov_action1example',
      title: 'Work plan for 2027',
      basis: 'action_metadata' as const,
      recordedOn: '2026-11-18',
    },
  ],
  untiedActions: [],
};
export const entitiesPage = {
  data: [
    {
      entity: openLedger,
      linksInForce: 1,
      waiting: reviewEntityDetail.waiting,
    },
  ],
  totalPages: 1,
};
