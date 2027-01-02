'use client';

import { Fragment, useId, useMemo, type ReactNode } from 'react';
import {
  useQueries,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { groupPagePath } from '@/components/entities/EntityLinkBlock';
import { EntityStatusBadge } from '@/components/entities/EntityStatusBadge';
import { EntityTile } from '@/components/entities/EntityTile';
import { Money } from '@/components/formatting/Money';
import type { EntityAttribution } from '@/lib/entityAttribution';
import type { EntityBodyOfWork } from '@/lib/entityBodyOfWork';
import { entityBadgeStatus, type EntityProfile } from '@/lib/entityProfile';
import { entityDirectoryPath, entityPath } from '@/lib/entityRoutes';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import {
  treasuryRecord,
  treasuryUnread,
  type TreasuryRecord,
} from '@/lib/treasuryRecord';
import { getEntityAwards } from '@/services/requests/getEntityAwards';
import { getEntityBodyOfWork } from '@/services/requests/getEntityBodyOfWork';
import { getEntityProfile } from '@/services/requests/getEntityProfile';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import type { getGovernanceActionDetail } from '@/services/requests/governanceActions';
import { actionDetail } from './actionDetail';
import { CastFact, CastLink, CastReading, CastUnread } from './CastParts';
import { CastRow } from './CastRow';
import { TreasurySide } from './TreasurySide';

export type ListedAction = { action: string; title?: string | null };
type ActionQuery = UseQueryResult<
  Awaited<ReturnType<typeof getGovernanceActionDetail>>
>;

const useWhoTranslations = () => useTranslations('votingCenter.who');
const reading = {
  retry: false,
  refetchOnWindowFocus: false,
  staleTime: 60_000,
} as const;
const shownAddresses = 5;

function EntitySide({
  entity,
  profile,
  work,
}: {
  entity: EntityAttribution;
  profile: UseQueryResult<EntityProfile>;
  work: UseQueryResult<EntityBodyOfWork>;
}) {
  const t = useWhoTranslations();
  const parts = useTranslations('entityParts');
  const title = useId();
  const identity = profile.data?.identity;
  const website = identity?.links.find(({ kind }) => kind === 'website')?.value;
  const repositories = () => {
    if (work.data) return work.data.repositories.length;
    return t(work.isPending ? 'reading' : 'notRead');
  };
  return (
    <section aria-labelledby={title} className="cast-side">
      <div className="cast-entity">
        <EntityTile
          name={entity.name}
          logoUrl={entity.logo?.light}
          darkLogoUrl={entity.logo?.dark}
        />
        <div>
          <h3 id={title} translate="no" lang="und">
            {entity.name}
          </h3>
          <div className="cast-entity-facts">
            {identity && (
              <span className="cast-quiet">
                {parts(`kinds.${identity.kind.value}`)}
              </span>
            )}
            <EntityStatusBadge status={entityBadgeStatus(entity.status)} />
          </div>
        </div>
      </div>
      {profile.isPending && <CastReading />}
      {profile.isError && !profile.data && (
        <CastUnread query={profile}>{t('detailsNotRead')}</CastUnread>
      )}
      {identity?.description && (
        <p translate="no" lang="und">
          {identity.description.value}
        </p>
      )}
      <dl className="cast-facts">
        {website && (
          <CastFact label={t('website')}>
            <CastLink href={website} external>
              {website.replace(/^https?:\/\/(www\.)?|[/?#].*$/g, '')}
            </CastLink>
          </CastFact>
        )}
        <CastFact label={t('repositories')}>{repositories()}</CastFact>
        <CastFact label={t('linkedBy')}>
          {t(`basis.${entity.tie.basis}`)}
        </CastFact>
      </dl>
      <CastLink href={entityPath(entity.slug)}>{t('fullRecord')}</CastLink>
    </section>
  );
}

/** An organisation that is also a funding group has its totals on the group page. */
function GroupSide({
  name,
  groups,
  work,
}: {
  name: string;
  groups: readonly string[];
  work?: EntityBodyOfWork;
}) {
  const t = useTranslations('entityParts.linkBlock.group');
  const title = useId();
  return (
    <section aria-labelledby={title} className="cast-side">
      <h3 id={title}>{t('title')}</h3>
      {groups.map((slug) => {
        const group =
          work?.groups.find((known) => known.slug === slug)?.name ?? name;
        return (
          <Fragment key={slug}>
            <p>{t('text', { name: group })}</p>
            <CastLink href={groupPagePath(slug)}>
              {groups.length > 1 ? t('linkName', { name: group }) : t('link')}
            </CastLink>
          </Fragment>
        );
      })}
    </section>
  );
}

/** Other live actions that return their deposit to the same address. It does not say who proposed them. */
function SameAddress({
  action,
  address,
  listed,
}: {
  action: string;
  address: string;
  listed: readonly ListedAction[];
}) {
  const t = useWhoTranslations();
  const wallet = useTranslations('entityParts.wallet');
  const review = useTranslations('votingCenter.review');
  const id = canonicalGovernanceActionId(action);
  const others = listed.filter(
    (other) => canonicalGovernanceActionId(other.action) !== id,
  );
  const reads = useQueries({
    queries: others.map((other) => actionDetail(other.action, true)),
  });
  // An action without a published address cannot be compared either.
  const unread = reads.filter(
    ({ isPending, data }) =>
      !isPending &&
      !(data?.kind === 'ok' && data.data.identity.depositReturnAddress),
  );
  return (
    <>
      {reads.map(({ data }, i) =>
        data?.kind === 'ok' &&
        data.data.identity.depositReturnAddress === address ? (
          <p key={others[i].action} className="cast-note-box">
            <span>
              {t.rich('chain.same', {
                title: () => (
                  <strong translate="no" lang="und">
                    {others[i].title ?? review('untitled')}
                  </strong>
                ),
              })}
            </span>
          </p>
        ) : null,
      )}
      {reads.some(({ isPending }) => isPending) && <CastReading />}
      {unread.length > 0 && (
        <CastUnread
          query={{
            isFetching: unread.some(({ isFetching }) => isFetching),
            refetch: () => unread.forEach(({ refetch }) => void refetch()),
          }}
        >
          {wallet('sharedUnavailable')}
        </CastUnread>
      )}
    </>
  );
}

function Recipients({ record }: { record: GovernanceActionDetailRecord }) {
  const t = useWhoTranslations();
  const { treasury } = record;
  if (treasury?.withdrawalsAvailability === 'not published')
    return t('record.notPublished');
  const addresses = [
    ...new Map(
      treasury?.withdrawals.map(({ address, isScript }) => [address, isScript]),
    ),
  ];
  if (!addresses.length)
    return t(
      record.type === 'treasury-withdrawal'
        ? 'record.notPublished'
        : 'chain.nothing',
    );
  const more = addresses.length - shownAddresses;
  return (
    <>
      {addresses.slice(0, shownAddresses).map(([address, isScript]) => (
        <span key={address} className="cast-address">
          <bdi translate="no">{address}</bdi>
          {isScript && ` ${t('chain.script')}`}
        </span>
      ))}
      {more > 0 && <span>{t('chain.more', { count: more })}</span>}
    </>
  );
}

/** No entity is linked, so only what the chain itself gives. */
function ChainFacts({
  action,
  record,
  listed,
}: {
  action: string;
  record: GovernanceActionDetailRecord;
  listed: readonly ListedAction[];
}) {
  const t = useWhoTranslations();
  const cards = useTranslations('governanceActionCards');
  const { depositReturnAddress, depositLovelace, depositState } =
    record.identity;
  return (
    <div className="cast-side">
      <p>{t('chain.lead')}</p>
      <h3>{t('chain.title')}</h3>
      <dl className="cast-facts">
        <CastFact label={t('chain.returns')}>
          {depositReturnAddress ? (
            <bdi className="cast-address" translate="no">
              {depositReturnAddress}
            </bdi>
          ) : (
            t('record.notPublished')
          )}
        </CastFact>
        <CastFact label={t('chain.funds')}>
          <Recipients record={record} />
        </CastFact>
        <CastFact label={cards('deposit')}>
          {depositLovelace === null ? (
            t('record.notPublished')
          ) : (
            <>
              <Money lovelace={depositLovelace} context="plain" />
              {' · '}
              {cards(
                depositState === 'unknown' ? 'depositUnknown' : depositState,
              )}
            </>
          )}
        </CastFact>
      </dl>
      {depositReturnAddress && (
        <SameAddress
          action={action}
          address={depositReturnAddress}
          listed={listed}
        />
      )}
      <CastLink href={entityDirectoryPath}>{t('chain.directory')}</CastLink>
    </div>
  );
}

/** The one fact a closed row gives about earlier money. */
function KeyFact({ record }: { record: TreasuryRecord }) {
  const t = useWhoTranslations();
  if (!record.earlier.length) return t('noneBefore');
  if (!record.awarded.length)
    return t('someBefore', { count: record.earlier.length });
  return t.rich('awardedBefore', {
    amount: () =>
      record.awarded.map(({ currency, value }, i) => (
        <Fragment key={currency}>
          {i > 0 && ', '}
          <Money
            value={value}
            currency={currency}
            context="plain"
            tooltip={false}
          />
        </Fragment>
      )),
  });
}

/** The entity behind an action and its earlier treasury money, on the voting card (#956). */
export function WhoIsAsking({
  action,
  query,
  listed,
  pinned,
  open: chosen,
  onOpen,
}: {
  action: string;
  query: ActionQuery;
  listed: readonly ListedAction[];
  pinned: boolean;
  /** Absent until the reader opens or closes the row. */
  open?: boolean;
  onOpen: (open: boolean) => void;
}) {
  const t = useWhoTranslations();
  const record = query.data?.kind === 'ok' ? query.data.data : null;
  const entity = record?.identity.entity;
  const slug = entity?.slug ?? '';
  const open = chosen ?? (pinned && Boolean(entity));
  const awards = useQuery({
    ...reading,
    queryKey: ['entity-awards', slug],
    queryFn: ({ signal }) => getEntityAwards(slug, signal),
    enabled: Boolean(entity),
  });
  const profile = useQuery({
    ...reading,
    // Not `entity-profile`, which holds the whole result, failures included.
    queryKey: ['entity-profile-read', slug],
    queryFn: async () => {
      const result = await getEntityProfile(slug);
      if (result.status !== 'found') throw new Error(result.status);
      return result.value;
    },
    enabled: Boolean(entity) && open,
  });
  const work = useQuery({
    ...reading,
    queryKey: ['entity-body-of-work', slug],
    queryFn: () => getEntityBodyOfWork(slug),
    enabled: Boolean(entity) && open,
  });
  const found = awards.data?.kind === 'awards' ? awards.data : null;
  const unread =
    found?.sources.flatMap(({ source, availability }) =>
      availability === 'unavailable' ? [source] : [],
    ) ?? [];
  const treasury = useMemo(
    () =>
      found && !treasuryUnread(found.sources)
        ? treasuryRecord(found.awards, action)
        : null,
    [found, action],
  );

  const keyFact = () => {
    if (awards.isPending) return null;
    if (awards.data?.kind === 'on group page') return t('group');
    return treasury ? <KeyFact record={treasury} /> : t('notRead');
  };
  const summary = (): ReactNode => {
    if (query.isPending) return null;
    if (!record) return t('notRead');
    if (!entity) return t('noEntity');
    const fact = keyFact();
    return (
      <>
        <bdi translate="no">{entity.name}</bdi>
        {fact && <> · {fact}</>}
      </>
    );
  };
  const panel = () => {
    if (query.isPending) return <CastReading />;
    if (!record) return <CastUnread query={query}>{t('failed')}</CastUnread>;
    if (!entity)
      return <ChainFacts action={action} record={record} listed={listed} />;
    return (
      <>
        <EntitySide entity={entity} profile={profile} work={work} />
        {awards.data?.kind === 'on group page' ? (
          <GroupSide
            name={entity.name}
            groups={awards.data.groups}
            work={work.data}
          />
        ) : (
          <TreasurySide
            name={entity.name}
            action={action}
            record={treasury}
            unread={unread}
            query={awards}
            work={work}
          />
        )}
      </>
    );
  };
  return (
    <CastRow title={t('title')} summary={summary()} open={open} onOpen={onOpen}>
      <div className="cast-who" data-linked={entity ? '' : undefined}>
        {panel()}
      </div>
    </CastRow>
  );
}
