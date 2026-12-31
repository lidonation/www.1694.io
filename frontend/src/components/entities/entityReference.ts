import type { EntityListRow } from '@/lib/entitiesResponse';
import { entityLogoUrl } from '@/lib/entityProfile';
import type { EntityCardProps } from './entity.types';

/** A directory row as the card and the table row show its entity. */
export const entityReference = (
  row: EntityListRow,
  theme: 'light' | 'dark',
): EntityCardProps['entity'] => ({
  slug: row.slug,
  name: row.name,
  kind: row.kind,
  status: row.status === 'claimed_wallet_linked' ? 'wallet-linked' : row.status,
  logoUrl: row.logoAllowed && row.logo ? entityLogoUrl(row.logo[theme]) : null,
  // Only the light theme draws a white logo on its dark plate.
  logoPlate: theme === 'light' ? row.logo?.plate : 'light',
});
