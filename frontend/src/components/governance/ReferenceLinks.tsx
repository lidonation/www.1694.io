'use client';

import { useTranslations } from 'next-intl';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { useExternalLinks } from '@/hooks/useExternalLinks';
import type { GovernanceReference } from '@/lib/governanceReference.types';

/**
 * The links out for one governance action. Which links, and in what order, is
 * the link builder's decision; a vote on an action the source does not have
 * links to its own transaction instead.
 */
export function ReferenceLinks({
  reference,
  single = false,
  currentActionId,
}: {
  reference: GovernanceReference;
  single?: boolean;
  currentActionId?: string;
}) {
  const t = useTranslations('governanceReference');
  const ui = useTranslations('ui');
  const { governance, link } = useExternalLinks();
  if (!reference.found)
    return reference.voteTxHash ? (
      <ExternalLink
        handoff={link('transaction', reference.voteTxHash)}
        label={t('viewVoteTransaction')}
      />
    ) : null;
  const links = governance(reference.link, { single, currentActionId });
  const firstExternal = links.findIndex((handoff) => handoff.external);
  return links.map((handoff, index) => {
    let label = ui('viewInternalAction');
    if (handoff.external)
      label =
        index === firstExternal
          ? ui('viewExternalAction', { destination: handoff.destination })
          : handoff.destination;
    return <ExternalLink key={handoff.href} handoff={handoff} label={label} />;
  });
}
