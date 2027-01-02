'use client';
import { useTranslations } from 'next-intl';
import { useFundingGroupCopy } from '@/hooks/useFundingGroupCopy';
import { useLocale } from 'next-intl';
import { unbrokenLongDate } from '@/lib/valueFormatters';
import { useFrameTranslations } from '@/components/proposals/useFrameTranslations';
import { type FundingGroup, type FundingCycle } from '@/lib/fundingGroups';
import { recordHandoff } from '@/lib/external/recordHandoff';
import { Button } from '@/components/ui/Button';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { Badge } from '@/components/ui/Badge';
import { MultiSelectButton, SelectButton } from '@/components/ui/SelectButton';
import { EarlyTreasuryLink } from '@/components/budget/EarlyTreasuryLink';
import { cycleOptions } from '@/lib/cycleOptions';
import { isPaymentRecord } from '@/lib/proposalScope';
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverTitle,
  PopoverClose,
} from '@ui-sdk/react/popover';
import { focusRing } from '@/components/ui/classes';
import { Alert } from '@/components/ui/Alert';
import { GroupCardIdentity } from './GroupCardIdentity';

/** The sources of several cycles, each listed once with its latest read. */
function citedSources(cycles: FundingCycle[]) {
  const cited = new Map<string, FundingCycle['sources'][number]>();
  for (const source of cycles.flatMap((cycle) => cycle.sources)) {
    const id = `${source.key} ${source.url}`;
    const earlier = cited.get(id);
    if (!earlier || earlier.readAt < source.readAt) cited.set(id, source);
  }
  return [...cited.values()];
}

