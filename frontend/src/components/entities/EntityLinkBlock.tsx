'use client';

import { useId } from 'react';
import { mobileDestinations } from '@/components/layout/mobile-menu.types';
import { Link } from '@/components/ui/Link';
import { drepLinkPath } from '@/lib/profileTabs';
import { entityPath } from '@/lib/entityRoutes';
import type { EntityLinkBlockProps } from './entity.types';
import { useEntityTranslations } from './useEntityTranslations';

export const groupPagePath = (slug: string) =>
  `${mobileDestinations.mbos}/${encodeURIComponent(slug)}`;

function blockHref(props: EntityLinkBlockProps) {
  if (props.to === 'group') return groupPagePath(props.groupSlug);
  if (props.to === 'entity') return entityPath(props.slug);
  return drepLinkPath(props.drepId);
}

export function EntityLinkBlock(
  props: EntityLinkBlockProps & { headingLevel?: 2 | 3 },
) {
  const t = useEntityTranslations();
  const titleId = useId();
  const drepLabelId = useId();
  const Heading = `h${props.headingLevel ?? 3}` as const;
  const href = blockHref(props);
  const key = `linkBlock.${props.to}` as const;
  const shownId = props.to === 'drep' && props.showId ? props.drepId : null;
  return (
    <section
      aria-labelledby={shownId ? `${titleId} ${drepLabelId}` : titleId}
      data-link-block={props.to}
      className="border-border-subtle rounded-medium gap-space-2 p-space-5 flex min-w-0 flex-col items-start border wrap-anywhere"
    >
      <Heading id={titleId} className="type-title-sm">
        {t(`${key}.title`)}
      </Heading>
      <p className="type-body-small">
        {t(`${key}.text`, { name: props.name })}
      </p>
      {shownId && (
        <p
          id={drepLabelId}
          className="type-body-small text-text-secondary"
          translate="no"
        >
          {shownId}
        </p>
      )}
      <span className="inline-flex [&>a]:min-h-11">
        <Link
          href={href}
          aria-label={t(`${key}.linkName`, { name: props.name })}
          aria-describedby={shownId ? drepLabelId : undefined}
          arrow
        >
          {t(`${key}.link`)}
        </Link>
      </span>
    </section>
  );
}
