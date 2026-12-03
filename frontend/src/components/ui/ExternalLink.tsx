'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useExternalLinks } from '@/hooks/useExternalLinks';
import type { ExplorerKind, Handoff, LinkId } from '@/lib/external/types';
import { ActionPageLinkPending } from '@/components/governance/ActionPageNavigation';
import { Link } from './Link';

/** The accessible name of a link to a handoff: external ones say they open a new tab. */
export function useExternalLinkName() {
  const t = useTranslations('ui');
  return (label: string, handoff: Handoff) => {
    if (!handoff.external) return label;
    if (label.includes(handoff.destination))
      return `${label}, ${t('opensInNewTab')}`;
    return t('externalLinkName', { label, destination: handoff.destination });
  };
}

export function ExternalLink({
  handoff,
  label,
  children,
  arrow,
}: {
  handoff: Handoff;
  label: string;
  children?: ReactNode;
  arrow?: boolean;
}) {
  const name = useExternalLinkName()(label, handoff);
  return (
    <Link
      href={handoff.href}
      external={handoff.external}
      arrow={arrow && !handoff.external}
      data-govtool-only={handoff.govtoolOnly || undefined}
      aria-label={name}
    >
      {children ?? label}
      {!handoff.external && handoff.destination === '1694.io' && (
        <ActionPageLinkPending />
      )}
    </Link>
  );
}

export function ExplorerLink({
  kind,
  id,
  label,
  children,
}: {
  kind: ExplorerKind;
  id: string;
  label: string;
  children?: ReactNode;
}) {
  const { link } = useExternalLinks();
  return (
    <ExternalLink handoff={link(kind, id)} label={label}>
      {children}
    </ExternalLink>
  );
}

export function GovernanceLinks({
  id,
  single,
  currentActionId,
  label,
  title,
}: {
  id: LinkId;
  single?: boolean;
  currentActionId?: string;
  label?: string;
  title?: string | null;
}) {
  const { governance } = useExternalLinks();
  const t = useTranslations('ui');
  const reference = useTranslations('governanceReference');
  const links = governance(id, { single, currentActionId });
  if (!links.length) return label ? <>{label}</> : null;
  return (
    <>
      {links.map((handoff) => {
        let text = t('viewInternalAction');
        if (handoff.external)
          text = t('viewExternalAction', { destination: handoff.destination });
        if (label && handoff.external)
          text = `${label} - ${handoff.destination}`;
        return (
          <ExternalLink
            key={handoff.destination}
            handoff={handoff}
            arrow={single}
            label={
              handoff.external
                ? text
                : reference('withContext', {
                    label: text,
                    context: title || reference('titleUnavailable'),
                  })
            }
          >
            {text}
          </ExternalLink>
        );
      })}
    </>
  );
}
