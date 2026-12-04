'use client';
import { useFundingGroupCopy } from '@/hooks/useFundingGroupCopy';
import { useLocale } from 'next-intl';
import { unbrokenLongDate } from '@/lib/valueFormatters';
import { useFrameTranslations } from '@/components/proposals/useFrameTranslations';
import {
  logoPlate,
  type FundingGroup,
  type FundingCycle,
} from '@/lib/fundingGroups';
import { recordHandoff } from '@/lib/external/recordHandoff';
import { Button } from '@/components/ui/Button';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { Badge } from '@/components/ui/Badge';
import { SelectButton } from '@/components/ui/SelectButton';
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverTitle,
  PopoverClose,
} from '@ui-sdk/react/popover';
import { focusRing } from '@/components/ui/classes';
import { Alert } from '@/components/ui/Alert';

export function ProposalGroupCard({
  group,
  groups,
  cycle,
  cycleSlug,
  cycleError,
  snapshotPending,
  onChange,
}: {
  group: FundingGroup;
  groups: FundingGroup[];
  cycle?: FundingCycle;
  cycleSlug?: string | null;
  cycleError?: boolean;
  snapshotPending?: boolean;
  onChange: (key: string, value: string) => void;
}) {
  const t = useFrameTranslations();
  const copy = useFundingGroupCopy();
  const locale = useLocale();
  const participation = group.participation && {
    label: copy(group.slug, 'participation', group.participation.label),
    handoff: recordHandoff(group.participation.url, group.name),
  };
  const related = group.relatedOrganisation;
  const relatedLink = related && recordHandoff(related.url, related.name);
  const sources = cycle?.sources ?? group.sources;
  const readAt = sources
    .map((source) => source.readAt)
    .sort()
    .at(-1);
  const state =
    cycle?.state ?? group.cycles.find((c) => c.slug === cycleSlug)?.state;
  // The icon replaces the wordmark below the tablet breakpoint when a group has one.
  const logo = (dark: boolean) => (
    <span
      data-theme={dark ? 'dark' : logoPlate(group.logo.lightTreatment)}
      className="bg-surface-raised flex h-10 items-center"
    >
      {group.logo.icon && (
        <img
          src={group.logo.icon}
          alt=""
          className="tablet:hidden max-h-10 max-w-10 object-contain"
        />
      )}
      <img
        src={dark ? group.logo.dark : group.logo.light}
        alt=""
        className={`max-h-10 max-w-40 object-contain ${group.logo.icon ? 'tablet:block hidden' : ''}`}
      />
    </span>
  );
  return (
    <section
      aria-labelledby="proposal-group-name"
      data-slot="group-card"
      className="rounded-large border-border-subtle bg-surface-raised gap-space-5 p-space-5 flex min-w-0 flex-col border"
    >
      <div className="gap-space-4 flex min-w-0 flex-wrap items-center">
        <span
          className="rounded-small flex h-10 max-w-40 shrink-0 items-center overflow-hidden"
          aria-hidden="true"
        >
          <span className="flex [[data-theme=dark]_&]:hidden">
            {logo(false)}
          </span>
          <span className="hidden [[data-theme=dark]_&]:flex">
            {logo(true)}
          </span>
        </span>
        <h2
          id="proposal-group-name"
          className="type-title-md min-w-0 wrap-anywhere"
        >
          {group.name}
        </h2>
        <Badge kind="neutral">
          {copy(group.slug, 'kindLabel', group.kindLabel)}
        </Badge>
      </div>
      <div className="gap-space-4 tablet:grid-cols-[minmax(0,1fr)_auto] grid items-center">
        <div className="gap-space-3 flex min-w-0 flex-col">
          <p className="type-body text-text-secondary">
            {copy(group.slug, 'description', group.description)}
          </p>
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
          <SelectButton
            label={t('cycle')}
            showLabel
            options={[...group.cycles]
              .sort((a, b) => b.position - a.position)
              .map((c) => ({
                value: c.slug,
                label: `${c.label} · ${t(`state.${c.state}`)}`,
              }))}
            value={cycleSlug ?? ''}
            onValueChange={(v) => onChange('cycle', v)}
          />
        )}
        {state && (
          <Badge kind={state === 'closed' ? 'neutral' : 'info'}>
            {t(`state.${state}`)}
          </Badge>
        )}
      </div>
      {cycle && (
        <div className="gap-space-2 flex flex-col">
          <p className="type-body">
            {snapshotPending && state === 'closed'
              ? t('snapshotPending')
              : t(`meaning.${cycle.state}`, { cycle: cycle.label })}
          </p>
          <p className="type-body-small text-text-secondary">
            {t('dates', { start: cycle.startDate, end: cycle.endDate })} ·{' '}
            {cycle.dateMeaning}
          </p>
        </div>
      )}
      {!cycle && cycleError && (
        <Alert kind="warning" title={t('cycleUnavailable')}>
          {t('cycleUnavailableBody')}
        </Alert>
      )}
      {!cycle && !cycleError && !cycleSlug && (
        <p className="type-body-small text-text-secondary">{t('noCycle')}</p>
      )}
      <div className="type-body-small gap-space-2 flex flex-wrap items-center">
        <Popover>
          <PopoverTrigger
            className={`type-caption-strong rounded-small border-border-control bg-surface-sunken text-text-primary min-h-10 cursor-pointer border px-3 py-2 ${focusRing}`}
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
                  <li key={source.key} className="wrap-anywhere">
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
              className={`type-label rounded-small min-h-10 cursor-pointer px-3 ${focusRing}`}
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
