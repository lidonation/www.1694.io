'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import { Button } from '@/components/ui/Button';
import { cx, focusRing } from '@/components/ui/classes';
import { Icon } from '@/components/ui/Icon';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import {
  campaignName,
  catalystFilterCount,
  catalystFilters,
  filterCatalystProposals,
  type CatalystFilter,
  type CatalystProposal,
  type CatalystProposals,
} from '@/lib/catalystProposals';
import {
  CatalystAmount,
  CatalystLogo,
  CompletionBadge,
  CompletionCounts,
  FundingBadge,
  FundingTotals,
  useCatalystTranslations,
} from './CatalystParts';
import { useCatalystProposals } from './useCatalystProposals';

type Variant = 'section' | 'rail';

const PREVIEW = 6;

function ExternalAnchor({
  href,
  className,
  children,
  name,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
  name?: string;
}) {
  const ui = useTranslations('ui');
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={name ? `${name}, ${ui('opensInNewTab')}` : undefined}
      className={cx(focusRing, className)}
    >
      {children}
      <span aria-hidden="true" className="inline-flex">
        <Icon name="arrow-up-right" size={16} />
      </span>
      {!name && <span className="sr-only">, {ui('opensInNewTab')}</span>}
    </a>
  );
}

/** One link per Catalyst Explorer group, named by its slug. */
function GroupLinks({ groups }: { groups: CatalystProposals['groups'] }) {
  return groups.map((group, i) => (
    <span key={group.slug}>
      {i > 0 && ', '}
      <ExternalAnchor
        href={group.url}
        className="type-mono-small inline-flex items-center gap-0.5 text-(--cx-strong) underline underline-offset-2"
      >
        <span translate="no">{group.slug}</span>
      </ExternalAnchor>
    </span>
  ));
}

function Tile({ proposal }: { proposal: CatalystProposal }) {
  const t = useCatalystTranslations();
  const ui = useTranslations('ui');
  return (
    <li className="min-w-0">
      <a
        href={proposal.url}
        target="_blank"
        rel="noopener noreferrer"
        data-catalyst-proposal={proposal.id}
        className={cx(
          focusRing,
          'border-border-subtle rounded-large p-space-4 text-text-primary flex h-full min-w-0 flex-col gap-2 border no-underline transition-[border-color,translate] duration-150 hover:-translate-y-px hover:border-(--cx) motion-reduce:transition-none motion-reduce:hover:translate-y-0',
        )}
      >
        <span
          className="type-caption text-text-secondary wrap-anywhere"
          lang="und"
          translate="no"
        >
          {proposal.fund} · {campaignName(proposal.campaign)}
        </span>
        <span
          className="type-body-strong leading-snug wrap-anywhere"
          lang="und"
          translate="no"
        >
          {proposal.title}
        </span>
        <span className="type-caption text-text-secondary flex flex-wrap items-center gap-2">
          {t('completionLabel')}
          <CompletionBadge proposal={proposal} />
        </span>
        <span className="mt-auto flex items-center justify-between gap-3 pt-1.5">
          <FundingBadge status={proposal.fundingStatus} />
          <CatalystAmount proposal={proposal} />
        </span>
        <span className="type-caption-strong inline-flex items-center gap-1 text-(--cx-strong)">
          {t('open')}
          <span aria-hidden="true" className="inline-flex">
            <Icon name="arrow-up-right" size={16} />
          </span>
          <span className="sr-only">, {ui('opensInNewTab')}</span>
        </span>
      </a>
    </li>
  );
}

