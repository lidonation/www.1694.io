'use client';
import { drepLinkPath } from '@/lib/profileTabs';
import { useTranslations } from 'next-intl';
import { Link } from '@/components/ui/Link';
import { VoterTarget } from './VoterTarget';
import type { VoterData } from '../../../types/api';

export function VoterCurrentDelegation({
  voterData,
}: {
  voterData: VoterData;
}) {
  const t = useTranslations('voter');
  const current = voterData.current_delegation;
  const row = voterData.delegationHistory.find((entry) => entry.is_current);
  let content;
  if (current.source === 'unavailable') content = <p>{t('unavailable')}</p>;
  else if (current.source === 'not_applicable')
    content = <p>{t('notApplicable')}</p>;
  else if (current.kind === 'always_abstain') content = <p>{t('abstain')}</p>;
  else if (current.kind === 'always_no_confidence')
    content = <p>{t('noConfidence')}</p>;
  else if (current.kind === 'none') content = <p>{t('notDelegated')}</p>;
  else
    content = (
      <>
        <VoterTarget
          row={{
            ...row,
            drep_id: current.drep_id ?? undefined,
            is_current: true,
          }}
        />
        {current.drep_id && (
          <Link href={drepLinkPath(current.drep_id)} arrow>
            {t('openProfile')}
          </Link>
        )}
      </>
    );
  return (
    <section
      aria-labelledby="voter-target"
      className="wide:sticky-rail min-w-0"
    >
      <h3 id="voter-target" className="type-title-md mb-space-4">
        {t('delegatesTo')}
      </h3>
      <div className="border-border-subtle bg-surface-raised rounded-medium type-body gap-space-4 p-space-5 flex min-w-0 flex-col items-start border">
        {content}
        {current.source === 'local_snapshot' && (
          <p className="type-caption text-text-secondary">{t('snapshot')}</p>
        )}
      </div>
    </section>
  );
}
