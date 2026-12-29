'use client';

import { Link as LocaleLink } from '@/navigation';
import { cx, focusRing } from './classes';
import type { LinkProps } from './controls.types';
import { ExternalMark } from './ExternalMark';
import { Icon } from './Icon';

export type { LinkProps } from './controls.types';

const linkClass = cx(
  'type-label inline-flex items-center gap-space-1 rounded-small text-action-primary underline decoration-1 underline-offset-4',
  'ui-hover:text-action-primary-hover',
  focusRing,
);

export function Link({
  href,
  external,
  arrow,
  inline,
  children,
  ...props
}: LinkProps) {
  const className = cx(linkClass, !inline && 'min-h-6');
  if (external) {
    return (
      <a
        {...props}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
      >
        {children}
        <ExternalMark />
      </a>
    );
  }
  // A place on this page: a plain link, which liquidScroll eases to.
  if (href.startsWith('#')) {
    return (
      <a {...props} href={href} className={className}>
        {children}
        {arrow ? <Icon name="arrow-right" size={16} /> : null}
      </a>
    );
  }
  return (
    <LocaleLink {...props} href={href} className={className}>
      {children}
      {arrow ? <Icon name="arrow-right" size={16} /> : null}
    </LocaleLink>
  );
}
