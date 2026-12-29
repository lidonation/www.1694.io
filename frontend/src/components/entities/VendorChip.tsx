'use client';

import { Link } from '@/navigation';
import { cx, outlinedControl } from '@/components/ui/classes';
import type { EntityAttribution } from '@/lib/entityAttribution';
import { entityPath } from '@/lib/entityRoutes';
import { EntityTile } from './EntityTile';

/** A vendor under its recorded name, with the logo of its entity and a link to that page. */
export function VendorChip({
  name,
  entity,
}: {
  name: string;
  entity: EntityAttribution;
}) {
  return (
    <Link
      href={entityPath(entity.slug)}
      data-vendor-chip
      className={cx(
        'type-label rounded-medium gap-space-2 py-space-1 ps-space-1 pe-space-3 inline-flex min-h-8 max-w-full items-center align-middle',
        outlinedControl,
      )}
    >
      <EntityTile
        name={entity.name}
        logoUrl={entity.logo?.light}
        darkLogoUrl={entity.logo?.dark}
        size="chip"
      />
      <span translate="no" className="min-w-0 wrap-anywhere">
        {name}
      </span>
    </Link>
  );
}
