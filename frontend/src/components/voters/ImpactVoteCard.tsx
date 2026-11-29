'use client';

import { useTranslations } from 'next-intl';
import { GovernanceTallyRows } from '@/components/governance/GovernanceTallyRows';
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
  const reference = timelineVoteReference(action, latestEpoch);
  return (
    <GovernanceReferenceCard
      reference={reference}
      anchor={false}
      tally={
        <GovernanceTallyRows
          tally={action}
          infoAction={reference.type === 'info_action'}
        />
      }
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
