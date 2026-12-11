'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ProposalPage } from '@/components/proposals/ProposalPage';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { onchainEnvelope } from '@/dev/fixtures/proposalOnchain';
export default function ChainFixture() {
  const [group, setGroup] = useState('intersect');
  const value = detailFromEnvelope(onchainEnvelope(group))!;
  return (
    <>
      <p className="type-caption">Sample figures · development fixture</p>
      <div className="gap-space-2 flex flex-wrap">
        {['intersect', 'amaru', 'cardano-builder-dao', 'alphagrowth'].map(
          (name) => (
            <Button key={name} onClick={() => setGroup(name)}>
              {name}
            </Button>
          ),
        )}
      </div>
      <ProposalPage
        id="onchain"
        result={{ status: 'found', value }}
        onRetry={() => {}}
      />
    </>
  );
}
