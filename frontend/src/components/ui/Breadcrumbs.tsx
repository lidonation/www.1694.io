'use client';

import { useTranslations } from 'next-intl';
import { Link as LocaleLink } from '@/navigation';
import { cx, focusRing } from './classes';
import type { BreadcrumbItem, BreadcrumbsProps } from './navigation.types';

export type { BreadcrumbItem, BreadcrumbsProps } from './navigation.types';

function Level({ item, current }: { item: BreadcrumbItem; current: boolean }) {
  const source =
    item.sourceLanguage === undefined
      ? {}
      : { lang: item.sourceLanguage, translate: 'no' as const };
  if (current) {
    return (
      <span
        {...source}
        aria-current="page"
        className="type-label text-text-primary block truncate"
      >
        {item.label}
      </span>
    );
  }
  if (!item.href) {
    return (
      <span {...source} className="text-text-secondary">
        {item.label}
      </span>
    );
  }
  return (
    <LocaleLink
      {...source}
      href={item.href}
      onClick={item.onClick}
      className={cx(
        'rounded-small text-action-primary ui-hover:underline underline-offset-4',
        focusRing,
      )}
    >
      {item.label}
    </LocaleLink>
  );
}

export function Breadcrumbs({ items, label }: BreadcrumbsProps) {
  const t = useTranslations('ui');
  return (
    <nav aria-label={label ?? t('breadcrumb')}>
      <ol className="type-body-small gap-x-space-2 gap-y-space-1 flex min-w-0 flex-wrap items-center">
        {items.map((item, index) => {
          const current = index === items.length - 1;
          return (
            <li
              key={item.href ?? item.label}
              className={cx(
                'gap-space-2 flex items-center',
                current && 'min-w-0 flex-1 basis-40',
                item.hideOnPhone && 'max-md:hidden',
              )}
            >
              {index > 0 ? (
                <span
                  data-separator
                  aria-hidden="true"
                  className={cx(
                    'text-text-secondary',
                    items
                      .slice(0, index)
                      .every((previous) => previous.hideOnPhone) &&
                      'max-md:hidden',
                  )}
                >
                  /
                </span>
              ) : null}
              <Level item={item} current={current} />
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
