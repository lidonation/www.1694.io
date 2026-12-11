'use client';

import { Link } from '@/components/ui/Link';
import { entityPath } from '@/lib/entityRoutes';
import { EntityStatusBadge, useEntityStatusText } from './EntityStatusBadge';
import { EntityTile } from './EntityTile';
import type { EntityLineProps } from './entity.types';
import { useEntityTranslations } from './useEntityTranslations';

const labels = {
  entity: 'line.entity',
  'submitted-by': 'line.submittedBy',
} as const;
const bases = {
  metadata: 'line.basis.metadata',
  'public-record': 'line.basis.publicRecord',
  person: 'line.basis.person',
} as const;

export function EntityLine({ label, entity, basis }: EntityLineProps) {
  const t = useEntityTranslations();
  const status = useEntityStatusText()(entity.status);
  const labelText = t(labels[label]);
  return (
    <div data-entity-line className="gap-space-1 flex min-w-0 flex-col">
      <div className="gap-space-2 flex min-w-0 flex-wrap items-center">
        <span className="type-caption-strong text-text-secondary">
          {labelText}
        </span>
        <EntityTile
          name={entity.name}
          logoUrl={entity.logoUrl}
          darkLogoUrl={entity.darkLogoUrl}
          size="small"
        />
        <span translate="no" className="inline-flex min-w-0 wrap-anywhere">
          <Link
            href={entityPath(entity.slug)}
            aria-label={t('line.linkName', {
              label: labelText,
              name: entity.name,
              status,
            })}
          >
            {entity.name}
          </Link>
        </span>
        <EntityStatusBadge status={entity.status} />
      </div>
      {basis && (
        <p className="type-caption text-text-secondary">{t(bases[basis])}</p>
      )}
    </div>
  );
}
