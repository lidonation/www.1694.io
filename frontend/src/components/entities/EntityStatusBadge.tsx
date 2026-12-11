'use client';

import { Badge } from '@/components/ui/Badge';
import type { BadgeProps } from '@/components/ui/Badge';
import type { EntityStatus } from './entity.types';
import { useEntityTranslations } from './useEntityTranslations';

const looks: Record<EntityStatus, Omit<BadgeProps, 'children'>> = {
  unclaimed: { kind: 'neutral', mark: 'ring', outlined: true },
  claimed: { kind: 'neutral', mark: 'dot' },
  'wallet-linked': { kind: 'success', mark: 'tick' },
};

const words = {
  unclaimed: 'status.unclaimed',
  claimed: 'status.claimed',
  'wallet-linked': 'status.walletLinked',
} as const;

export function useEntityStatusText() {
  const t = useEntityTranslations();
  return (status: EntityStatus) => t(words[status]);
}

export function EntityStatusBadge({ status }: { status: EntityStatus }) {
  const text = useEntityStatusText()(status);
  return (
    <span data-entity-status={status} className="inline-flex max-w-full">
      <Badge {...looks[status]}>{text}</Badge>
    </span>
  );
}
