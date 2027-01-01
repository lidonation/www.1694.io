'use client';

import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { moneyValues } from '@/components/formatting/Money';
import { Button } from '@/components/ui/Button';
import { cx, focusRing } from '@/components/ui/classes';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { Link } from '@/components/ui/Link';
import type {
  LinkOf,
  NetworkLink,
  NetworkNode,
  NetworkView,
  NodeOf,
} from '@/lib/entityNetwork';
import { linkKey, linksOf } from '@/lib/entityNetworkView';
import { entityDirectoryPath, entityPath } from '@/lib/entityRoutes';
import { hostOf, recordHandoff } from '@/lib/external/recordHandoff';
import { getEntityAwards } from '@/services/requests/getEntityAwards';
import { AwardedAmounts, AwardsMissing } from '../AwardedTotals';
import { WorkAwards } from '../bodyOfWork/WorkAwards';
import { useSourceName } from '../bodyOfWork/useSourceName';
import { EntityStatusBadge } from '../EntityStatusBadge';
import { useEntityDate } from '../useEntityDate';
import { FirstRows } from './FirstRows';
import { NodeButton, type OpenNode } from './NodeButton';
import { Received, Sources } from './NetworkFacts';

const contact = 'hello@1694.io';
const noWork = () => [];
const quiet = 'type-caption text-text-secondary';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="gap-space-2 flex min-w-0 flex-col">
      <h3 className="type-body-strong">{title}</h3>
      {children}
    </section>
  );
}

function Rows<Row extends NetworkLink>({
  title,
  links,
  children,
}: {
  title: string;
  links: Row[];
  children: (link: Row) => ReactNode;
}) {
  if (!links.length) return null;
  return (
    <Section title={title}>
      <FirstRows items={links}>
        {(shown) => (
          <ul className="gap-space-3 flex min-w-0 flex-col">
            {shown.map((link) => (
              <li
                key={linkKey(link)}
                className="type-body-small gap-space-1 flex min-w-0 flex-col items-start wrap-anywhere"
              >
                {children(link)}
              </li>
            ))}
          </ul>
        )}
      </FirstRows>
    </Section>
  );
}

function Dates({ from, until }: { from: string | null; until: string | null }) {
  const t = useTranslations('entityDirectory.network.details');
  const date = useEntityDate();
  if (!from && !until) return null;
  return (
    <span className={quiet}>
      {from && until
        ? from === until
          ? date(from)
          : t('between', { from: date(from), to: date(until) })
        : from
          ? t('since', { date: date(from) })
          : t('until', { date: date(until!) })}
    </span>
  );
}

function AwardDates({
  link,
}: {
  link: LinkOf<'received'> | LinkOf<'administered'>;
}) {
  const t = useTranslations('entityDirectory.network.details');
  return (
    <>
      <Dates from={link.firstDate} until={link.lastDate} />
      {link.undated > 0 && (
        <span className={quiet}>{t('undated', { count: link.undated })}</span>
      )}
    </>
  );
}

/** When a relationship or role held, and the public page that says so. */
function Evidence({ link }: { link: LinkOf<'related'> | LinkOf<'role'> }) {
  const t = useTranslations('entityDirectory.network.details');
  const date = useEntityDate();
  return (
    <>
      <Dates from={link.startedOn} until={link.endedOn} />
      <span className="gap-x-space-3 flex min-w-0 flex-wrap items-center">
        <Sources urls={link.source.urls} />
        <span className={quiet}>
          {t('read', { date: date(link.source.recordedOn) })}
        </span>
      </span>
    </>
  );
}

