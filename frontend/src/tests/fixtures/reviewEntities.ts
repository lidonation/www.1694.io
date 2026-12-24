import { openLedger, claimId } from './review';

export const linkId = 'c0d0e0f0-1111-4111-8111-111111111111';
export const actionRef = `${'a'.repeat(64)}#0`;
export const linkedDRepId =
  'drep1ydpfkyjxzeqvalf6fgvj7lznrk8kcmfnvy9hyl6gr6ez6wgsjaelx';
/** The same script DRep in its CIP-105 spelling. */
export const legacyDRepId =
  'drep_script1g2d3y3skgr806wj2ryhhc5ca3akx6vmppde87jq7kgknj5wf0ec';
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
  dreps: [
    {
      id: linkedDRepId,
      basis: 'public_record' as const,
      recordedOn: '2026-12-24',
      evidence: 'Its own site gives this ID\nhttps://example.test/drep',
    },
  ],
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
