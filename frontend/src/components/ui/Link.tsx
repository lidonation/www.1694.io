'use client';

import { Link as LocaleLink } from '@/navigation';
import { cx, focusRing } from './classes';
import type { LinkProps } from './controls.types';
import { ExternalMark } from './ExternalMark';
import { Icon } from './Icon';

export type { LinkProps } from './controls.types';

const linkClass = cx(
  'type-label inline-flex items-center gap-1 rounded-small text-action-primary underline decoration-1 underline-offset-4',
  'ui-hover:text-action-primary-hover',
  focusRing,
);

export function Link({ href, external, arrow, children, ...props }: LinkProps) {
  if (external) {
    return (
      <a
        {...props}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
      >
        {children}
        <ExternalMark />
      </a>
    );
  }
  return (
    <LocaleLink {...props} href={href} className={linkClass}>
      {children}
      {arrow ? <Icon name="arrow-right" size={16} /> : null}
    </LocaleLink>
  );
}
