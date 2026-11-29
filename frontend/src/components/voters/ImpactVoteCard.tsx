'use client';

import { useTranslations } from 'next-intl';
import { GovernanceReferenceCard } from '@/components/governance/GovernanceReferenceCard';
import { Link } from '@/components/ui/Link';
import { useWallet } from '@/context/globalContext';
import { shortenDRepId } from '@/lib/drepListIdentity';
import { timelineVoteReference } from '@/lib/governanceReference';
import { profileTabPath } from '@/lib/profileTabs';
import type { VoterGovActions } from '../../../types/api';

/** A vote this delegation counted in, with the DRep who cast it. */
export function ImpactVoteCard({
  action,
}: {
  action: VoterGovActions['data'][number];
}) {
  const t = useTranslations('governanceReference');
  const { latestEpoch } = useWallet();
  const name = action.drep_name?.trim() || shortenDRepId(action.view ?? '');
  return (
    <GovernanceReferenceCard
      reference={timelineVoteReference(action, latestEpoch)}
      anchor={false}
      hideRationale
      drep={
        action.view ? (
          <div className="flex min-w-0 flex-col gap-1">
            <Link href={profileTabPath(action.view)}>{name}</Link>
            <span className="type-caption text-text-secondary">
              {t('whileDelegatedTo', { name })}
            </span>
          </div>
        ) : null
      }
    />
  );
}
