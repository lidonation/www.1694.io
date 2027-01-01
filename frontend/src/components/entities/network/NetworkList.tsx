'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type {
  LinkOf,
  NetworkLink,
  NetworkNode,
  NodeOf,
} from '@/lib/entityNetwork';
import {
  isLink,
  linkKey,
  nodeName,
  type FilteredNetwork,
} from '@/lib/entityNetworkView';
import { useSourceName } from '../bodyOfWork/useSourceName';
import { Received, Sources } from './NetworkFacts';
import { LinkSample, ShapeSample } from './NetworkMarks';
import { NodeButton, type OpenNode } from './NodeButton';
import { NetworkPanel } from './NetworkPanel';

function AwardRow({
  link,
  node,
  onOpen,
}: {
  link: LinkOf<'received'> | LinkOf<'administered'>;
  node: NetworkNode;
  onOpen: OpenNode;
}) {
  const t = useTranslations('entityDirectory.network');
  return (
    <>
      <LinkSample kind={link.kind} />
      <div className="gap-x-space-4 gap-y-space-1 flex min-w-0 grow flex-col sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col items-start">
          <NodeButton node={node} onOpen={onOpen} />
          <span className="type-caption text-text-secondary">
            {t(link.kind === 'received' ? 'received' : 'administers', {
              count: link.awards,
            })}
          </span>
        </div>
        {link.kind === 'received' ? (
          <div className="sm:text-end">
            <Received link={link} />
          </div>
        ) : (
          <span className="type-body-small text-text-secondary">
            {t('paidToOthers')}
          </span>
        )}
      </div>
    </>
  );
}

const amountIn = (link: NetworkLink, currency: string) =>
  link.kind === 'received'
    ? Math.max(
        0,
        ...link.totals
          .filter((total) => total.currency === currency)
          .map(({ value }) => Number(value)),
      )
    : Infinity;

const entityRows = (nodes: NodeOf<'entity'>[], onOpen: OpenNode) =>
  nodes.map((node) => ({
    key: node.id,
    content: (
      <>
        <ShapeSample shape="ring" />
        <NodeButton node={node} onOpen={onOpen} />
      </>
    ),
  }));

/** Every node and link of the picture in words, and the entities it leaves out. */
export function NetworkList({
  shown,
  currency,
  searching,
  onOpen,
}: {
  shown: FilteredNetwork;
  currency: string;
  /** A search opens every group, so that what it found is in view. */
  searching: boolean;
  onOpen: OpenNode;
}) {
  const t = useTranslations('entityDirectory.network');
  const sourceName = useSourceName();
  const nodes = new Map(shown.nodes.map((node) => [node.id, node]));
  const nameOf = (id: string) => nodeName(nodes.get(id)!, sourceName);
  const related = shown.links.filter(isLink('related'));
  const roles = shown.links.filter(isLink('role'));
  const people = new Set(roles.map(({ from }) => from));
  const name = (id: string) =>
    function Name(): ReactNode {
      return <NodeButton node={nodes.get(id)!} onOpen={onOpen} />;
    };

  return (
    <div className="gap-space-3 flex min-w-0 flex-col" data-network-list>
      {shown.nodes
        .filter((node) => node.kind === 'funder')
        .map((funder, index) => {
          const links = shown.links.filter(
            (link) =>
              (link.kind === 'received' || link.kind === 'administered') &&
              link.from === funder.id,
          ) as (LinkOf<'received'> | LinkOf<'administered'>)[];
          const administered = links.filter(isLink('administered')).length;
          const funded = links.length - administered;
          return (
            <NetworkPanel
              key={funder.id}
              title={sourceName(funder.source)}
              detail={
                [
                  funded > 0 && t('groups.funded', { count: funded }),
                  administered > 0 &&
                    t('groups.administer', { count: administered }),
                ]
                  .filter(Boolean)
                  .join(' · ') ||
                t(funder.awards === null ? 'groups.unread' : 'groups.none')
              }
              opened={index === 0 || searching}
              rows={links
                .toSorted(
                  (a, b) =>
                    amountIn(b, currency) - amountIn(a, currency) ||
                    nameOf(a.to).localeCompare(nameOf(b.to)),
                )
                .map((link) => ({
                  key: linkKey(link),
                  content: (
                    <AwardRow
                      link={link}
                      node={nodes.get(link.to)!}
                      onOpen={onOpen}
                    />
                  ),
                }))}
            />
          );
        })}
      {related.length > 0 && (
        <NetworkPanel
          title={t('groups.related')}
          detail={t('groups.relatedCount', { count: related.length })}
          opened={searching}
          rows={related.map((link) => ({
            key: linkKey(link),
            content: (
              <>
                <LinkSample kind="related" />
                <div className="type-body-small flex min-w-0 flex-col items-start">
                  <span>
                    {t.rich(`relations.${link.relation}`, {
                      from: name(link.from),
                      to: name(link.to),
                    })}
                  </span>
                  <Sources urls={link.source.urls} />
                </div>
              </>
            ),
          }))}
        />
      )}
      {roles.length > 0 && (
        <NetworkPanel
          title={t('groups.people')}
          detail={t('groups.peopleCount', {
            people: people.size,
            roles: roles.length,
          })}
          opened={searching}
          rows={[...people].map((person) => ({
            key: person,
            content: (
              <>
                <ShapeSample shape="person" />
                <div className="type-body-small flex min-w-0 flex-col items-start">
                  <span className="type-body-strong">
                    <NodeButton node={nodes.get(person)!} onOpen={onOpen} />
                  </span>
                  {roles
                    .filter(({ from }) => from === person)
                    .map((link) => (
                      <span
                        key={linkKey(link)}
                        className="gap-x-space-3 flex min-w-0 flex-wrap items-center"
                      >
                        <LinkSample kind="role" />
                        <span>
                          {t.rich(`roles.${link.role}`, { to: name(link.to) })}
                        </span>
                        <Sources urls={link.source.urls} />
                      </span>
                    ))}
                </div>
              </>
            ),
          }))}
        />
      )}
      {(['unlinked', 'unread'] as const).map(
        (group) =>
          shown[group].length > 0 && (
            <NetworkPanel
              key={group}
              title={t(
                group === 'unlinked'
                  ? 'groups.unlinked'
                  : 'groups.unreadEntities',
              )}
              detail={t('groups.entityCount', { count: shown[group].length })}
              opened={searching}
              rows={entityRows(shown[group], onOpen)}
            />
          ),
      )}
    </div>
  );
}
