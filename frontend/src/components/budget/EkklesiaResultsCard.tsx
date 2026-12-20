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

/** Yes over Yes + No, the share the poll threshold measures, with its line. */
function YesShareBar({ result }: { result: EkklesiaTally }) {
  const t = useTranslations('ekklesiaResults');
  const format = useFormatter();
  const power = (label: 'Yes' | 'No') =>
    BigInt(result.options.find((o) => o.label === label)?.votingPower ?? '0');
  const yes = power('Yes');
  const expressed = yes + power('No');
  const line = result.threshold?.percent ?? null;
  if (line === null) return null;
  const share =
    expressed === BigInt(0)
      ? null
      : Number((yes * BigInt(1_000_000)) / expressed) / 10_000;
  return (
    <div className="flex flex-col gap-1" data-poll-yes-share="">
      <p>
        {share === null
          ? t('yesShareNone')
          : t('yesShare', {
              percent: format.number(share / 100, {
                style: 'percent',
                maximumFractionDigits: 2,
              }),
            })}
      </p>
      <div aria-hidden="true" className="relative py-1">
        <div className="bg-border-subtle h-2 overflow-hidden rounded-full">
          <div
            className="bg-status-success h-full rounded-full"
            style={{ width: `${share ?? 0}%` }}
          />
        </div>
        <span
          data-poll-threshold=""
          className="border-text-primary absolute top-0 bottom-0 border-s-2"
          style={{
            insetInlineStart: `clamp(0px, calc(${line}% - 1px), calc(100% - 2px))`,
          }}
        />
      </div>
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
        <div className="border-border-subtle type-body-small flex flex-col gap-2 border-t pt-3">
          <YesShareBar result={result} />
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
