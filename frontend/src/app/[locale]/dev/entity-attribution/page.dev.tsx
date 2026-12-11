'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ActionOrigin } from '@/components/governance/GovernanceActionFunding';
import { ActionIdentity } from '@/components/governance/GovernanceActionIdentity';
import { ProposalPage } from '@/components/proposals/ProposalPage';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import type { EntityAttribution } from '@/lib/entityAttribution';
import action from '../../../../../cypress/fixtures/governance-action-route.json';
import { envelope } from '@/dev/fixtures/proposalDetail';

export default function EntityAttributionVerification() {
  const [present, setPresent] = useState(true);
  const entity: EntityAttribution | null = present
    ? {
        slug: 'kijani-labs',
        name: 'Kijani Labs — Community Governance Research and Development',
        status: 'claimed_wallet_linked',
        logo: null,
        tie: { basis: 'public_record', recordedOn: '2026-12-01' },
      }
    : null;
  const record = governanceActionDetailRecord.parse(action.record);
  record.identity.entity = entity;
  const detail = detailFromEnvelope(envelope)!;
  detail.record!.entity = entity;
  return (
    <div className="p-space-4 space-y-space-6 min-w-0">
      <Button variant="secondary" onClick={() => setPresent(!present)}>
        {present ? 'Remove sample entity' : 'Restore sample entity'}
      </Button>
      <div data-sample="action" className="space-y-space-5 min-w-0">
        <ActionOrigin origin={record.origin} entity={record.identity.entity} />
        <ActionIdentity record={record} />
      </div>
      <div data-sample="proposal" className="min-w-0">
        <ProposalPage
          id="20"
          result={{ status: 'found', value: detail }}
          onRetry={() => {}}
        />
      </div>
    </div>
  );
}