function SingleAwards({ slug }: { slug: string }) {
  const t = useTranslations('entityDirectory.network.details');
  const retry = useTranslations('entityDirectory')('retry');
  const sourceName = useSourceName();
  const { data, isPending, refetch } = useQuery({
    queryKey: ['entity-awards', slug],
    queryFn: ({ signal }) => getEntityAwards(slug, signal),
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (data?.kind === 'on group page') return null;
  return (
    <Section title={t('single')}>
      <div role="status" className="type-body-small empty:hidden">
        {isPending && t('loading')}
        {!isPending && !data && t('error')}
      </div>
      {!isPending && !data && (
        <div>
          <Button variant="text" onClick={() => void refetch()}>
            {retry}
          </Button>
        </div>
      )}
      {data && (
        <>
          <WorkAwards
            awards={data.awards.map((award) => ({
              link: 'confirmed',
              organisation: null,
              source: award.source,
              award,
            }))}
            workOf={noWork}
          />
          {data.sources
            .filter(({ availability }) => availability === 'unavailable')
            .map(({ source }) => (
              <p key={source} className="type-body-small text-text-secondary">
                {t('sourceUnread', { source: sourceName(source) })}
              </p>
            ))}
        </>
      )}
    </Section>
  );
}

/** What a funding source gave, each award once. */
function FunderTotals({ node }: { node: NodeOf<'funder'> }) {
  const t = useTranslations('entityDirectory.network.details');
  const work = useTranslations('entityBodyOfWork');
  if (node.awards === null)
    return <p className="type-body-small">{t('totalsUnread')}</p>;
  if (node.awards === 0)
    return <p className="type-body-small">{t('noAward')}</p>;
  return (
    <Section title={t('given')}>
      <ul className="type-body">
        {node.totals?.map(({ meaning, currency, value }) => (
          <li key={`${meaning} ${currency}`}>
            {work.rich(
              `amount.${meaning}`,
              moneyValues({ amount: { value, currency } }),
            )}
          </li>
        ))}
      </ul>
      <p className={quiet}>
        {work('cards.awards', { count: node.awards })}
        {Boolean(node.undated) &&
          ` · ${t('undated', { count: node.undated! })}`}
      </p>
      {Boolean(node.notPublished) && (
        <p className={quiet}>
          {work('cards.notPublished', { count: node.notPublished! })}
        </p>
      )}
      <p className={quiet}>{t('givenNote')}</p>
    </Section>
  );
}

function EntityTotals({
  node,
  awarded,
}: {
  node: NodeOf<'entity'>;
  /** Whether any source lists an award. */
  awarded: boolean;
}) {
  const t = useTranslations('entityDirectory.network.details');
  const sourceName = useSourceName();
  const totals = node.awardedTotals?.totals ?? [];
  return (
    <div className="gap-space-1 flex min-w-0 flex-col">
      {totals.length > 0 && <AwardedAmounts totals={totals} variant="figure" />}
      {!awarded && !totals.length && !node.unavailable?.length && (
        <p className="type-body">{t('noAward')}</p>
      )}
      <AwardsMissing missing={node.awardedTotals?.missing} />
      {node.unavailable?.map((source) => (
        <p key={source} className="type-body-small text-text-secondary">
          {t('sourceUnread', { source: sourceName(source) })}
        </p>
      ))}
    </div>
  );
}

/** Why a person is listed, their public links, and how to have the record corrected. */
function PersonRecord({
  node,
  links,
}: {
  node: NetworkNode;
  links: NodeOf<'person'>['links'];
}) {
  const t = useTranslations('entityDirectory.network.details');
  const query = new URLSearchParams({ view: 'network', node: node.id });
  const record = `${window.location.origin}${entityDirectoryPath}?${query}`;
  const mail = `mailto:${contact}?subject=${encodeURIComponent(t('mailSubject'))}&body=${encodeURIComponent(record)}`;
  return (
    <>
      {links.length > 0 && (
        <Section title={t('links')}>
          <ul className="type-body-small">
            {links.map(({ url }) => {
              const host = hostOf(url);
              const handoff = host ? recordHandoff(url, host) : undefined;
              return (
                handoff && (
                  <li key={url}>
                    <ExternalLink handoff={handoff} label={host}>
                      {host}
                    </ExternalLink>
                  </li>
                )
              );
            })}
          </ul>
        </Section>
      )}
      <Section title={t('why')}>
        <p className="type-body-small">{t('whyBody')}</p>
        <p className="type-body-small">
          <a
            href={mail}
            className={cx(
              'text-action-primary rounded-small underline underline-offset-4',
              focusRing,
            )}
          >
            {t('correct')}
          </a>
        </p>
        <p className={quiet}>{t('correctBody', { email: contact })}</p>
      </Section>
    </>
  );
}

/** Everything the network knows about one node. Filters change none of it. */
export function NetworkDetails({
  view,
  node,
  onOpen,
}: {
  view: NetworkView;
  node: NetworkNode;
  onOpen: OpenNode;
}) {
  const t = useTranslations('entityDirectory.network');
  const parts = useTranslations('entityParts');
  const nodes = new Map(view.nodes.map((each) => [each.id, each]));
  const name = (id: string) => (
    <NodeButton node={nodes.get(id)!} onOpen={onOpen} />
  );
  const { received, administered, given, givenToRun, related, held, people } =
    linksOf(view, node.id);
  const slug =
    node.kind === 'entity'
      ? node.slug
      : node.kind === 'funder'
        ? node.entity?.slug
        : undefined;
  const person =
    node.kind === 'person'
      ? node.links
      : node.kind === 'entity'
        ? node.person?.links
        : undefined;

  return (
    <div className="gap-space-5 flex min-w-0 flex-col">
      {(node.kind === 'entity' || slug) && (
        <div className="gap-space-2 flex min-w-0 flex-wrap items-center">
          {node.kind === 'entity' && (
            <>
              <span className="type-body-small text-text-secondary">
                {parts(`kinds.${node.entityKind}`)}
              </span>
              <EntityStatusBadge
                status={
                  node.status === 'claimed_wallet_linked'
                    ? 'wallet-linked'
                    : node.status
                }
              />
            </>
          )}
          {slug && (
            <Link href={entityPath(slug)}>{parts('card.viewProfile')}</Link>
          )}
        </div>
      )}
      {node.kind === 'funder' && <FunderTotals node={node} />}
      {node.kind === 'entity' && (
        <EntityTotals node={node} awarded={received.length > 0} />
      )}
      <Rows title={t('details.funded')} links={given}>
        {(link) => (
          <>
            {name(link.to)}
            <Received link={link} />
            <AwardDates link={link} />
          </>
        )}
      </Rows>
      <Rows title={t('details.administrators')} links={givenToRun}>
        {(link) => (
          <>
            {name(link.to)}
            <span>{t('administers', { count: link.awards })}</span>
            <AwardDates link={link} />
          </>
        )}
      </Rows>
      <Rows title={t('details.awards')} links={[...received, ...administered]}>
        {(link) => (
          <>
            {name(link.from)}
            <span>
              {t(link.kind === 'received' ? 'received' : 'administers', {
                count: link.awards,
              })}
            </span>
            {link.kind === 'received' && <Received link={link} />}
            <AwardDates link={link} />
          </>
        )}
      </Rows>
      <Rows title={t('details.roles')} links={held}>
        {(link) => (
          <>
            <span>
              {t.rich(`roles.${link.role}`, { to: () => name(link.to) })}
            </span>
            <Evidence link={link} />
          </>
        )}
      </Rows>
      <Rows title={t('groups.related')} links={related}>
        {(link) => (
          <>
            <span>
              {t.rich(`relations.${link.relation}`, {
                from: () => name(link.from),
                to: () => name(link.to),
              })}
            </span>
            <Evidence link={link} />
          </>
        )}
      </Rows>
      <Rows title={t('groups.people')} links={people}>
        {(link) => (
          <>
            {name(link.from)}
            <span>
              {t.rich(`roles.${link.role}`, { to: () => name(link.to) })}
            </span>
            <Evidence link={link} />
          </>
        )}
      </Rows>
      {slug && received.length > 0 && <SingleAwards slug={slug} />}
      {person && <PersonRecord node={node} links={person} />}
    </div>
  );
}
