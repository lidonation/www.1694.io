'use client';

import NextLink from 'next/link';
import { usePathname } from 'next/navigation';
import { cx, focusRing } from './classes';

export function RouteNavigation({
  label,
  items,
}: {
  label: string;
  items: readonly { href: string; label: string }[];
}) {
  const pathname = usePathname().replace(/\/$/, '');
  return (
    <nav
      aria-label={label}
      className="border-border-subtle gap-space-6 flex max-w-full overflow-x-auto border-b"
    >
      {items.map((item) => (
        <NextLink
          key={item.href}
          href={item.href}
          prefetch={false}
          aria-current={
            pathname === item.href.split(/[?#]/, 1)[0] ? 'page' : undefined
          }
          className={cx(
            'type-label text-text-secondary rounded-small aria-[current=page]:text-text-primary aria-[current=page]:after:bg-action-primary ui-hover:text-text-primary py-space-3 relative shrink-0 whitespace-nowrap after:absolute after:inset-x-0 after:bottom-0 after:h-0.75 aria-[current=page]:font-semibold',
            focusRing,
          )}
        >
          {item.label}
        </NextLink>
      ))}
    </nav>
  );
}
