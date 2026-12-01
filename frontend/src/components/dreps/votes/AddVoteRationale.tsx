'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { votesTabActionHref } from '@/lib/governanceReference';
import type { GovernanceReference } from '@/lib/governanceReference.types';

export function AddVoteRationale({
  reference,
  drepId,
}: {
  reference: GovernanceReference;
  drepId: string;
}) {
  const t = useTranslations('governanceReference');
  if (!['yes', 'no', 'abstain'].includes(reference.vote)) return null;
  // Legacy timeline summaries are not the authoritative synced vote contract.
  return (
    <Button variant="secondary" href={votesTabActionHref(drepId, reference.id)}>
      {t('addRationale')}
    </Button>
  );
}
