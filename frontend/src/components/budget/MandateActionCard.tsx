'use client';

import { useMemo } from 'react';
import { createTranslator, useLocale, useMessages } from 'next-intl';
import english from '../../../messages/mandate-action.en.json';
import { GovernanceReferenceCard } from '@/components/governance/GovernanceReferenceCard';
import { GovernanceTallyRows } from '@/components/governance/GovernanceTallyRows';
import { GovToolCta } from '@/components/governance/GovToolCta';
import { DateValue, useAdaFormatter } from '@/components/formatting/Values';
import { referenceStatus, referenceType } from '@/lib/governanceReference';
import type { GovernanceReference } from '@/lib/governanceReference.types';
import { canonicalActionId } from '@/lib/external/urls';
import type { BodyTally } from '../../../types/governance-tally';
import { mandateActionSchema } from '@/lib/mandateAction';
import { instant, lovelaceAdaValue } from '@/lib/valueFormatters';

export function MandateActionCard({
  mandate,
  compact = false,
}: {
  mandate: unknown;
  compact?: boolean;
}) {
  const locale = useLocale();
  const messages = useMessages();
  const t = useMemo(
    () =>
      createTranslator({
        locale,
        messages: {
          ...english,
          ...(messages.mandateAction as Partial<typeof english> | undefined),
        },
      }),
    [locale, messages],
  );
  const ada = useAdaFormatter();
  if (mandate === null || mandate === undefined) return null;
  const result = mandateActionSchema.safeParse(mandate);
  if (!result.success)
    return (
      <section className="border-border-subtle bg-surface-raised rounded-large flex flex-col gap-3 border p-4">
        <h2 className="type-title-sm">{t('heading')}</h2>
        <p>{t('invalid')}</p>
      </section>
    );
  const data = result.data;
  const action = data.availability === 'imported' ? data.action : null;
  const missingId = data.availability === 'not imported' ? data.id : '';
  const link = action
    ? { id: action.id, txHash: action.txHash, index: action.certIndex }
    : { id: missingId };
  let id = link.id;
  try {
    id = canonicalActionId(link);
  } catch {
    /* An unindexed source identity may not yet be a canonical action ID. */
  }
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
        tallies: action.tallies?.map((row): BodyTally => ({
          ...row,
          yesStakeLovelace: row.yesStakeLovelace ?? null,
          noStakeLovelace: row.noStakeLovelace ?? null,
          abstainStakeLovelace: row.abstainStakeLovelace ?? null,
          yesPercentage: row.yesPercentage ?? null,
          noPercentage: row.noPercentage ?? null,
          threshold: row.threshold ?? null,
          membersSeated: row.membersSeated ?? null,
          seatedYes: row.seatedYes ?? null,
          seatedNo: row.seatedNo ?? null,
          seatedAbstain: row.seatedAbstain ?? null,
        })),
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
  let meaning = t('notEnacted');
  if (type === 'info_action') meaning = t('infoMeaning');
  else if (action?.enactedEpoch !== null && action?.enactedEpoch !== undefined)
    meaning = t('enacted', { epoch: action.enactedEpoch });
  if (
    treasury &&
    action?.enactedEpoch !== null &&
    action?.enactedEpoch !== undefined
  )
    meaning += ` · ${adaAmount === null ? t('withdrawalUnknown') : t('withdrawn', { amount: ada(adaAmount, 'signing') })}`;
  const lifecycle = (key: 'submission' | 'end') => {
    let label: 'submitted' | 'ended' | 'votingEnds' = 'submitted';
    if (key === 'end')
      label = status === 'voting_open' ? 'votingEnds' : 'ended';
    const point = action?.lifecycle?.[key];
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <dt className="type-caption-strong">{t(label)}</dt>
        <dd className="type-caption text-text-secondary">
          {instant(point?.date) ? (
            <DateValue value={point?.date} epoch={point?.epoch} />
          ) : (
            <>
              {t('dateUnavailable')} ·{' '}
              {point?.epoch === null || point?.epoch === undefined
                ? t('epochUnavailable')
                : t('epoch', { epoch: point.epoch })}
            </>
          )}
        </dd>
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
        details: (
          <div className="flex min-w-0 flex-col gap-3">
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
                  <dl className="flex min-w-0 flex-col gap-3">
                    {lifecycle('submission')}
                    {lifecycle('end')}
                    {treasury &&
                      (action.enactedEpoch === null ||
                        action.enactedEpoch === undefined) && (
                        <div>
                          <dt className="type-caption-strong">
                            {t('withdrawal')}
                          </dt>
                          <dd>
                            {adaAmount === null
                              ? t('withdrawalUnknown')
                              : ada(adaAmount, 'signing')}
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
          status === 'voting_open' ? <GovToolCta actionId={link} /> : null,
      }}
    />
  );
}
