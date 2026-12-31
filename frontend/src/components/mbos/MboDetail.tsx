'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { EarlyTreasuryLink } from '@/components/budget/EarlyTreasuryLink';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { GroupCardIdentity } from '@/components/proposals/GroupCardIdentity';
import { cx, focusRing, raisedPanel as panel } from '@/components/ui/classes';
import { useFundingGroupCopy } from '@/hooks/useFundingGroupCopy';
import { recordHandoff } from '@/lib/external/recordHandoff';
import { mboDirectoryPath, mboPageFrame, mboPath } from '@/lib/mboRoutes';
import { mboFundingRole, type MboGroup } from '@/lib/mboGroups';
import { isPaymentRecord } from '@/lib/proposalScope';
import type { MboGroupDetail } from '@/lib/mboGroupDetail';
import { MboCycleFigures, MboCycleSources } from './MboCycleFigures';
import { mboDetailFrame, mboDetailGrid } from './MboDetailRecovery';
import { MboFundingProcess } from './MboFundingProcess';
import { MboOwnWork } from './MboOwnWork';
import { MboReportedFigures } from './MboReportedFigures';
import { MboTreasuryContracts } from './MboTreasuryContracts';
import { MboSourceLine, hostOf } from './MboSourceLine';

function Identity({
  detail,
  ownerless,
  headingId,
}: {
  detail: MboGroupDetail;
  ownerless: boolean;
  headingId: string;
}) {
  const t = useTranslations('mboDetail');
  const directory = useTranslations('mboDirectory');
  const copy = useFundingGroupCopy();
  const heading = useRef<HTMLHeadingElement>(null);
  const { identity } = detail;
  // Moving to the page puts focus on its heading, unless something else has it.
  useEffect(() => {
    if (!document.activeElement || document.activeElement === document.body)
      heading.current?.focus();
  }, [identity.slug]);
  const kindLabel =
    copy(identity.slug, 'kindLabel', identity.kindLabel) ?? identity.kindLabel;
  const name = (
    <span lang="en" translate="no">
      {identity.name}
    </span>
  );
  if (identity.variant === 'entity-linked')
    return (
      <div
        role="group"
        aria-labelledby={headingId}
        className="gap-space-3 flex min-w-0 flex-col items-start"
      >
        <h1
          id={headingId}
          ref={heading}
          tabIndex={-1}
          className={cx('type-title-xl min-w-0 wrap-anywhere', focusRing)}
        >
          {name}
        </h1>
        <Badge kind="neutral">{kindLabel}</Badge>
        <div
          data-link-block="entity"
          className="border-border-subtle rounded-medium p-space-5 min-w-0 border wrap-anywhere [&>a]:min-h-11"
        >
          <Link href={identity.entity.href} arrow>
            {t('entityProfile')}
          </Link>
        </div>
      </div>
    );
  const { officialSite } = identity;
  const site =
    officialSite && recordHandoff(officialSite.url, officialSite.host);
  return (
    <div
      role="group"
      aria-labelledby={headingId}
      className="gap-space-3 flex min-w-0 flex-col items-start"
    >
      <GroupCardIdentity
        id={headingId}
        headingLevel={1}
        headingRef={heading}
        logo={identity.logo}
        ownerless={ownerless}
        name={name}
        kindLabel={kindLabel}
      />
      <p className="type-label">
        {directory('fundingRole', { role: directory(mboFundingRole(detail)) })}
      </p>
      <p lang="en" translate="no" className="type-body text-text-secondary">
        {identity.description}
      </p>
      {site && (
        <ExternalLink handoff={site} label={t('officialWebsite')}>
          {t('officialWebsite')}{' '}
          <span translate="no" className="wrap-anywhere">
            ({officialSite.host})
          </span>
        </ExternalLink>
      )}
    </div>
  );
}

