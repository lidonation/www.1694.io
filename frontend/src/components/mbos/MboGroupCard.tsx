'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { GroupCardIdentity } from '@/components/proposals/GroupCardIdentity';
import { useFundingGroupCopy } from '@/hooks/useFundingGroupCopy';
import { Link } from '@/components/ui/Link';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { DateValue } from '@/components/formatting/Values';
import { focusRing } from '@/components/ui/classes';
import { recordHandoff } from '@/lib/external/recordHandoff';
import { mboPath } from '@/lib/mboRoutes';
import { mboFundingRole, type MboGroup } from '@/lib/mboGroups';
import { MboFundingSummary } from './MboFundingSummary';

export function MboGroupCard({
  group,
  groups,
}: {
  group: MboGroup;
  groups: readonly MboGroup[];
}) {
  const t = useTranslations('mboDirectory');
  const copy = useFundingGroupCopy();
  const id = useId();
  const role = mboFundingRole(group);
  const evidence = [
    ...(group.identitySource
      ? [{ ...group.identitySource, label: t('identity') }]
      : []),
    ...Object.entries(group.fundingRoles).flatMap(([key, value]) =>
      (value.evidence ?? []).map((source) => ({
        ...source,
        label: t(key === 'recipient' ? 'recipient' : 'administrator'),
      })),
    ),
    ...(group.relationships ?? []).map((relation) => ({
      ...relation.source,
      label: t('relationship'),
    })),
  ];
  return (
    <article
      aria-labelledby={id}
      className="rounded-large border-border-subtle bg-surface-raised gap-space-5 p-space-5 @container flex h-full min-w-0 flex-col border wrap-anywhere [&_a]:min-h-11"
    >
      <GroupCardIdentity
        id={id}
        logo={group.logo}
        headingLevel={3}
        name={
          <Link href={mboPath(group.slug)}>
            <span lang="en" translate="no" className="type-title-md">
              {group.name}
            </span>
          </Link>
        }
        kindLabel={
          copy(group.slug, 'kindLabel', group.kindLabel) ?? group.kindLabel
        }
      />
      <p className="type-label">{t('fundingRole', { role: t(role) })}</p>
      <p lang="en" translate="no" className="type-body text-text-secondary">
        {group.description}
      </p>
      {(group.relationships ?? []).map((relation) => {
        const target = groups.find(
          (candidate) => candidate.slug === relation.groupSlug,
        );
        return target ? (
          <p key={`${relation.type}/${relation.groupSlug}`}>
            <Link href={mboPath(target.slug)}>
              {t(
                relation.type === 'project-of' ? 'projectOf' : 'relatedProject',
                { name: target.name },
              )}
            </Link>
          </p>
        ) : null;
      })}
      <div className="border-border-subtle pt-space-4 mt-auto min-w-0 border-t">
        <MboFundingSummary group={group} />
      </div>
      <Collapsible>
        <CollapsibleTrigger
          className={`type-label text-action-primary min-h-11 text-start underline ${focusRing}`}
        >
          {t('sources', { name: group.name })}
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <div className="gap-space-3 pt-space-3 flex min-w-0 flex-col">
            {!evidence.length && (
              <p className="type-body-small">{t('evidenceUnavailable')}</p>
            )}
            {evidence.map((source, i) => {
              const handoff = recordHandoff(source.url, source.label);
              return (
                <div
                  key={`${source.url}/${i}`}
                  className="type-body-small min-w-0 wrap-anywhere"
                >
                  {handoff && (
                    <ExternalLink handoff={handoff} label={source.label} />
                  )}
                  <p>
                    <DateValue value={source.readAt} />
                  </p>
                  <p lang="en" translate="no">
                    {source.note}
                  </p>
                </div>
              );
            })}
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </article>
  );
}
