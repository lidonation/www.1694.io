'use client';

import { useId } from 'react';
import { mobileDestinations } from '@/components/layout/mobile-menu.types';
import { Link } from '@/components/ui/Link';
import { profileTabPath } from '@/lib/profileTabs';
import type { EntityLinkBlockProps } from './entity.types';
import { useEntityTranslations } from './useEntityTranslations';

export const groupPagePath = (slug: string) =>
  `${mobileDestinations.mbos}/${encodeURIComponent(slug)}`;

export function EntityLinkBlock(
  props: EntityLinkBlockProps & { headingLevel?: 2 | 3 },
) {
  const t = useEntityTranslations();
  const titleId = useId();
  const Heading = `h${props.headingLevel ?? 3}` as const;
  const group = props.to === 'group';
  const href = group
    ? groupPagePath(props.groupSlug)
    : profileTabPath(props.drepId);
  const key = group ? 'linkBlock.group' : 'linkBlock.drep';
  return (
    <section
      aria-labelledby={titleId}
      data-link-block={props.to}
      className="border-border-subtle rounded-medium gap-space-2 p-space-5 flex min-w-0 flex-col items-start border wrap-anywhere"
    >
      <Heading id={titleId} className="type-title-sm">
        {t(`${key}.title`)}
      </Heading>
      <p className="type-body-small">
        {t(`${key}.text`, { name: props.name })}
      </p>
      <span className="inline-flex [&>a]:min-h-11">
        <Link
          href={href}
          aria-label={t(`${key}.linkName`, { name: props.name })}
          arrow
        >
          {t(`${key}.link`)}
        </Link>
      </span>
    </section>
  );
}
