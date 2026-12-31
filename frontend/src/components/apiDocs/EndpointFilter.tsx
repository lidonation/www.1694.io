'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { SearchField } from '@/components/ui/SearchField';

const items = (list: Element | null | undefined) =>
  [...(list?.children ?? [])].filter(
    (child): child is HTMLLIElement => child instanceof HTMLLIElement,
  );
const label = (item: Element) =>
  (item.querySelector('a') ?? item).textContent.toLowerCase();

/**
 * Hides the entries of Scalar's list that do not match, and says how many do.
 * A group whose own name matches keeps all of its endpoints.
 */
export function filterEndpoints(list: Element | null, query: string): number {
  const wanted = query.trim().toLowerCase();
  let found = 0;
  for (const item of items(list)) {
    const inside = item.querySelector(':scope > ul');
    if (!inside) {
      item.hidden = !label(item).includes(wanted);
      found += item.hidden ? 0 : 1;
      continue;
    }
    const whole = label(item).includes(wanted);
    let shown = 0;
    for (const endpoint of items(inside)) {
      endpoint.hidden = !whole && !label(endpoint).includes(wanted);
      shown += endpoint.hidden ? 0 : 1;
    }
    item.hidden = shown === 0;
    found += shown;
  }
  return found;
}

/** The box above the list of endpoints. */
export function EndpointFilter() {
  const t = useTranslations('apiDocsPage.reference');
  const locale = useLocale();
  const field = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<number | null>(null);

  useEffect(() => {
    const list =
      field.current
        ?.closest('.t-doc__sidebar')
        ?.querySelector('.scalar-sidebar-items') ?? null;
    if (!list) return;
    const apply = () => {
      const count = filterEndpoints(list, query);
      setFound(query.trim() ? count : null);
    };
    if (query.trim())
      // A closed group has no entries to search until it opens.
      for (const closed of list.querySelectorAll<HTMLElement>(
        'li > div > button[aria-expanded="false"]',
      ))
        closed.click();
    apply();
    const changes = new MutationObserver(apply);
    changes.observe(list, { childList: true, subtree: true });
    return () => changes.disconnect();
  }, [query]);

  return (
    <div
      ref={field}
      lang={locale}
      className="px-space-3 pt-space-4 font-primary text-text-primary"
    >
      <SearchField
        label={t('filter.label')}
        placeholder={t('filter.label')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onClear={() => setQuery('')}
      />
      <p
        role="status"
        className={
          found === 0
            ? 'type-body-small text-text-secondary pt-space-3'
            : 'sr-only'
        }
      >
        {found === null ? '' : t('filter.found', { count: found })}
      </p>
    </div>
  );
}
