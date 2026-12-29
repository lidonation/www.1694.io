'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { useSiteDisplay } from '@/components/layout/SiteDisplay';
import { footerExternalUrls } from '@/components/layout/footer';
import { Link } from '@/components/ui/Link';
import { SearchField } from '@/components/ui/SearchField';
import { externalUrl } from '@/lib/external/urls';
import { sitemapGroups, type SitemapLink } from './links';

export function SitemapDirectory() {
  const t = useTranslations('sitemapPage');
  const locale = useLocale();
  const { footerLinks } = useSiteDisplay();
  const [query, setQuery] = useState('');
  // Vietnamese and Japanese input can arrive decomposed; the messages are composed.
  const fold = (value: string) =>
    value.normalize('NFC').toLocaleLowerCase(locale);
  const needle = fold(query.trim());
  const matches = (...values: string[]) =>
    fold(values.join('\n')).includes(needle);

  const label = ({ key, name }: Pick<SitemapLink, 'key' | 'name'>) =>
    name ?? t(`links.${key}`);

  const groups = sitemapGroups({
    ...footerExternalUrls,
    ...footerLinks,
    govtool: externalUrl('govtoolHome'),
  }).flatMap((group) => {
    const links = group.links.flatMap((link) => {
      const own = matches(
        t(`groups.${group.key}`),
        label(link),
        t.has(`descriptions.${link.key}`) ? t(`descriptions.${link.key}`) : '',
        link.href,
      );
      const children = link.children?.filter(
        (child) => own || matches(label(child), child.href),
      );
      if (!own && !children?.length) return [];
      return [{ ...link, children }];
    });
    return links.length ? [{ key: group.key, links }] : [];
  });

  const found = groups
    .flatMap((group) => group.links)
    .reduce((sum, link) => sum + 1 + (link.children?.length ?? 0), 0);
  const result = found ? t('found', { count: found }) : t('none');

  const anchor = (link: Pick<SitemapLink, 'key' | 'name' | 'href'>) => (
    <Link href={link.href} external={link.href.startsWith('https://')}>
      {label(link)}
    </Link>
  );

  return (
    <>
      <SearchField
        label={t('search')}
        placeholder={t('placeholder')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onClear={() => setQuery('')}
      />
      <p
        className="type-body-small text-text-secondary mt-space-2 min-h-6"
        aria-live="polite"
      >
        {needle ? result : null}
      </p>
      <div className="mt-space-4 gap-space-7 columns-1 sm:columns-2 lg:columns-4">
        {groups.map((group) => (
          <section key={group.key} className="mb-space-6 break-inside-avoid">
            <h2 className="type-title-sm border-action-primary mb-space-2 pt-space-3 border-t-[3px]">
              {t(`groups.${group.key}`)}
            </h2>
            <ul>
              {group.links.map((link) => (
                <li key={link.key} className="py-space-2">
                  {anchor(link)}
                  {link.wallet ? (
                    <span className="type-caption bg-status-warning-bg text-status-warning ms-space-2 px-space-2 rounded-small">
                      {t('wallet')}
                    </span>
                  ) : null}
                  {link.children?.length ? (
                    <ul className="border-border-subtle mt-space-1 ps-space-3 border-s-2">
                      {link.children.map((child) => (
                        <li key={child.key} className="py-space-1">
                          {anchor(child)}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
