import { useLocale, useTranslations } from 'next-intl';
import Image from 'next/image';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { isMainnetUrl } from '@/lib/external/urls';
import { OriginalLanguageNote } from './OriginalLanguageNote';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import type { StatusKind } from '@/components/ui/feedback.types';
import type { Carrier, WorkstreamsContent } from '@/lib/workstreams/content';
import { statusKinds, WORKSTREAMS_ID } from '@/lib/workstreams/schema.mjs';

export function OngoingWorkstreams({
  content,
  carriers,
}: {
  content: WorkstreamsContent;
  carriers: Carrier[];
}) {
  const t = useTranslations('learn.workstreams');
  const locale = useLocale();
  return (
    <section
      lang="en"
      aria-labelledby={WORKSTREAMS_ID}
      className="mt-space-7 gap-space-5 flex min-w-0 flex-col wrap-anywhere"
    >
      <h2
        id={WORKSTREAMS_ID}
        className="cip-anchor type-title-md text-text-primary"
      >
        Ongoing workstreams
      </h2>
      <p className="type-body text-text-secondary">
        What has changed since CIP-1694 went live, and what is being worked on
        now.
      </p>
      <p className="type-body-small text-text-secondary">
        Compiled on <time dateTime={content.compiled}>{content.compiled}</time>.
      </p>
      <OriginalLanguageNote />
      {content.sections.map((section) => (
        <section
          key={section.heading}
          className="gap-space-3 flex min-w-0 flex-col"
          aria-label={section.heading}
        >
          <h3 className="type-title-sm text-text-primary">{section.heading}</h3>
          <ul className="rounded-medium border-border-subtle bg-surface-raised divide-border-subtle min-w-0 divide-y border">
            {section.items.map((item) => {
              const carrier =
                typeof item.group === 'string'
                  ? carriers.find((g) => g.slug === item.group)
                  : null;
              const parent = carrier?.projectOf
                ? carriers.find((g) => g.slug === carrier.projectOf)
                : null;
              const name =
                carrier?.name ??
                (typeof item.group === 'object' ? item.group.name : item.group);
              return (
                <li key={item.workstream} className="p-space-4 md:p-space-5">
                  <article
                    aria-label={item.workstream}
                    className="gap-space-2 flex min-w-0 flex-col items-start"
                  >
                    <header className="gap-space-2 flex min-w-0 flex-col items-start">
                      <Badge kind={statusKinds[item.status] as StatusKind}>
                        {item.status}
                      </Badge>
                      <h4 className="type-body-strong text-text-primary">
                        {item.workstream}
                      </h4>
                    </header>
                    <p className="type-body-small text-text-secondary">
                      {item.detail}
                    </p>
                    <p className="type-body-small text-text-secondary">
                      Carried by:{' '}
                      {carrier?.logo ? (
                        <Image
                          src={carrier.logo}
                          alt=""
                          width={24}
                          height={24}
                          className="me-space-2 inline-block"
                        />
                      ) : null}
                      {carrier?.page ? (
                        <Link inline href={carrier.page}>
                          {name}
                        </Link>
                      ) : (
                        <span className="text-text-primary">{name}</span>
                      )}
                      {parent ? (
                        <>
                          {' '}
                          · A project of:{' '}
                          {parent.page ? (
                            <Link inline href={parent.page}>
                              {parent.name}
                            </Link>
                          ) : (
                            <span>{parent.name}</span>
                          )}
                        </>
                      ) : null}
                    </p>
                    {item.attributionNote ? (
                      <p className="type-caption text-text-secondary">
                        {item.attributionNote}
                      </p>
                    ) : null}
                    <ul
                      aria-label={`Sources for ${item.workstream}`}
                      className="gap-space-1 flex min-w-0 flex-col"
                    >
                      {item.source.map((source) => (
                        <li key={source.url}>
                          <Link href={source.url} external>
                            {source.label}
                            {CONFIGURED_NETWORK === 'preview' &&
                            isMainnetUrl(source.url) ? (
                              <>
                                {' '}
                                <span lang={locale}>
                                  <Badge kind="neutral">
                                    {t('mainnetSource')}
                                  </Badge>
                                </span>
                              </>
                            ) : null}
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <p className="type-caption text-text-secondary">
                      Last checked{' '}
                      <time dateTime={item.checked}>{item.checked}</time>
                    </p>
                  </article>
                </li>
              );
            })}
          </ul>
          {section.heading === 'Constitution' ? (
            <Link href="/learn/cardano-governance-constitution">
              Read the constitution
            </Link>
          ) : null}
        </section>
      ))}
    </section>
  );
}
