'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { SelectButton } from '@/components/ui/SelectButton';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { GroupCardIdentity } from '@/components/proposals/GroupCardIdentity';
import { cx, focusRing, raisedPanel as panel } from '@/components/ui/classes';
import { useFundingGroupCopy } from '@/hooks/useFundingGroupCopy';
import { useMboUrl } from '@/hooks/useMboUrl';
import { recordHandoff } from '@/lib/external/recordHandoff';
import { mboDirectoryPath, mboPageFrame, mboPath } from '@/lib/mboRoutes';
import { mboFundingRole, type MboGroup } from '@/lib/mboGroups';
import type { MboGroupDetail } from '@/lib/mboGroupDetail';
import { MboCycleFigures, MboCycleSources } from './MboCycleFigures';
import { MboOwnWork } from './MboOwnWork';
import { MboSourceLine, hostOf } from './MboSourceLine';

/** The cycle address state from the route foundation (#528). */
function CycleChoice({
  group,
  selected,
  unknown,
  write,
}: {
  group: MboGroup;
  selected?: MboGroup['cycles'][number];
  unknown: boolean;
  write: ReturnType<typeof useMboUrl>['write'];
}) {
  const t = useTranslations('mboRoutes');
  return (
    <>
      {unknown && (
        <Alert kind="info" title={t('cycle')}>
          {t('unknownCycle')}
        </Alert>
      )}
      {group.cycles.length > 0 && (
        <SelectButton
          label={t('cycle')}
          value={(!unknown && selected?.slug) || 'default'}
          options={[
            { value: 'default', label: t('defaultCycle') },
            ...group.cycles.map((item) => ({
              value: item.slug,
              label: item.label,
            })),
          ]}
          onValueChange={(value) =>
            write({ cycle: value === 'default' ? undefined : value })
          }
        />
      )}
      {selected && !unknown && (
        <section aria-label={t('cycle')}>
          <h2 lang="en" translate="no" className="type-title-sm">
            {selected.label}
          </h2>
        </section>
      )}
    </>
  );
}

function Identity({
  detail,
  headingId,
}: {
  detail: MboGroupDetail;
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
  const role = (
    <p className="type-label">
      {directory('fundingRole', { role: directory(mboFundingRole(detail)) })}
    </p>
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
        {role}
        <Link href={identity.entity.href} arrow>
          {t('entityProfile')}
        </Link>
      </div>
    );
  const site = recordHandoff(
    identity.officialSite.url,
    identity.officialSite.host,
  );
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
        name={name}
        kindLabel={kindLabel}
      />
      {role}
      <p lang="en" translate="no" className="type-body text-text-secondary">
        {identity.description}
      </p>
      {site && (
        <ExternalLink handoff={site} label={t('officialWebsite')}>
          {t('officialWebsite')}{' '}
          <span translate="no" className="wrap-anywhere">
            ({identity.officialSite.host})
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
      className={`${panel} gap-space-5 flex flex-col`}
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
          <ul className="type-body-small text-text-secondary gap-space-2 flex list-disc flex-col ps-5">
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
  const { state, write, dropped } = useMboUrl(true);
  const requested = state.cycle ?? group?.defaultCycle;
  const selected = group?.cycles.find(({ slug }) => slug === requested);
  const unknownCycle =
    dropped.includes('cycle') || Boolean(state.cycle && !selected);
  // Figures follow only a recognised cycle of a group that funds work.
  const figuresCycle =
    !unknownCycle && group?.fundingSummary?.state !== 'not-applicable'
      ? selected
      : undefined;
  const headingId = useId();
  const frame = mboPageFrame(detail.identity, {
    home: shell('home'),
    title: shell('mbos'),
  });
  return (
    <div className="gap-space-6 py-space-6 text-text-primary flex min-w-0 flex-col">
      <Breadcrumbs items={frame.breadcrumbs} />
      {/* One page: below 1024 px the sources follow the content. */}
      <div className="gap-space-6 grid min-w-0 items-start min-[1024px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div data-slot="main" className="gap-space-6 flex min-w-0 flex-col">
          <Identity detail={detail} headingId={headingId} />
          <Relationships detail={detail} groups={groups} />
          {group && (
            <CycleChoice
              group={group}
              selected={selected}
              unknown={unknownCycle}
              write={write}
            />
          )}
          {group && figuresCycle && (
            <MboCycleFigures group={group} cycle={figuresCycle} />
          )}
          <MboOwnWork ownWork={detail.ownWork} />
          <Link href={mboDirectoryPath} arrow>
            {t('allGroups')}
          </Link>
        </div>
        <Sources detail={detail}>
          {group && figuresCycle && (
            <MboCycleSources group={group} cycle={figuresCycle} />
          )}
        </Sources>
      </div>
    </div>
  );
}