function Filters({
  summary,
  value,
  onChange,
}: {
  summary: CatalystProposals['summary'];
  value: CatalystFilter;
  onChange: (value: CatalystFilter) => void;
}) {
  const t = useCatalystTranslations();
  return (
    <SegmentedControl
      aria-label={t('filtersLabel')}
      value={value}
      onValueChange={(next) => onChange(next as CatalystFilter)}
      className="flex flex-wrap gap-1.5"
    >
      {catalystFilters.map((filter) => (
        <SegmentedControlItem
          key={filter}
          value={filter}
          className={cx(
            focusRing,
            'type-caption-strong rounded-pill border-border-control bg-surface-raised text-text-primary cursor-pointer border px-3 py-1 data-checked:border-(--cx-strong) data-checked:bg-(--cx-strong) data-checked:text-(--cx-on-strong)',
          )}
        >
          {t(`filters.${filter}`, {
            count: catalystFilterCount(summary, filter),
          })}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}

function Loaded({
  data,
  name,
  variant,
  titleId,
}: {
  data: CatalystProposals;
  name: string;
  variant: Variant;
  titleId: string;
}) {
  const t = useCatalystTranslations();
  const [filter, setFilter] = useState<CatalystFilter>('all');
  const [showAll, setShowAll] = useState(false);
  const matching = filterCatalystProposals(data.proposals, filter);
  const rows =
    showAll && variant === 'section' ? matching : matching.slice(0, PREVIEW);
  const { summary } = data;
  const tiles = (
    <ul
      data-catalyst-tiles
      className={cx(
        'grid gap-3',
        variant === 'section' ? 'px-5 pt-4 pb-5' : 'px-4 pb-4',
      )}
    >
      {rows.map((proposal) => (
        <Tile key={proposal.id} proposal={proposal} />
      ))}
    </ul>
  );
  const empty = (
    <p
      className={cx(
        'type-body-small text-text-secondary',
        variant === 'section' ? 'px-5 pt-4 pb-5' : 'px-4 pb-4',
      )}
    >
      {t('emptyFilter')}
    </p>
  );
  if (variant === 'rail')
    return (
      <>
        <div className="flex flex-col gap-2.5 p-4">
          <span id={titleId} className="sr-only">
            {t('railTitle')}
          </span>
          <div className="flex items-center justify-between gap-3">
            <CatalystLogo size="md" />
            <span className="type-caption text-text-secondary">
              {t('fundedOf', { funded: summary.funded, total: summary.total })}
            </span>
          </div>
          <CompletionCounts summary={summary} className="type-caption" />
          <Filters summary={summary} value={filter} onChange={setFilter} />
        </div>
        <div className="max-h-[420px] overflow-y-auto overscroll-contain">
          {rows.length ? tiles : empty}
        </div>
        <FundingTotals
          summary={summary}
          className="border-border-subtle border-t px-4 py-3"
        />
        <div className="border-border-subtle type-caption text-text-secondary border-t px-4 py-3">
          {data.groups.length === 1 ? (
            <ExternalAnchor
              href={data.groups[0].url}
              className="font-semibold text-(--cx-strong) underline underline-offset-2"
            >
              {t('allProposals', { count: summary.total })}
            </ExternalAnchor>
          ) : (
            <>
              {t('source', { count: data.groups.length })}{' '}
              <GroupLinks groups={data.groups} />
            </>
          )}
        </div>
      </>
    );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3.5 border-b border-(--cx-band-border) bg-(--cx-tint) px-5 py-4">
        <CatalystLogo size="lg" />
        <h2 id={titleId} className="type-body-strong text-(--cx-ink)">
          {t('title', { name })}
        </h2>
        <span className="ms-auto">
          <Filters summary={summary} value={filter} onChange={setFilter} />
        </span>
      </div>
      {rows.length ? tiles : empty}
      <FundingTotals
        summary={summary}
        className="border-t border-(--cx-band-border) bg-(--cx-tint) px-5 py-4"
      />
      <div className="border-border-subtle type-caption text-text-secondary flex flex-wrap justify-between gap-3 border-t px-5 py-3">
        <span>
          {t('source', { count: data.groups.length })}{' '}
          {data.groups.length === 1 ? (
            <span className="type-mono-small" translate="no">
              {data.groups[0].slug}
            </span>
          ) : (
            <GroupLinks groups={data.groups} />
          )}
        </span>
        <span className="flex flex-wrap items-center gap-4">
          {matching.length > PREVIEW && (
            <button
              type="button"
              aria-expanded={showAll}
              onClick={() => setShowAll(!showAll)}
              className={cx(
                focusRing,
                'cursor-pointer font-semibold text-(--cx-strong) underline underline-offset-2',
              )}
            >
              {showAll
                ? t('showFewer')
                : t('showAll', { count: matching.length })}
            </button>
          )}
          {data.groups.length === 1 && (
            <ExternalAnchor
              href={data.groups[0].url}
              className="font-semibold text-(--cx-strong) underline underline-offset-2"
            >
              {t('viewGroup')}
            </ExternalAnchor>
          )}
        </span>
      </div>
    </>
  );
}

/**
 * An entity's Project Catalyst proposals, read live from Catalyst Explorer.
 * Renders nothing for an entity without a Catalyst group.
 */
export function CatalystProposalsPanel({
  slug,
  name,
  variant = 'section',
}: {
  slug: string | null | undefined;
  name: string;
  variant?: Variant;
}) {
  const t = useCatalystTranslations();
  const titleId = useId();
  const query = useCatalystProposals(slug);
  // The rail sits inside another card, so its states add no heading to the page outline.
  const Heading = variant === 'section' ? 'h2' : 'span';
  if (!slug || query.data?.status === 'none') return null;
  const frame = (children: React.ReactNode, state: string) => (
    <section
      data-catalyst
      data-catalyst-variant={variant}
      data-catalyst-state={state}
      aria-labelledby={titleId}
      aria-busy={state === 'loading' || undefined}
      className={cx(
        'bg-surface-raised min-w-0 overflow-hidden',
        variant === 'section'
          ? 'rounded-large border border-(--cx-border)'
          : 'rounded-medium border-border-subtle border',
      )}
    >
      {children}
    </section>
  );
  if (query.isPending)
    return frame(
      <div className="flex flex-col gap-3 p-5">
        <Heading id={titleId} className="sr-only">
          {t('loading')}
        </Heading>
        <CatalystLogo size="lg" />
        <Skeleton className="h-24 w-full" />
      </div>,
      'loading',
    );
  if (query.data?.status !== 'found')
    return frame(
      <div className="flex flex-wrap items-center gap-3.5 p-5">
        <CatalystLogo size="lg" />
        <Heading id={titleId} className="type-body-small text-text-secondary">
          {t('failed')}
        </Heading>
        <span className="ms-auto">
          <Button variant="secondary" onClick={() => query.refetch()}>
            {t('retry')}
          </Button>
        </span>
      </div>,
      'failed',
    );
  if (query.data.value.summary.total === 0) return null;
  return frame(
    <Loaded
      data={query.data.value}
      name={name}
      variant={variant}
      titleId={titleId}
    />,
    'found',
  );
}
