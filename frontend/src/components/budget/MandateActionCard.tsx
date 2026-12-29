'use client';

import { type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Money, moneyValues } from '@/components/formatting/Money';
import { GovernanceReferenceCard } from '@/components/governance/GovernanceReferenceCard';
import { GovernanceTallyRows } from '@/components/governance/GovernanceTallyRows';
import { Link } from '@/components/ui/Link';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { DateValue } from '@/components/formatting/Values';
import { referenceStatus, referenceType } from '@/lib/governanceReference';
import type { GovernanceReference } from '@/lib/governanceReference.types';
import { canonicalActionId } from '@/lib/external/urls';
import type { MandateActionField } from '@/lib/mandateAction';
import { instant, lovelaceAdaValue } from '@/lib/valueFormatters';

export function MandateActionCard({
  mandate,
  compact = false,
}: {
  /** Already validated at the API boundary (`mandateActionField`). */
  mandate: MandateActionField | undefined;
  compact?: boolean;
}) {
  const t = useTranslations('mandateAction');
  const voting = useTranslations('governanceReference.votingCenter');
  if (mandate === null || mandate === undefined) return null;
  if (
    mandate.availability === 'unreadable' ||
    mandate.availability === 'unavailable'
  )
    return (
      <section className="border-border-subtle bg-surface-raised rounded-large gap-space-3 p-space-4 flex flex-col border">
        <h2 className="type-title-sm">{t('heading')}</h2>
        <p>{t('invalid')}</p>
      </section>
    );
  const action = mandate.availability === 'imported' ? mandate.action : null;
  const missingId = mandate.availability === 'not imported' ? mandate.id : '';
  const link = action
    ? { id: action.id, txHash: action.txHash, index: action.certIndex }
    : { id: missingId };
  let id = link.id;
  try {
    id = canonicalActionId(link);
  } catch {
    /* An unindexed source identity may not yet be a canonical action ID. */
  }
  const votingId = canonicalGovernanceActionId(id);
  const type = referenceType(action?.governanceType);
  const status = referenceStatus(
    action?.status === 'voting' ? 'voting_open' : action?.status,
  );
  const reference: GovernanceReference = {
    id,
    link,
    found: true,
    vote: 'notVoted',
    type,
    status,
    title: action?.title?.trim() ? action.title : null,
    openUntilEpoch: action?.expirationEpoch ?? null,
    votedAt: null,
    votedEpoch: null,
    voteTxHash: null,
    rationale: null,
  };
  const treasury = type === 'treasury_withdrawals';
  const tally = action
    ? {
        ...action,
        votingBodies: action.votingBodies?.filter(
          (body) => !treasury || body !== 'spo',
        ),
      }
    : null;
  const drep = tally?.votingBodies?.includes('drep')
    ? action?.tallies?.find((row) => row.body === 'drep')
    : null;
  const amount = action?.withdrawalTotalLovelace;
  const adaAmount = lovelaceAdaValue(amount);
  const enacted = action?.enactedEpoch ?? null;
  let meaning: ReactNode = t('notEnacted');
  if (type === 'info_action') meaning = t('infoMeaning');
  else if (enacted !== null && treasury)
    meaning =
      adaAmount === null
        ? t('enactedWithdrawalUnknown', { epoch: enacted })
        : t.rich('enactedWithdrawn', {
            epoch: enacted,
            ...moneyValues({
              amount: { value: adaAmount, context: 'signing' },
            }),
          });
  else if (enacted !== null) meaning = t('enacted', { epoch: enacted });
  const lifecycle = (key: 'submission' | 'end') => {
    let label: 'submitted' | 'ended' | 'votingEnds' = 'submitted';
    if (key === 'end')
      label = status === 'voting_open' ? 'votingEnds' : 'ended';
    const point = action?.lifecycle?.[key];
    let value: ReactNode = t('undatedNoEpoch');
    if (instant(point?.date))
      value = <DateValue value={point?.date} epoch={point?.epoch} />;
    else if (point?.epoch !== null && point?.epoch !== undefined)
      value = t('undated', { epoch: point.epoch });
    return (
      <div className="gap-space-1 flex min-w-0 flex-col">
        <dt className="type-caption-strong">{t(label)}</dt>
        <dd className="type-caption text-text-secondary">{value}</dd>
      </div>
    );
  };
  let rows = null;
  if (tally?.votingBodies?.length)
    rows = (
      <GovernanceTallyRows
        tally={tally}
        infoAction={type === 'info_action'}
        compact={compact}
        stacked
      />
    );
  else if (action)
    rows = (
      <p className="type-caption text-text-secondary">
        {t('tallyUnavailable')}
      </p>
    );
  return (
    <GovernanceReferenceCard
      reference={reference}
      anchor={false}
      externalLabel={(destination) => t('openOn', { destination })}
      tally={rows}
      mandate={{
        label: t('heading'),
        hideActionLinks: !action,
        details: (
          <div className="gap-space-3 flex min-w-0 flex-col">
            {!action ? (
              <p className="type-body-small text-text-secondary">
                {t('unindexed')}
              </p>
            ) : (
              <>
                {treasury && (
                  <p className="type-caption text-text-secondary">
                    {t('poolsDoNotVote')}
                  </p>
                )}
                {!compact && tally?.votingBodies?.includes('drep') && (
                  <p className="type-caption text-text-secondary">
                    {drep
                      ? t('nonVoting', {
                          yes: drep.yes,
                          no: drep.no,
                          abstain: drep.abstain,
                        })
                      : t('votesUnavailable')}
                  </p>
                )}
                <p className="type-body-small text-text-secondary">{meaning}</p>
                {!compact && (
                  <dl className="gap-space-3 flex min-w-0 flex-col">
                    {lifecycle('submission')}
                    {lifecycle('end')}
                    {treasury && enacted === null && (
                      <div>
                        <dt className="type-caption-strong">
                          {t('withdrawal')}
                        </dt>
                        <dd>
                          {adaAmount === null ? (
                            t('withdrawalUnknown')
                          ) : (
                            <Money value={adaAmount} context="signing" />
                          )}
                        </dd>
                      </div>
                    )}
                  </dl>
                )}
              </>
            )}
          </div>
        ),
        beforeLinks:
          status === 'voting_open' && votingId ? (
            <Link href={`/voting-center/actions/${votingId}`}>
              {voting('open')}
            </Link>
          ) : null,
      }}
    />
  );
}
