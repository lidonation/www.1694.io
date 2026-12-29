import type { ReactNode } from 'react';
import { headerDestinations } from '@/components/layout/header.types';
import { cx } from '@/components/ui/classes';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { BreadcrumbRow } from '@/components/ui/BreadcrumbRow';
import type { BreadcrumbItem } from '@/components/ui/navigation.types';
import { actionTrail, type ActionFrameLabels } from '@/lib/pageTrails';

export type ActionFrameKind = 'list' | 'action' | 'votes';

type Props = {
  title: string;
  labels: ActionFrameLabels;
  actionTitle?: string | null;
  beforeTitle?: ReactNode;
  /** Sits at the far end of the breadcrumb row. */
  aside?: ReactNode;
} & (
  | { kind: Exclude<ActionFrameKind, 'votes'>; actionPath?: never }
  // The votes trail links back to its action, so the path is required.
  | { kind: 'votes'; actionPath: string }
);

export function GovernanceActionFrame(props: Props) {
  const { kind, title, labels, actionPath, actionTitle, beforeTitle, aside } =
    props;
  const listPath = headerDestinations.onChain;
  let bottomSpace = 'pb-space-9';
  if (kind === 'list') bottomSpace = 'pb-space-3';
  else if (beforeTitle) bottomSpace = 'pb-space-4';
  const trail = actionTrail(props);
  const mobile: BreadcrumbItem[] =
    kind === 'action'
      ? [{ label: labels.onChain, href: listPath }, { label: labels.action }]
      : [{ label: labels.action, href: actionPath }, { label: labels.votes }];
  return (
    <div className={cx('pt-space-6', bottomSpace)} data-action-frame={kind}>
      <BreadcrumbRow notices={aside}>
        {kind === 'list' ? (
          <Breadcrumbs items={trail} />
        ) : (
          <>
            <div className="hidden md:block [&_li]:max-w-72 [&_li]:min-w-0 [&_li>a]:truncate [&_li>span]:truncate">
              <Breadcrumbs items={trail} />
            </div>
            <div className="md:hidden">
              <Breadcrumbs items={mobile} />
            </div>
          </>
        )}
      </BreadcrumbRow>
      {beforeTitle}
      <h1
        data-offline-text=""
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
