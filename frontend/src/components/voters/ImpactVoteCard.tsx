'use client';

import { useTranslations } from 'next-intl';
import { GovernanceTallyRows } from '@/components/governance/GovernanceTallyRows';
import { GovernanceReferenceCard } from '@/components/governance/GovernanceReferenceCard';
import { Link } from '@/components/ui/Link';
import { useWallet } from '@/context/globalContext';
import { shortenDRepId } from '@/lib/drepListIdentity';
import { sourceLanguage } from '@/lib/sourceLanguage';
import {
  timelineVoteReference,
  votesTabActionHref,
} from '@/lib/governanceReference';
import { drepLinkPath } from '@/lib/profileTabs';
import type { VoterGovActions } from '../../../types/api';

/** A vote this delegation counted in, with the DRep who cast it. */
export function ImpactVoteCard({
  action,
}: {
  action: VoterGovActions['data'][number];
}) {
  const t = useTranslations('impact');
  const v = useTranslations('voter');
  const { latestEpoch } = useWallet();
  const name = action.drep_name?.trim() || shortenDRepId(action.view ?? '');
  const reference = timelineVoteReference(action, latestEpoch);
  const counted = action.row_kind === 'counted';
  if (counted) {
    reference.votedAt = null;
    reference.votedEpoch = null;
    reference.voteTxHash = null;
    reference.rationale = null;
  }
  const period = action.delegation_period;
  let periodText = t('datesUnconfirmed');
  if (period?.usable && period.start_epoch !== null) {
    periodText =
      period.end_epoch === null
        ? t('sinceEpoch', { start: period.start_epoch })
        : t('epochRange', { start: period.start_epoch, end: period.end_epoch });
  }
  const optionName = v(
    period?.kind === 'always_no_confidence' ? 'noConfidence' : 'abstain',
  );
  // Each catalog quotes the automatic option with its own quotation marks.
  const line = t(counted ? 'automaticPeriodLine' : 'periodLine', {
    name: counted ? optionName : name,
    period: periodText,
  });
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
        counted || action.view ? (
          <div className="gap-space-1 flex min-w-0 flex-col">
            {!counted && action.view && (
              <Link href={drepLinkPath(action.view)}>
                <span translate="no" lang={sourceLanguage(name)}>
                  {name}
                </span>
              </Link>
            )}
            <span className="type-caption text-text-secondary">
              {line}
              {counted ? ` · ${t('nobodyCast')}` : ''}
            </span>
            {!counted && action.view && (
              <Link
                href={votesTabActionHref(action.view, reference.id)}
                aria-label={t('rationaleName', {
                  name,
                  action: reference.title ?? reference.id,
                })}
              >
                {t('rationale')}
              </Link>
            )}
          </div>
        ) : null
      }
    />
  );
}
