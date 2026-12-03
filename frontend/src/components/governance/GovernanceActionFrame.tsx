import type { ReactNode } from 'react';
import { headerDestinations } from '@/components/layout/header.types';
import { cx } from '@/components/ui/classes';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import type { BreadcrumbItem } from '@/components/ui/navigation.types';

export type ActionFrameLabels = {
  home: string;
  proposals: string;
  onChain: string;
  action: string;
  votes: string;
};
export type ActionFrameKind = 'list' | 'action' | 'votes';

type Props = {
  title: string;
  labels: ActionFrameLabels;
  actionTitle?: string | null;
  beforeTitle?: ReactNode;
} & (
  | { kind: Exclude<ActionFrameKind, 'votes'>; actionPath?: never }
  // The votes trail links back to its action, so the path is required.
  | { kind: 'votes'; actionPath: string }
);

export function GovernanceActionFrame({
  kind,
  title,
  labels,
  actionPath,
  actionTitle,
  beforeTitle,
}: Props) {
  const listPath = headerDestinations.onChain;
  const root: BreadcrumbItem[] = [
    { label: labels.home, href: '/' },
    { label: labels.proposals },
    { label: labels.onChain, ...(kind !== 'list' ? { href: listPath } : {}) },
  ];
  const action: BreadcrumbItem = {
    label: actionTitle || labels.action,
    ...(actionTitle ? { sourceLanguage: 'und' } : {}),
    ...(kind === 'votes' ? { href: actionPath } : {}),
  };
  const desktop = [...root];
  if (kind !== 'list') desktop.push(action);
  if (kind === 'votes') desktop.push({ label: labels.votes });
  const mobile: BreadcrumbItem[] =
    kind === 'action'
      ? [{ label: labels.onChain, href: listPath }, { label: labels.action }]
      : [{ label: labels.action, href: actionPath }, { label: labels.votes }];
  return (
    <div
      className={cx(
        'pt-space-6',
        kind === 'list'
          ? 'pb-space-3'
          : beforeTitle
            ? 'pb-space-4'
            : 'pb-space-9',
      )}
      data-action-frame={kind}
    >
      {kind === 'list' ? (
        <Breadcrumbs items={root} />
      ) : (
        <>
          <div className="hidden md:block [&_li]:max-w-72 [&_li]:min-w-0 [&_li>a]:truncate [&_li>span]:truncate">
            <Breadcrumbs items={desktop} />
          </div>
          <div className="md:hidden">
            <Breadcrumbs items={mobile} />
          </div>
        </>
      )}
      {beforeTitle}
      <h1
        className={cx(
          'type-title-xl break-words',
          beforeTitle ? 'mt-space-4' : 'mt-space-8',
          beforeTitle && !actionTitle
            ? 'text-text-secondary'
            : 'text-text-primary',
        )}
        {...(kind === 'action' && actionTitle
          ? { lang: 'und', translate: 'no' as const }
          : {})}
      >
        {title}
      </h1>
    </div>
  );
}
