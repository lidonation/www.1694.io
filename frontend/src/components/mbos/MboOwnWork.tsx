'use client';

import { useId, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useFigureTranslations } from '@/components/budget/useFigureTranslations';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { Link } from '@/components/ui/Link';
import { Badge } from '@/components/ui/Badge';
import { StatePanel } from '@/components/ui/StatePanel';
import { Money } from '@/components/formatting/Money';
import { focusRing, raisedPanel as panel } from '@/components/ui/classes';
import type {
  MboAttribution,
  MboGroupDetail,
  MboOwnWorkRecord,
  MboProposalFigure,
} from '@/lib/mboGroupDetail';
import { MboSourceLine } from './MboSourceLine';

const dimensions = [
  'origin',
  'approvalProcess',
  'administrator',
  'recipient',
] as const;

function Figure({ figure }: { figure: MboProposalFigure }) {
  const t = useTranslations('mboDetail');
  const figures = useFigureTranslations();
  if (!('value' in figure))
    return (
      <>
        <p>
          {figure.availability === 'not awarded'
            ? figures('notAwarded')
            : t(
                figure.availability === 'not published'
                  ? 'notPublished'
                  : 'notImported',
              )}
        </p>
        <p lang="en" translate="no" className="text-text-secondary">
          {figure.reason}
        </p>
      </>
    );
  return (
    <>
      <p className="gap-space-2 flex flex-wrap items-center">
        <Money value={figure.value} />
        <Badge kind="neutral">{t(`marks.${figure.mark}`)}</Badge>
      </p>
      <MboSourceLine
        url={figure.source.url}
        readAt={figure.source.readAt}
        label={figure.source.name}
      />
    </>
  );
}

function Measure({
  label,
  figure,
  reported,
}: {
  label: string;
  figure: MboProposalFigure;
  reported?: MboProposalFigure;
}) {
  const t = useTranslations('mboDetail');
  return (
    <div className="gap-space-1 flex min-w-0 flex-col">
      <dt className="type-label text-text-secondary">{label}</dt>
      <dd className="type-body-small gap-space-2 flex min-w-0 flex-col">
        <Figure figure={figure} />
        {reported && 'value' in reported && (
          <div className="border-border-subtle pt-space-2 border-t">
            <p className="type-label text-text-secondary">{t('reported')}</p>
            <Figure figure={reported} />
          </div>
        )}
      </dd>
    </div>
  );
}

function Fact({ fact }: { fact: MboAttribution[keyof MboAttribution] }) {
  const t = useTranslations('mboDetail');
  if (fact.status === 'known')
    return (
      <>
        <p lang="en" translate="no">
          {fact.id}
        </p>
        <MboSourceLine {...fact.source} />
      </>
    );
  return (
    <>
      <p>{t(fact.status === 'unresolved' ? 'notVerified' : 'notApplicable')}</p>
      <p lang="en" translate="no" className="text-text-secondary">
        {fact.reason}
      </p>
      {'source' in fact && <MboSourceLine {...fact.source} />}
    </>
  );
}

function Record({ record }: { record: MboOwnWorkRecord }) {
  const t = useTranslations('mboDetail');
  const id = useId();
  const { attribution } = record;
  return (
    <article
      aria-labelledby={id}
      className={`${panel} gap-space-4 flex flex-col`}
    >
      <h3 id={id} className="type-title-sm wrap-anywhere">
        <Link href={record.recordHref}>
          <span lang="en" translate="no">
            {record.title}
          </span>
        </Link>
      </h3>
      <dl className="gap-space-4 tablet:grid-cols-3 grid min-w-0">
        <Measure
          label={t('awarded')}
          figure={record.awarded}
          reported={record.reportedFigures?.awarded}
        />
        <Measure
          label={t('paid')}
          figure={record.paid}
          reported={record.reportedFigures?.paid}
        />
        <div className="gap-space-1 flex min-w-0 flex-col">
          <dt className="type-label text-text-secondary">{t('delivery')}</dt>
          <dd lang="en" translate="no" className="type-body-small">
            {record.statusEvidence.note}
          </dd>
        </div>
      </dl>
      {record.evidence.length > 0 && (
        <div className="gap-space-2 flex flex-col">
          <p className="type-label">{t('evidence')}</p>
          <ul className="gap-space-3 flex flex-col">
            {record.evidence.map((source) => (
              <li key={`${source.url}/${source.readAt}`}>
                <MboSourceLine {...source} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {attribution && (
        <Collapsible>
          <CollapsibleTrigger
            className={`type-label text-action-primary min-h-11 text-start underline ${focusRing}`}
          >
            {t('attribution')}
          </CollapsibleTrigger>
          <CollapsiblePanel>
            <dl className="gap-space-4 pt-space-3 tablet:grid-cols-2 grid min-w-0">
              {dimensions.map((key) => (
                <div key={key} className="gap-space-1 flex min-w-0 flex-col">
                  <dt className="type-label text-text-secondary">
                    {t(`dimensions.${key}`)}
                  </dt>
                  <dd className="type-body-small gap-space-1 flex flex-col">
                    <Fact fact={attribution[key]} />
                  </dd>
                </div>
              ))}
            </dl>
          </CollapsiblePanel>
        </Collapsible>
      )}
    </article>
  );
}

/** Funding for the group's own work: never administered money, never a total. */
export function MboOwnWork({
  ownWork,
}: {
  ownWork: MboGroupDetail['ownWork'];
}) {
  const t = useTranslations('mboDetail');
  const routes = useTranslations('mboRoutes');
  const common = useTranslations('common');
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  const id = useId();
  if (ownWork.status === 'not-applicable') return null;
  return (
    <section aria-labelledby={id} className="gap-space-4 flex flex-col">
      <h2 id={id} className="type-title-lg">
        {t('ownWork')}
      </h2>
      <p className="type-body text-text-secondary">{t('ownWorkLead')}</p>
      {ownWork.status === 'read-failed' ? (
        <StatePanel
          headingLevel={3}
          title={t('ownWorkFailed')}
          // Retry only when the API says another read can succeed.
          actions={
            ownWork.retryable
              ? [
                  {
                    variant: 'secondary',
                    children: retrying ? common('loading') : routes('retry'),
                    'aria-disabled': retrying || undefined,
                    onClick: () => {
                      if (!retrying) startRetry(() => router.refresh());
                    },
                  },
                ]
              : undefined
          }
        >
          <p>{t('ownWorkFailedBody')}</p>
        </StatePanel>
      ) : (
        <>
          {ownWork.status === 'records' ? (
            <ul className="gap-space-4 flex flex-col">
              {ownWork.records.map((record) => (
                <li key={record.id}>
                  <Record record={record} />
                </li>
              ))}
            </ul>
          ) : (
            <p className={`${panel} type-body`}>{t('noRecords')}</p>
          )}
          <p
            lang="en"
            translate="no"
            className="type-body-small text-text-secondary"
          >
            {ownWork.coverage}
          </p>
        </>
      )}
    </section>
  );
}
