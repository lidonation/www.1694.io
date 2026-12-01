'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { VoteRationaleModal } from '@/components/molecules/VoteRationaleModal';
import { Button } from '@/components/ui/Button';
import { actionParts } from '@/lib/external/urls';
import type { GovernanceReference } from '@/lib/governanceReference.types';

export function AddVoteRationale({
  reference,
  drepId,
}: {
  reference: GovernanceReference;
  drepId: string;
}) {
  const t = useTranslations('governanceReference');
  const [open, setOpen] = useState(false);
  let target: ReturnType<typeof actionParts>;
  try {
    target = actionParts(reference.link);
  } catch {
    return null;
  }
  if (!/^[a-fA-F0-9]{64}$/.test(target.txHash)) return null;
  const vote = {
    yes: 'Yes',
    no: 'No',
    abstain: 'Abstain',
    notVoted: null,
    countedAbstain: null,
    countedYes: null,
    countedNo: null,
  }[reference.vote];
  if (!vote) return null;
  return (
    <div>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t('addRationale')}
      </Button>
      <VoteRationaleModal
        mode="edit"
        open={open}
        onClose={() => setOpen(false)}
        extraData={{
          vote,
          voteTxHash: target.txHash,
          voteTxIndex: target.index,
          voterId: drepId,
          isOwner: true,
        }}
      />
    </div>
  );
}
