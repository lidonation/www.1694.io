'use client';

import { memo } from 'react';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { useTranslations } from 'next-intl';
import { cx, focusRing } from '@/components/ui/classes';
import { Link } from '@/components/ui/Link';
import type { WorkRepository } from '@/lib/entityBodyOfWork';
import { useEntityDate } from '../useEntityDate';

/** Who builds a repository, who copied it and who uses it, with the list of users on request. */
export const RepositoryReach = memo(function RepositoryReach({
  repository: { name, activity, usedBy, missingSince },
}: {
  repository: WorkRepository;
}) {
  const t = useTranslations('entityBodyOfWork.reach');
  const date = useEntityDate();
  if (!activity) return null;
  const { contributors, forks, commits } = activity;
  const facts: string[] = [];
  // One that is gone is not read again, so "not yet" would be a false promise.
  if (contributors == null || forks == null) {
    if (!missingSince) facts.push(t('notRead'));
  } else
    facts.push(
      commits && !contributors
        ? t('noAccount')
        : t('contributors', { count: contributors }),
      t('forks', { count: forks }),
    );
  if (!usedBy) {
    if (!missingSince) facts.push(t('usedByNotRead'));
  } else if (!usedBy.packages) facts.push(t('noPackage'));
  else if (!usedBy.projects) facts.push(t('notUsed'));
  const users = usedBy?.projects ? usedBy : null;
  if (!facts.length && !users) return null;
  return (
    <div
      data-work-reach
      className="type-body-small gap-space-1 flex min-w-0 flex-col items-start"
    >
      {facts.length > 0 && <p>{facts.join(' · ')}</p>}
      {users && (
        <Collapsible className="w-full min-w-0">
          <CollapsibleTrigger
            className={cx(
              'type-label text-action-primary min-h-11 text-start underline',
              focusRing,
            )}
          >
            {t(users.complete ? 'usedBy' : 'usedByAtLeast', {
              count: users.projects,
            })}
            <span className="sr-only">{`: ${name}`}</span>
          </CollapsibleTrigger>
          <CollapsiblePanel>
            <div className="gap-space-2 pt-space-2 flex min-w-0 flex-col">
              {users.projects > users.top.length && (
                <p className="type-caption text-text-secondary">
                  {t('mostStars', { count: users.top.length })}
                </p>
              )}
              <ul className="gap-space-2 flex min-w-0 flex-col">
                {users.top.map((project) => (
                  <li key={project.url} className="min-w-0">
                    <Link href={project.url} external>
                      <span translate="no" className="min-w-0 wrap-anywhere">
                        {project.name}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {users.figuresFrom && (
                <p className="type-caption text-text-secondary">
                  {t('figures', { date: date(users.figuresFrom) })}
                </p>
              )}
            </div>
          </CollapsiblePanel>
        </Collapsible>
      )}
    </div>
  );
});
