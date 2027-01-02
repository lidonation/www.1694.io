'use client';

import { useLocale, useNow, useTranslations } from 'next-intl';
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from '@ui-sdk/react/accordion';
import { barPattern } from '@/components/budget/BudgetBar';
import { MilestoneRecord } from '@/components/budget/MilestoneEvidence';
import {
  MilestoneAmounts,
  MilestoneTransaction,
  SharedProject,
  milestoneBadges,
  milestoneDate,
} from '@/components/budget/TreasuryTracking';
import { useTrackingTranslations } from '@/components/budget/useTrackingTranslations';
import { Badge } from '@/components/ui/Badge';
import { cx, focusRing } from '@/components/ui/classes';
import { Icon } from '@/components/ui/Icon';
import {
  firstCriterion,
  milestoneTotals,
  type MilestoneTotal,
} from '@/lib/milestoneTotals';
import {
  milestoneState,
  type MilestoneRow,
  type ProjectEvidence,
} from '@/lib/treasuryTracking';
import { longDateValue } from '@/lib/valueFormatters';

export interface WorkProject {
  key: string;
  projectId: string | null;
  title?: string | null;
  sharedWith?: readonly string[];
  evidence?: ProjectEvidence | null;
  rows: { key: string; row: MilestoneRow }[];
}

/** The same fills as the treasury card's own bar. */
const fills = { paid: 0, unpaid: 1, paused: 2, cancelled: 3 } as const;