function Relationships({
  detail,
  groups,
}: {
  detail: MboGroupDetail;
  groups?: readonly MboGroup[];
}) {
  const t = useTranslations('mboDetail');
  const directory = useTranslations('mboDirectory');
  const id = useId();
  if (!detail.relationships.length) return null;
  return (
    <section aria-labelledby={id} className="gap-space-3 flex flex-col">
      <h2 id={id} className="type-title-lg">
        {t('relationships')}
      </h2>
      <ul className="gap-space-3 flex flex-col">
        {detail.relationships.map((relation) => {
          const target = groups?.find(
            (group) => group.slug === relation.groupSlug,
          );
          const key =
            relation.type === 'project-of' ? 'projectOf' : 'relatedProject';
          const host = hostOf(relation.url);
          const outside = !target
            ? recordHandoff(relation.url, host)
            : undefined;
          return (
            <li
              key={`${relation.type}/${relation.groupSlug}`}
              className={`${panel} gap-space-2 flex flex-col`}
            >
              {target ? (
                <Link href={mboPath(target.slug)}>
                  {directory(key, { name: target.name })}
                </Link>
              ) : (
                outside && (
                  <ExternalLink
                    handoff={outside}
                    label={directory(key, { name: host })}
                  />
                )
              )}
              <MboSourceLine {...relation.source} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Sources({
  detail,
  children,
}: {
  detail: MboGroupDetail;
  children?: ReactNode;
}) {
  const t = useTranslations('mboDetail');
  const directory = useTranslations('mboDirectory');
  const id = useId();
  const roles = Object.entries(detail.fundingRoles).flatMap(([key, value]) =>
    (value.evidence ?? []).map((source) => ({
      ...source,
      label: directory(key === 'recipient' ? 'recipient' : 'administrator'),
    })),
  );
  return (
    <aside
      aria-labelledby={id}
      className={`${panel} lg:sticky-rail gap-space-5 flex flex-col`}
    >
      <h2 id={id} className="type-title-sm">
        {t('sources')}
      </h2>
      <div className="gap-space-2 flex flex-col">
        <h3 className="type-label">{directory('identity')}</h3>
        <MboSourceLine {...detail.identity.identitySource} />
      </div>
      {roles.length > 0 && (
        <div className="gap-space-2 flex flex-col">
          <h3 className="type-label">{t('roleSources')}</h3>
          <ul className="gap-space-3 flex flex-col">
            {roles.map((source, i) => (
              <li key={`${source.url}/${i}`}>
                <p className="type-body-small">{source.label}</p>
                <MboSourceLine
                  url={source.url}
                  readAt={source.readAt}
                  note={source.note}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
      {detail.provenance.sources.length > 0 && (
        <div className="gap-space-2 flex flex-col">
          <h3 className="type-label">{t('records')}</h3>
          <ul className="gap-space-3 flex flex-col">
            {detail.provenance.sources.map((source) => (
              <li key={source.key}>
                <MboSourceLine
                  url={source.url}
                  readAt={source.readAt}
                  label={source.label}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
      {detail.provenance.coverage.length > 0 && (
        <div className="gap-space-2 flex flex-col">
          <h3 className="type-label">{t('coverage')}</h3>
          <ul className="type-body-small text-text-secondary gap-space-2 ps-space-5 flex list-disc flex-col">
            {detail.provenance.coverage.map((line, i) => (
              // Coverage lines are free text and may repeat.
              <li key={i} lang="en" translate="no">
                {line}
              </li>
            ))}
          </ul>
        </div>
      )}
      {children}
    </aside>
  );
}

/** Figures follow the cycle the funding process selected, never the raw address. */
function figuresScope(detail: MboGroupDetail, group?: MboGroup) {
  const funding = detail.process;
  if (!group || funding.status !== 'published') return undefined;
  // A record of past payments has no funding model, and still has figures.
  if (
    group.fundingSummary?.state === 'not-applicable' &&
    !isPaymentRecord(funding.mechanism?.kind)
  )
    return undefined;
  const cycle = funding.cycles.find(
    ({ slug }) => slug === funding.selectedCycle,
  );
  return cycle && { group, cycle: { slug: cycle.slug, label: cycle.label } };
}

export function MboDetail({
  detail,
  group,
  groups,
}: {
  detail: MboGroupDetail;
  /** The directory entry, when the directory could be read. */
  group?: MboGroup;
  groups?: readonly MboGroup[];
}) {
  const t = useTranslations('mboRoutes');
  const shell = useTranslations('shell');
  const figures = figuresScope(detail, group);
  const paymentRecord =
    'mechanism' in detail.process &&
    isPaymentRecord(detail.process.mechanism?.kind);
  const hasFunding =
    !paymentRecord &&
    detail.process.status !== 'no-process' &&
    group?.fundingSummary?.state !== 'not-applicable';
  const headingId = useId();
  const frame = mboPageFrame(detail.identity, {
    home: shell('home'),
    title: shell('mbos'),
  });
  return (
    <div className={mboDetailFrame}>
      <Breadcrumbs items={frame.breadcrumbs} />
      {/* One page: below 1024 px the sources follow the content. */}
      <div className={mboDetailGrid} data-content-reveal>
        <div data-slot="main" className="gap-space-6 flex min-w-0 flex-col">
          <Identity
            detail={detail}
            ownerless={paymentRecord}
            headingId={headingId}
          />
          {paymentRecord && <EarlyTreasuryLink />}
          <Relationships detail={detail} groups={groups} />
          <MboFundingProcess detail={detail} groups={groups} />
          {figures && <MboCycleFigures {...figures} />}
          {hasFunding && (
            <MboTreasuryContracts
              group={detail.identity.slug}
              cycles={
                'cycles' in detail.process ? (detail.process.cycles ?? []) : []
              }
            />
          )}
          <MboReportedFigures
            detail={detail}
            hasCycleFigures={Boolean(figures)}
          />
          <MboOwnWork ownWork={detail.ownWork} />
          <Link href={mboDirectoryPath} arrow>
            {t('allGroups')}
          </Link>
        </div>
        <Sources detail={detail}>
          {figures && !paymentRecord && <MboCycleSources {...figures} />}
        </Sources>
      </div>
    </div>
  );
}
