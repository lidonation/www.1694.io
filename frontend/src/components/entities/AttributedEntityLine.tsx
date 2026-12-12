'use client';

import type { EntityAttribution } from '@/lib/entityAttribution';
import { EntityLine } from './EntityLine';
import type { EntityLineProps } from './entity.types';

const bases = {
  action_metadata: 'metadata',
  public_record: 'public-record',
  lido_nation: 'person',
} as const;

export function AttributedEntityLine({
  attribution,
  label,
}: {
  attribution: EntityAttribution;
  label: EntityLineProps['label'];
}) {
  return (
    <EntityLine
      label={label}
      entity={{
        slug: attribution.slug,
        name: attribution.name,
        status:
          attribution.status === 'claimed_wallet_linked'
            ? 'wallet-linked'
            : attribution.status,
        logoUrl: attribution.logo?.light,
        darkLogoUrl: attribution.logo?.dark,
      }}
      basis={label === 'entity' ? bases[attribution.tie.basis] : undefined}
    />
  );
}
