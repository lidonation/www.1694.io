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
  kind: ActionFrameKind;
  title: string;
  labels: ActionFrameLabels;
  actionPath?: string;
  actionTitle?: string | null;
};

export function GovernanceActionFrame({
  kind,
  title,
  labels,
  actionPath,
  actionTitle,
}: Props) {
  const listPath = '/cardano-governance-actions';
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
  const desktop =
    kind === 'list'
      ? root
      : [
          ...root,
          action,
          ...(kind === 'votes' ? [{ label: labels.votes }] : []),
        ];
  const mobile: BreadcrumbItem[] =
    kind === 'list'
      ? [{ label: labels.onChain }]
      : kind === 'action'
        ? [{ label: labels.onChain, href: listPath }, { label: labels.action }]
        : [{ label: labels.action, href: actionPath }, { label: labels.votes }];
  return (
    <div className="pt-space-6 pb-space-9" data-action-frame={kind}>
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
      <h1
        className="type-title-xl text-text-primary mt-space-8 break-words"
        {...(kind === 'action' && actionTitle
          ? { lang: 'und', translate: 'no' as const }
          : {})}
      >
        {title}
      </h1>
    </div>
  );
}