function MilestoneBar({ parts }: Pick<MilestoneTotal, 'parts'>) {
  const t = useTranslations('governanceActionWork');
  return (
    <div className="gap-space-3 flex min-w-0 flex-col">
      <div
        aria-hidden="true"
        className="border-border-control rounded-small flex h-4 overflow-hidden border"
      >
        {parts.map(({ part, share }) => (
          <span
            key={part}
            data-bar-part={part}
            className={`h-full border ${barPattern(fills[part]).className}`}
            style={{ ...barPattern(fills[part]).style, width: `${share}%` }}
          />
        ))}
      </div>
      <ul className="gap-x-space-5 gap-y-space-3 flex flex-wrap">
        {parts.map(({ part, count, amounts }) => (
          <li key={part} className="gap-space-2 flex min-w-0 items-start">
            <span
              aria-hidden="true"
              className={`mt-space-1 size-3 shrink-0 border ${barPattern(fills[part]).className}`}
              style={barPattern(fills[part]).style}
            />
            <span className="type-body-small flex min-w-0 flex-col">
              <span>{t(`part.${part}`, { count })}</span>
              <MilestoneAmounts amounts={amounts} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Milestone({
  itemKey,
  row,
  evidence,
  level: Heading,
}: {
  itemKey: string;
  row: MilestoneRow;
  evidence?: ProjectEvidence | null;
  level: 'h3' | 'h4';
}) {
  const t = useTranslations('governanceActionWork');
  const tracking = useTrackingTranslations();
  const locale = useLocale();
  const state = milestoneState(row, useNow().getTime());
  const name = tracking('milestone', { position: row.position });
  const text = evidence?.milestones.find(
    ({ position }) => position === row.position,
  );
  const criterion = firstCriterion(text?.acceptanceCriteria);
  const date = milestoneDate(row, state);
  const when = {
    date: () => <time dateTime={date}>{longDateValue(date, locale)}</time>,
  };
  let dated;
  if (state === 'scheduled') dated = t.rich('payableFrom', when);
  else if (state === 'ready') dated = t.rich('payableSince', when);
  else dated = tracking.rich(`date.${state}`, when);
  return (
    <AccordionItem
      value={itemKey}
      className="group border-border-subtle border-t"
    >
      <AccordionHeader render={<Heading />}>
        <AccordionTrigger
          className={cx(
            'ui-hover:bg-state-hover gap-x-space-4 gap-y-space-2 py-space-3 flex w-full cursor-pointer items-start text-start',
            focusRing,
          )}
        >
          <span className="gap-x-space-4 gap-y-space-2 flex min-w-0 flex-1 flex-wrap items-start justify-between">
            <span className="gap-space-1 flex min-w-0 flex-1 basis-56 flex-col">
              <span className="type-body-strong">{name}</span>{' '}
              {criterion ? (
                <span
                  className="type-body-small wrap-anywhere"
                  dir="auto"
                  lang="und"
                  translate="no"
                >
                  {criterion}
                </span>
              ) : (
                evidence && (
                  <span className="type-body-small text-text-secondary">
                    {t('noCriteria')}
                  </span>
                )
              )}{' '}
              <span className="gap-space-2 flex flex-wrap items-center">
                <Badge {...milestoneBadges[state]}>
                  {tracking(`state.${state}`)}
                </Badge>{' '}
                <span className="type-body-small text-text-secondary">
                  {dated}
                </span>
              </span>
            </span>{' '}
            <span className="type-body-small flex min-w-0 flex-col sm:text-end">
              <MilestoneAmounts amounts={row.amounts} />
            </span>
          </span>
          <span
            aria-hidden="true"
            className="mt-space-1 group-data-open:rotate-180 motion-safe:transition-transform"
          >
            <Icon name="chevron-down" size={20} />
          </span>
        </AccordionTrigger>
      </AccordionHeader>
      <AccordionPanel>
        <div className="type-body-small bg-surface-sunken rounded-medium p-space-4 gap-space-3 mb-space-4 flex min-w-0 flex-col">
          <MilestoneRecord
            evidence={evidence}
            position={row.position}
            state={state}
          />
          <div>
            <MilestoneTransaction
              txHash={row.txHash}
              state={state}
              milestone={name}
            />
          </div>
        </div>
      </AccordionPanel>
    </AccordionItem>
  );
}

/** What was agreed and what came of it, one milestone open at a time. */
export function WorkMilestones({
  projects,
  open,
  onOpen,
}: {
  projects: readonly WorkProject[];
  open: string | null;
  onOpen: (key: string | null) => void;
}) {
  const t = useTranslations('governanceActionWork');
  const totals = milestoneTotals(
    projects.flatMap(({ rows }) => rows.map(({ row }) => row)),
  );
  const count = (only?: string) =>
    totals
      .flatMap(({ parts }) => parts)
      .filter(({ part }) => !only || part === only)
      .reduce((sum, part) => sum + part.count, 0);
  const named = projects.length > 1;
  return (
    <>
      <p className="type-body">
        {t('agreed', { count: count() })} {t('paid', { count: count('paid') })}
        {count('paused') > 0 && ` ${t('paused', { count: count('paused') })}`}
      </p>
      {totals.map(({ currency, parts }) => (
        <MilestoneBar key={currency} parts={parts} />
      ))}
      <Accordion
        value={open === null ? [] : [open]}
        onValueChange={([next]) => onOpen(next ?? null)}
        className="gap-space-5 flex min-w-0 flex-col"
      >
        {projects.map(
          ({ key, projectId, title, sharedWith, evidence, rows }) => (
            <div key={key} className="gap-space-3 flex min-w-0 flex-col">
              {named && (
                <h3 className="type-title-sm">
                  {t('project')}{' '}
                  <span className="wrap-anywhere" lang="und" translate="no">
                    {projectId}
                  </span>
                </h3>
              )}
              {named && title && (
                <p className="type-body-small" lang="und" translate="no">
                  {title}
                </p>
              )}
              <SharedProject sharedWith={sharedWith} />
              <div>
                {rows.map(({ key: itemKey, row }) => (
                  <Milestone
                    key={itemKey}
                    itemKey={itemKey}
                    row={row}
                    evidence={evidence}
                    level={named ? 'h4' : 'h3'}
                  />
                ))}
              </div>
            </div>
          ),
        )}
      </Accordion>
    </>
  );
}