export function ProposalGroupCard({
  group,
  groups,
  cycles,
  selected,
  cycleError,
  pendingSnapshots = [],
  onChange,
}: {
  group: FundingGroup;
  groups: FundingGroup[];
  /** The details of the selected cycles that could be read. */
  cycles: FundingCycle[];
  selected: string[];
  cycleError?: boolean;
  /** The cycles that closed without a voting-power snapshot. */
  pendingSnapshots?: string[];
  onChange: (key: string, value: string) => void;
}) {
  const t = useFrameTranslations();
  const grants = useTranslations('grants');
  const copy = useFundingGroupCopy();
  const locale = useLocale();
  const participation = group.participation && {
    label: copy(group.slug, 'participation', group.participation.label),
    handoff: recordHandoff(group.participation.url, group.name),
  };
  const related = group.relatedOrganisation;
  const relatedLink = related && recordHandoff(related.url, related.name);
  const sources = cycles.length ? citedSources(cycles) : group.sources;
  const readAt = sources
    .map((source) => source.readAt)
    .sort()
    .at(-1);
  const paymentRecord = isPaymentRecord(group.mechanism.kind);
  const states = new Set(
    selected.map(
      (slug) =>
        cycles.find((c) => c.slug === slug)?.state ??
        group.cycles.find((c) => c.slug === slug)?.state,
    ),
  );
  const state = states.size === 1 ? [...states][0] : undefined;
  const dates = (cycle: FundingCycle) =>
    `${t('dates', { start: cycle.startDate, end: cycle.endDate })} · ${cycle.dateMeaning}`;
  const meaning = (cycle: FundingCycle) =>
    cycle.state === 'closed' && pendingSnapshots.includes(cycle.slug)
      ? t('snapshotPending')
      : t(paymentRecord ? 'recordMeaning' : `meaning.${cycle.state}`, {
          cycle: cycle.label,
        });
  return (
    <section
      aria-labelledby="proposal-group-name"
      data-slot="group-card"
      className="rounded-large border-border-subtle bg-surface-raised gap-space-5 p-space-5 flex min-w-0 flex-col border"
    >
      <GroupCardIdentity
        logo={group.logo}
        ownerless={paymentRecord}
        name={group.name}
        kindLabel={
          copy(group.slug, 'kindLabel', group.kindLabel) ?? group.kindLabel
        }
        id="proposal-group-name"
      />
      <div className="gap-space-4 tablet:grid-cols-[minmax(0,1fr)_auto] grid items-center">
        <div className="gap-space-3 flex min-w-0 flex-col">
          <p className="type-body text-text-secondary">
            {copy(group.slug, 'description', group.description)}
          </p>
          {paymentRecord && <EarlyTreasuryLink />}
          {related && relatedLink && (
            <p>
              <ExternalLink
                handoff={relatedLink}
                label={t('related', {
                  relation:
                    copy(group.slug, 'relatedOrganisation', related.relation) ??
                    related.relation,
                  name: related.name,
                })}
              />
            </p>
          )}
        </div>
        {participation?.handoff && (
          <div>
            <Button
              href={participation.handoff.href}
              external={participation.handoff.external}
            >
              {participation.label}
            </Button>
          </div>
        )}
      </div>
      <div className="border-border-subtle gap-space-3 pt-space-4 flex min-w-0 flex-wrap items-center border-t">
        <SelectButton
          label={t('group')}
          showLabel
          options={groups.map((g) => ({ value: g.slug, label: g.name }))}
          value={group.slug}
          onValueChange={(v) => onChange('group', v)}
        />
        {group.cycles.length > 0 && (
          <MultiSelectButton
            label={t('cycle')}
            summary={(count) => t('selectedCycles', { count })}
            options={cycleOptions(group.cycles, {
              state: (state) => t(`state.${state}`),
              vote: grants('budgetVotes'),
              grant: grants('grantRounds'),
            })}
            value={selected}
            onValueChange={(v) => onChange('cycle', v.join(','))}
          />
        )}
        {state && (
          <Badge kind={state === 'closed' ? 'neutral' : 'info'}>
            {t(`state.${state}`)}
          </Badge>
        )}
      </div>
      {selected.length === 1 &&
        cycles.map((cycle) => (
          <div key={cycle.slug} className="gap-space-2 flex flex-col">
            <p className="type-body">{meaning(cycle)}</p>
            <p className="type-body-small text-text-secondary">
              {dates(cycle)}
            </p>
          </div>
        ))}
      {selected.length > 1 && cycles.length > 0 && (
        <ul className="type-body-small text-text-secondary gap-space-2 flex flex-col">
          {cycles.map((cycle) => (
            <li key={cycle.slug}>
              <span className="type-label text-text-primary">
                {cycle.label}
              </span>
              {`: ${dates(cycle)}`}
              {pendingSnapshots.includes(cycle.slug) && (
                <p>{t('snapshotPending')}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      {cycleError && (
        <Alert kind="warning" title={t('cycleUnavailable')}>
          {t('cycleUnavailableBody')}
        </Alert>
      )}
      {!cycleError && !selected.length && (
        <p className="type-body-small text-text-secondary">{t('noCycle')}</p>
      )}
      <div className="type-body-small gap-space-2 flex flex-wrap items-center">
        <Popover>
          <PopoverTrigger
            className={`type-caption-strong rounded-small border-border-control bg-surface-sunken text-text-primary px-space-3 py-space-2 min-h-10 cursor-pointer border ${focusRing}`}
          >
            {t('sources')}
          </PopoverTrigger>
          <PopoverContent
            className="rounded-medium border-border-control bg-surface-raised text-text-primary p-space-4 max-h-80 w-80 max-w-[calc(100vw-2rem)] overflow-auto border"
            sideOffset={4}
          >
            <PopoverTitle className="type-title-sm">
              {t('sources')}
            </PopoverTitle>
            <ul className="gap-space-3 my-space-3 flex flex-col">
              {sources.map((source) => {
                const handoff = recordHandoff(source.url, source.label);
                return handoff ? (
                  <li
                    key={`${source.key} ${source.url}`}
                    className="wrap-anywhere"
                  >
                    <ExternalLink handoff={handoff} label={source.label} />
                    <p className="type-caption text-text-secondary">
                      {t('readAt', {
                        date: unbrokenLongDate(source.readAt, locale),
                      })}
                    </p>
                  </li>
                ) : null;
              })}
            </ul>
            <PopoverClose
              className={`type-label rounded-small px-space-3 min-h-10 cursor-pointer ${focusRing}`}
            >
              {t('closeSources')}
            </PopoverClose>
          </PopoverContent>
        </Popover>
        {readAt && (
          <span className="text-text-secondary">
            {t('readAt', { date: unbrokenLongDate(readAt, locale) })}
          </span>
        )}
      </div>
    </section>
  );
}
