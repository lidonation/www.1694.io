'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { DateValue } from '@/components/formatting/Values';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  isNoPollError,
  useProposalPollTally,
} from '@/hooks/useProposalPollTally';
import type { EkklesiaTally } from '@/lib/ekklesiaResults';

const fills = {
  Yes: 'bg-status-success',
  No: 'bg-status-danger',
  Abstain: 'bg-text-secondary',
};
const panel =
  'border-border-subtle bg-surface-raised rounded-large flex flex-col gap-3 border p-5';

export function EkklesiaResultsCard({ proposalId }: { proposalId: string }) {
  const t = useTranslations('ekklesiaResults');
  const result = useProposalPollTally(proposalId, 'ekklesia');
  if (result.data) return <EkklesiaResults result={result.data} />;
  if (isNoPollError(result.error)) return null;
  return (
    <div className={panel}>
      <h3 className="type-title-sm">{t('results')}</h3>
      {result.isError ? (
        <>
          <p>{t('resultsError')}</p>
          <Button variant="secondary" onClick={() => void result.refetch()}>
            {t('retry')}
          </Button>
        </>
      ) : (
        <p>{t('loading')}</p>
      )}
    </div>
  );
}

function thresholdLabel(met: boolean | null) {
  if (met === null) return 'thresholdUnknown';
  return met ? 'thresholdMet' : 'thresholdNotMet';
}

export function EkklesiaResults({ result }: { result: EkklesiaTally }) {
  const t = useTranslations('ekklesiaResults');
  const format = useFormatter();
  const total = result.options.reduce(
    (sum, option) => sum + BigInt(option.votingPower),
    BigInt(0),
  );
  const participants =
    result.participation.proposalParticipation?.voterCount.drep ??
    result.participation.drepTotalVotes;
  const abstainers =
    result.participation.participatingAbstainers?.voterCount.drep;
  return (
    <div className={panel}>
      <h3 className="type-title-sm">{t('results')}</h3>
      <Badge kind="neutral">{t('offChain')}</Badge>
      <p className="type-label">
        {result.state === 'certified'
          ? t.rich('certifiedOn', {
              date: () => <DateValue value={result.certifiedAt} hideEpoch />,
            })
          : t(result.historicalFinal ? 'historical' : 'provisional')}
      </p>
      <ul className="flex flex-col gap-3">
        {result.options.map(({ label, count, votingPower }) => {
          const width =
            total === BigInt(0)
              ? 0
              : Number((BigInt(votingPower) * BigInt(10000)) / total) / 100;
          return (
            <li key={label} className="flex flex-col gap-1">
              <div className="type-body-small flex flex-wrap justify-between gap-x-3">
                <span>{t(label)}</span>
                <span>
                  {t('optionValue', {
                    power: format.number(BigInt(votingPower)),
                    count: format.number(count),
                  })}
                </span>
              </div>
              <div
                aria-hidden="true"
                className="bg-border-subtle h-2 overflow-hidden rounded-full"
              >
                <div
                  className={`h-full rounded-full ${fills[label]}`}
                  style={{ width: `${width}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      {participants !== null && (
        <p className="type-body-small">
          {t('participants', { count: format.number(participants) })}
        </p>
      )}
      {abstainers !== undefined && (
        <p className="type-body-small">
          {t('abstainers', { count: format.number(abstainers) })}
        </p>
      )}
      {result.threshold && (
        <div className="border-border-subtle type-body-small border-t pt-3">
          <p>
            {t('threshold', {
              comparator: result.threshold.comparison === 'gt' ? '>' : '≥',
              percent: format.number(result.threshold.percent / 100, {
                style: 'percent',
                maximumFractionDigits: 4,
              }),
            })}
          </p>
          <p>{t(thresholdLabel(result.threshold.met))}</p>
        </div>
      )}
    </div>
  );
}
