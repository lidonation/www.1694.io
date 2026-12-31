'use client';

import { linksCatalyst } from '@/lib/catalystProposals';
import { SplitReadingRail } from '@/components/layout/SplitReadingRail';

import { PlaceholderPanel } from '@/components/ui/ShapedLoader';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { moneyValues } from '@/components/formatting/Money';
import { Alert } from '@/components/ui/Alert';
import {
  FundingFigures,
  fundingFigure,
} from '@/components/budget/FundingFigures';
import { Badge } from '@/components/ui/Badge';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { entityTrail } from '@/lib/pageTrails';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { RouteNavigation } from '@/components/ui/RouteNavigation';
import { StatePanel } from '@/components/ui/StatePanel';
import { ActionId } from '@/components/governance/ActionId';
import {
  actionStatusBadges,
  actionTypeKeys,
} from '@/components/governance/actionPresentation';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { proposalPath } from '@/lib/proposalDetail';
import { entityDirectoryPath, entityPath } from '@/lib/entityRoutes';
import {
  entityLogo,
  entityProfilePreview,
  entityStatus,
  hasOwnFigures,
  type EntityProfile as Profile,
  type EntityProfileAction,
  type EntityProfileProposal,
  type EntityProfileResult,
} from '@/lib/entityProfile';
import { getEntityList } from '@/services/requests/getEntityProfile';
import { CatalystProposalsPanel } from '@/components/catalyst/CatalystProposalsPanel';
import { EntityOwnershipBand, useEntityAccess } from './EntityOwnership';
import { EntityFundsFigures } from './EntityFunds';
import { EntityLinkBlock } from './EntityLinkBlock';
import { EntityStatusBadge } from './EntityStatusBadge';
import { EntityTile } from './EntityTile';
import { LinkedWallet } from './LinkedWallet';
import { useEntityDate } from './useEntityDate';
import { useEntityTranslations } from './useEntityTranslations';

const useProfileTranslations = () => useTranslations('entityProfile');

function Section({
  name,
  title,
  children,
}: {
  name: string;
  title: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      data-entity-section={name}
      className="gap-space-4 flex min-w-0 flex-col"
    >
      <h2 id={id} className="type-title-md">
        {title}
      </h2>
      {children}
    </section>
  );
}

function SourceLine({
  source,
  recordedOn,
}: {
  source: 'public_record' | 'entity';
  recordedOn: string;
}) {
  const t = useProfileTranslations();
  const date = useEntityDate()(recordedOn);
  return (
    <p className="type-caption text-text-secondary" data-detail-source={source}>
      {t(source === 'entity' ? 'identity.fromEntity' : 'identity.fromRecord', {
        date,
      })}
    </p>
  );
}

const linkText = (url: string) =>
  url.replace(/^https?:\/\//, '').replace(/\/$/, '');

function Identity({ profile }: { profile: Profile }) {
  const t = useProfileTranslations();
  const { description, links, logo } = profile.identity;
  return (
    <Section name="identity" title={t('identity.title')}>
      <div className="gap-space-1 flex min-w-0 flex-col">
        <h3 className="type-label">{t('identity.about')}</h3>
        {description ? (
          <>
            <p
              className="type-body wrap-anywhere whitespace-pre-line"
              translate="no"
              lang="und"
            >
              {description.value}
            </p>
            <SourceLine {...description} />
          </>
        ) : (
          <p className="type-body-small text-text-secondary">
            {t('identity.noDescription')}
          </p>
        )}
      </div>
      {links.map((link) => {
        const label = t(`identity.links.${link.kind}`);
        const address = linkText(link.value);
        return (
          <div
            key={`${link.kind}-${link.value}`}
            className="gap-space-1 flex min-w-0 flex-col"
          >
            <h3 className="type-label">{label}</h3>
            <span className="min-w-0 wrap-anywhere [&>a]:inline-block [&>a]:break-all">
              <Link
                href={link.value}
                external
                aria-label={t('identity.linkName', { label, address })}
              >
                <span translate="no">{address}</span>
              </Link>
            </span>
            <SourceLine {...link} />
          </div>
        );
      })}
      <p className="type-caption text-text-secondary">
        {t(
          !logo
            ? 'identity.noLogo'
            : logo.source === 'entity'
              ? 'identity.logoShown'
              : 'identity.logoPublic',
        )}
      </p>
    </Section>
  );
}

/** After "All n", focus moves to the list it replaced the button with. */
function useListFocus(ready: boolean) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (ready) list.current?.focus();
  }, [ready]);
  return list;
}

