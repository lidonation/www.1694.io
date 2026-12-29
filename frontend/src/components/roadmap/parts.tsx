'use client';

import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useFormatter, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { raisedPanel } from '@/components/ui/classes';
import { useSmoothHeight } from '@/hooks/useSmoothHeight';

export function useDay() {
  const format = useFormatter();
  return (on: string) =>
    format.dateTime(new Date(on), { dateStyle: 'medium', timeZone: 'UTC' });
}

export function Panel({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: ReactNode;
  children: ReactNode;
}) {
  const { box, content } = useSmoothHeight<HTMLElement, HTMLDivElement>();
  return (
    <section ref={box} className={raisedPanel}>
      <div ref={content} className="space-y-space-4">
        <div>
          <h2 className="type-title-md">{title}</h2>
          {lead && (
            <p className="type-body-small text-text-secondary mt-space-1">
              {lead}
            </p>
          )}
        </div>
        {children}
      </div>
    </section>
  );
}

/** Project titles are written in English in every language. */
export function ProjectLink({ url, title }: { url: string; title: string }) {
  return (
    <Link href={url} external>
      <span lang="en">{title}</span>
    </Link>
  );
}

/** A row with a `hash` links that and shows its title as text beside it. */
type Row = { url: string; title: string; hash?: string; end: ReactNode };
export function Rows({
  rows,
  empty,
  size = 10,
}: {
  rows: readonly Row[];
  empty?: string;
  size?: number;
}) {
  const t = useTranslations('roadmapPage');
  const [shown, setShown] = useState(size);
  const list = useRef<HTMLUListElement>(null);
  // The button goes away on the last page, so focus moves to the first new row.
  function showMore() {
    flushSync(() => setShown((count) => count + 10));
    list.current?.children[shown]?.querySelector('a')?.focus();
  }
  if (!rows.length) return <p className="text-text-secondary">{empty}</p>;
  return (
    <>
      <ul ref={list}>
        {rows.slice(0, shown).map(({ url, title, hash, end }, index) => (
          <li
            key={`${url}-${index}`}
            className="border-border-subtle gap-x-space-4 gap-y-space-1 py-space-3 flex flex-wrap items-center justify-between border-t [overflow-wrap:anywhere]"
          >
            {hash && (
              <Link href={url} external>
                <code>{hash}</code>
              </Link>
            )}
            <span className="min-w-0 flex-1 basis-56">
              {hash ? (
                <span lang="en">{title}</span>
              ) : (
                <ProjectLink url={url} title={title} />
              )}
            </span>
            <span className="type-caption text-text-secondary">{end}</span>
          </li>
        ))}
      </ul>
      {rows.length > shown && (
        <Button type="button" variant="secondary" onClick={showMore}>
          {t('showMore')}
        </Button>
      )}
    </>
  );
}
