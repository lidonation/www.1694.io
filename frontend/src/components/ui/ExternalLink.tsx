'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useExternalLinks } from '@/hooks/useExternalLinks';
import type { ExplorerKind, Handoff, LinkId } from '@/lib/external/types';
import { Link } from './Link';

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
  const t = useTranslations('ui');
  let name = label;
  if (handoff.external) {
    name = t('externalLinkName', { label, destination: handoff.destination });
    if (label.includes(handoff.destination))
      name = `${label}, ${t('opensInNewTab')}`;
  }
  return (
    <Link
      href={handoff.href}
      external={handoff.external}
      arrow={arrow && !handoff.external}
      data-govtool-only={handoff.govtoolOnly || undefined}
      aria-label={name}
    >
      {children ?? label}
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