function useAllRows<L extends 'governance-actions' | 'proposals'>(
  slug: string,
  list: L,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['entity-list', slug, list],
    queryFn: () => getEntityList(slug, list),
    enabled,
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

function ShowAll({
  total,
  label,
  query,
  onShow,
  shown,
}: {
  total: number;
  label: string;
  query: { isFetching: boolean; isError: boolean };
  onShow: () => void;
  shown: boolean;
}) {
  const t = useProfileTranslations();
  if (total <= entityProfilePreview) return null;
  return (
    <div className="gap-space-2 flex flex-col items-start">
      {!shown || query.isError ? (
        <Button variant="secondary" onClick={onShow}>
          {label}
        </Button>
      ) : null}
      <p role="status" className="type-body-small empty:hidden">
        {shown && query.isFetching ? t('lists.loading') : ''}
        {shown && query.isError ? t('lists.failed') : ''}
      </p>
    </div>
  );
}

function ActionRow({ action }: { action: EntityProfileAction }) {
  const t = useProfileTranslations();
  const reference = useTranslations('governanceReference');
  const date = useEntityDate()(action.recordedOn);
  const titleId = useId();
  const title = action.title ?? t('actions.titleUnavailable');
  return (
    <li>
      <article
        aria-labelledby={titleId}
        className="bg-surface-raised border-border-subtle rounded-large p-space-5 gap-space-3 flex min-w-0 flex-col border"
      >
        <div className="gap-space-2 flex flex-wrap empty:hidden">
          {action.type && (
            <Badge kind="neutral" outlined>
              {reference(`type.${actionTypeKeys[action.type]}`)}
            </Badge>
          )}
          {action.status && (
            <Badge {...actionStatusBadges[action.status]}>
              {action.status === 'voting'
                ? reference('status.votingOpen')
                : reference(`status.${action.status}`)}
            </Badge>
          )}
        </div>
        <h3
          id={titleId}
          title={title}
          className="type-title-sm line-clamp-2 wrap-anywhere"
          {...(action.title ? { lang: 'und', translate: 'no' as const } : {})}
        >
          {title}
        </h3>
        {action.withdrawalTotalLovelace && (
          <p className="type-body">
            {t.rich(
              'actions.requested',
              moneyValues({
                amount: {
                  lovelace: action.withdrawalTotalLovelace,
                  context: 'plain',
                },
              }),
            )}
          </p>
        )}
        <ActionId id={action.id} />
        <p className="type-caption text-text-secondary">
          {t(`actions.basis.${action.basis}`, { date })}
        </p>
        <span className="inline-flex [&>a]:min-h-11">
          <Link
            href={`${governanceActionPath}/${encodeURIComponent(action.id)}`}
            aria-label={t('actions.viewName', { title })}
            arrow
          >
            {t('actions.view')}
          </Link>
        </span>
      </article>
    </li>
  );
}

function Actions({ profile }: { profile: Profile }) {
  const t = useProfileTranslations();
  const [shown, setShown] = useState(false);
  const page = profile.governanceActions;
  const all = useAllRows(profile.slug, 'governance-actions', shown);
  const listRef = useListFocus(shown && Boolean(all.data));
  const name = profile.identity.name.value;
  const rows =
    shown && all.data ? all.data : page.data.slice(0, entityProfilePreview);
  return (
    <Section
      name="governance-actions"
      title={t('actions.title', { count: page.totalItems })}
    >
      {page.totalItems === 0 ? (
        <StatePanel title={t('actions.noneTitle')}>
          {profile.proposals?.totalItems
            ? t('actions.noneBody', { name })
            : t('actions.noneBodyAlone', { name })}
        </StatePanel>
      ) : (
        <ul
          ref={listRef}
          tabIndex={-1}
          className="gap-space-4 rounded-medium flex min-w-0 flex-col"
        >
          {rows.map((action) => (
            <ActionRow key={action.id} action={action} />
          ))}
        </ul>
      )}
      <ShowAll
        total={page.totalItems}
        label={t('actions.all', { count: page.totalItems })}
        query={all}
        shown={shown}
        onShow={() => (shown ? all.refetch() : setShown(true))}
      />
    </Section>
  );
}

function ProposalRow({ proposal }: { proposal: EntityProfileProposal }) {
  const t = useProfileTranslations();
  const { interfaceLabel, label } = proposal.status;
  return (
    <li className="border-border-subtle py-space-4 gap-space-2 flex min-w-0 flex-col border-b last:border-b-0">
      <div className="gap-space-3 flex min-w-0 flex-wrap items-start justify-between">
        <span
          className="min-w-0 flex-1 wrap-anywhere"
          translate="no"
          lang="und"
        >
          <Link href={proposalPath(proposal.id)}>{proposal.title}</Link>
        </span>
        <span
          translate={interfaceLabel ? undefined : 'no'}
          lang={interfaceLabel ? undefined : 'und'}
        >
          <Badge kind="neutral" outlined>
            {interfaceLabel
              ? t(`proposals.fundingStatus.${interfaceLabel}`)
              : label}
          </Badge>
        </span>
      </div>
      <p
        className="type-body-small text-text-secondary wrap-anywhere"
        translate="no"
        lang="und"
      >
        {proposal.group.name} · {proposal.cycle.label}
      </p>
      {proposal.funding && (
        <FundingFigures
          variant="inline"
          requested={fundingFigure(proposal.funding.requested)}
          awarded={fundingFigure(proposal.funding.awarded)}
          distributed={fundingFigure(proposal.funding.distributed)}
        />
      )}
    </li>
  );
}

function Proposals({
  profile,
  page,
}: {
  profile: Profile;
  page: NonNullable<Profile['proposals']>;
}) {
  const t = useProfileTranslations();
  const [shown, setShown] = useState(false);
  const all = useAllRows(profile.slug, 'proposals', shown);
  const listRef = useListFocus(shown && Boolean(all.data));
  const rows =
    shown && all.data ? all.data : page.data.slice(0, entityProfilePreview);
  return (
    <Section
      name="proposals"
      title={t('proposals.title', { count: page.totalItems })}
    >
      {page.totalItems === 0 ? (
        <p className="type-body-small text-text-secondary">
          {t('proposals.none')}
        </p>
      ) : (
        <ul
          ref={listRef}
          tabIndex={-1}
          className="rounded-medium flex min-w-0 flex-col"
        >
          {rows.map((proposal) => (
            <ProposalRow key={proposal.id} proposal={proposal} />
          ))}
        </ul>
      )}
      <ShowAll
        total={page.totalItems}
        label={t('proposals.all', { count: page.totalItems })}
        query={all}
        shown={shown}
        onShow={() => (shown ? all.refetch() : setShown(true))}
      />
    </Section>
  );
}

/** Where proposals and figures would be: a group-entity keeps them on its group page. */
function GroupBlock({ groups }: { groups: Profile['alsoOn1694']['groups'] }) {
  const t = useProfileTranslations();
  return (
    <Section name="group" title={t('group.title')}>
      {groups.map((group) => (
        <EntityLinkBlock
          key={group.slug}
          to="group"
          name={group.name}
          groupSlug={group.slug}
        />
      ))}
    </Section>
  );
}

function Wallets({ profile }: { profile: Profile }) {
  const t = useProfileTranslations();
  return (
    <Section name="linked-wallets" title={t('wallets.title')}>
      {profile.linkedWallets.length ? (
        <ul className="gap-space-4 flex min-w-0 flex-col">
          {profile.linkedWallets.map((wallet) => (
            <li key={wallet.action.href}>
              <LinkedWallet {...wallet} showHandle />
            </li>
          ))}
        </ul>
      ) : (
        <div className="gap-space-1 flex flex-col">
          <p className="type-body">{t('wallets.none')}</p>
          <p className="type-body-small text-text-secondary">
            {t('wallets.noneHint')}
          </p>
        </div>
      )}
    </Section>
  );
}

function AlsoOn({ profile }: { profile: Profile }) {
  const t = useProfileTranslations();
  const { dreps } = profile.alsoOn1694;
  if (!dreps.length) return null;
  return (
    <Section name="also-on" title={t('also.title')}>
      {dreps.map((drep) => (
        <EntityLinkBlock
          key={drep.id}
          to="drep"
          name={profile.identity.name.value}
          drepId={drep.id}
          showId={dreps.length > 1}
        />
      ))}
    </Section>
  );
}

function Dispute({ slug }: { slug: string }) {
  const t = useProfileTranslations();
  return (
    <Section name="dispute" title={t('dispute.title')}>
      <span className="inline-flex [&>a]:min-h-11">
        <Link href={entityPath(slug, 'dispute')}>{t('dispute.link')}</Link>
      </span>
      <p className="type-body-small text-text-secondary">{t('dispute.body')}</p>
    </Section>
  );
}

function Head({ profile }: { profile: Profile }) {
  const t = useProfileTranslations();
  const parts = useEntityTranslations();
  const date = useEntityDate();
  const status = entityStatus(profile);
  const name = profile.identity.name.value;
  const since = date(profile.identity.status.recordedOn);
  const logo = entityLogo(profile);
  let line = t('statusLine.unclaimed', { name });
  const wallets = profile.linkedWallets.length;
  // Linked wallets are not published yet (#516): never say "0 wallets linked".
  if (status === 'claimed' || (status === 'wallet-linked' && !wallets))
    line = t('statusLine.claimed', { date: since });
  // Only a profile whose last manager went can be not claimed with links in force.
  else if (status === 'unclaimed' && wallets)
    line = t('statusLine.notClaimedLinked', { date: since, count: wallets });
  else if (status === 'wallet-linked')
    line = t('statusLine.walletLinked', {
      date: since,
      count: wallets,
    });
  return (
    <header className="gap-space-4 flex min-w-0 items-start">
      <EntityTile
        name={name}
        logoUrl={logo?.light}
        darkLogoUrl={logo?.dark}
        plate={logo?.plate}
      />
      <div className="gap-space-2 flex min-w-0 flex-1 flex-col">
        <h1 className="type-title-xl wrap-anywhere" translate="no" lang="und">
          {name}
        </h1>
        <div className="gap-space-3 flex flex-wrap items-center">
          <span className="type-body-small text-text-secondary">
            {parts(`kinds.${profile.identity.kind.value}`)}
          </span>
          <EntityStatusBadge status={status} />
        </div>
        <p className="type-body-small">{line}</p>
      </div>
    </header>
  );
}

/** The head, stale notice and tabs shared by every entity tab. */
export function EntityProfileHeader({ profile }: { profile: Profile }) {
  const t = useProfileTranslations();
  const locale = useLocale();
  const date = useEntityDate();
  const base = `/${locale}${entityPath(profile.slug)}`;
  const access = useEntityAccess();
  const ownership = useTranslations('entityOwnership');
  return (
    <>
      <Head profile={profile} />
      <EntityOwnershipBand
        slug={profile.slug}
        name={profile.identity.name.value}
      />
      <RouteNavigation
        label={t('tabs.label')}
        items={[
          { label: t('tabs.profile'), href: base },
          { label: t('tabs.bodyOfWork'), href: `${base}/body-of-work` },
          { label: t('tabs.record'), href: `${base}/record` },
          ...(access?.isManager
            ? [
                { label: ownership('edit'), href: `${base}/edit` },
                { label: ownership('wallets'), href: `${base}/wallets` },
              ]
            : []),
        ]}
      />
    </>
  );
}

function Loaded({ profile }: { profile: Profile }) {
  const t = useProfileTranslations();
  const name = profile.identity.name.value;
  const stub = { slug: profile.slug, name, status: entityStatus(profile) };
  return (
    <>
      <EntityProfileHeader profile={profile} />
      {/* From 1024 px: Identity, then the rest of the side column, beside the main column. */}
      <div className="gap-space-6 shell:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] grid min-w-0 grid-cols-1">
        <SplitReadingRail className="gap-space-6 shell:sticky-rail shell:col-start-2 shell:row-start-1 shell:flex shell:flex-col contents min-w-0">
          <div className="min-w-0">
            <Identity profile={profile} />
          </div>
          <div className="gap-space-6 shell:col-start-1 shell:row-start-1 shell:flex shell:flex-col contents min-w-0">
            <Actions profile={profile} />
            {linksCatalyst(profile) && (
              <CatalystProposalsPanel slug={profile.slug} name={name} />
            )}
            {hasOwnFigures(profile) ? (
              <>
                <Proposals profile={profile} page={profile.proposals} />
                <Section name="funds" title={t('funds.title')}>
                  <EntityFundsFigures
                    funds={profile.funds}
                    awards={profile.awardedTotals}
                    awardItems={profile.awardItems}
                    entity={stub}
                  />
                </Section>
              </>
            ) : (
              <GroupBlock groups={profile.alsoOn1694.groups} />
            )}
          </div>
          <div className="gap-space-6 shell:flex shell:flex-col contents min-w-0">
            <Wallets profile={profile} />
            <AlsoOn profile={profile} />
            <Dispute slug={profile.slug} />
          </div>
        </SplitReadingRail>
      </div>
    </>
  );
}

export function EntityProfile({
  slug,
  result,
  loading = false,
  onRetry,
}: {
  slug: string;
  result: Exclude<EntityProfileResult, { status: 'moved' }>;
  loading?: boolean;
  onRetry: () => unknown;
}) {
  const t = useProfileTranslations();
  const profile = result.status === 'found' ? result.value : undefined;
  const missing = result.status === 'not-found' && !loading;
  const asked = profile?.identity.name.value ?? slug;
  let state: string = result.status;
  if (loading) state = 'loading';
  return (
    <article
      className="base_container text-text-primary py-space-6 gap-space-6 flex min-w-0 flex-col wrap-anywhere"
      data-entity-state={state}
    >
      <Breadcrumbs items={entityTrail(t, missing ? undefined : asked)} />
      {loading && (
        <>
          <h1 className="sr-only">{t('loading')}</h1>
          <LoadingPlaceholder label={t('loading')}>
            <div className="gap-space-4 flex">
              <Skeleton className="rounded-pill size-12 shrink-0" />
              <div className="gap-space-2 grid flex-1">
                <Skeleton className="h-10 w-2/3" />
                <Skeleton className="h-5 w-1/2" />
              </div>
            </div>
            <div className="gap-space-6 shell:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] grid">
              <div className="gap-space-5 grid">
                <PlaceholderPanel className="min-h-44" />
                <PlaceholderPanel className="min-h-48" />
              </div>
              <div className="gap-space-5 grid content-start">
                <PlaceholderPanel className="min-h-36" />
                <PlaceholderPanel className="min-h-40" />
              </div>
            </div>
          </LoadingPlaceholder>
        </>
      )}
      {!loading && result.status === 'failed' && (
        <StatePanel
          title={t('failed.title')}
          headingLevel={1}
          actions={[
            {
              variant: 'secondary',
              onClick: onRetry,
              children: t('failed.retry'),
            },
          ]}
        >
          {t('failed.body')}
        </StatePanel>
      )}
      {!loading && result.status === 'not-found' && (
        <StatePanel title={t('notFound.title')} headingLevel={1}>
          <p className="mb-space-3">{t('notFound.body')}</p>
          <Link href={entityDirectoryPath}>{t('notFound.link')}</Link>
        </StatePanel>
      )}
      {!loading && profile && (
        <div data-content-reveal className="gap-space-6 flex min-w-0 flex-col">
          <Loaded profile={profile} />
        </div>
      )}
    </article>
  );
}
