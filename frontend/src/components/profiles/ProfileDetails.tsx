'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Button } from '@/components/ui/Button';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { StatePanel } from '@/components/ui/StatePanel';
import { renderJsonLdValue } from '@/lib';
import type { MetadataState } from './profileStates';

export function metadataText(value: unknown): string {
  if (value == null) return '';
  try {
    return String(renderJsonLdValue(value));
  } catch {
    return '';
  }
}

export function publicMetadataUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function StatementHeading({ children }: { children?: ReactNode }) {
  return <h3 className="type-title-sm">{children}</h3>;
}

export function ProfileDetails({
  state,
  onRetry,
}: {
  state: MetadataState;
  onRetry?: () => void;
}) {
  const t = useTranslations('profileStates');
  if (state.kind === 'loading')
    return (
      <LoadingPlaceholder label={t('loadingDetails')}>
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </LoadingPlaceholder>
    );
  if (state.kind === 'absent')
    return (
      <StatePanel title={t('noDetailsTitle')} headingLevel={2}>
        <p>{t('noDetailsBody')}</p>
      </StatePanel>
    );
  if (state.kind === 'failed' || state.kind === 'malformed')
    return (
      <StatePanel title={t('failedTitle')} headingLevel={2}>
        <p>
          {state.kind === 'malformed' ? t('malformedBody') : t('failedBody')}
        </p>
        {state.kind === 'failed' && state.retryable && onRetry && (
          <div className="mt-4">
            <Button variant="secondary" onClick={onRetry}>
              {t('tryAgain')}
            </Button>
          </div>
        )}
      </StatePanel>
    );
  return (
    <div className="flex min-w-0 flex-col gap-6 wrap-break-word [&_a]:wrap-anywhere [&_code]:wrap-anywhere [&_img]:max-w-full [&_pre]:whitespace-pre-wrap">
      <p className="type-caption text-text-secondary">{t('provenance')}</p>
      {Object.entries(state.body)
        .filter(
          ([key]) =>
            !['image', 'paymentAddress', 'givenName', 'dRepName'].includes(key),
        )
        .map(([key, value]) => (
          <section key={key} className="min-w-0">
            <h2 className="type-title-sm mb-2">
              {key
                .replace(/([A-Z])/g, ' $1')
                .replace(/^./, (c) => c.toUpperCase())}
            </h2>
            {key === 'references' && Array.isArray(value) ? (
              <ul className="flex min-w-0 flex-col gap-3">
                {value.map((reference, index) => {
                  const label = metadataText(reference?.label);
                  const raw = metadataText(reference?.uri);
                  const url = publicMetadataUrl(raw);
                  return (
                    <li
                      key={`${raw}-${index}`}
                      className="min-w-0 wrap-anywhere"
                    >
                      {url ? (
                        <a
                          className="text-action-primary underline"
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {label || raw}
                        </a>
                      ) : (
                        <span>
                          {label} {raw}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <ReactMarkdown
                skipHtml
                remarkPlugins={[remarkGfm]}
                urlTransform={(url) => publicMetadataUrl(url) || ''}
                components={{
                  h1: StatementHeading,
                  h2: StatementHeading,
                  h3: StatementHeading,
                  h4: StatementHeading,
                  h5: StatementHeading,
                  h6: StatementHeading,
                  a: ({ href, children }) =>
                    href ? (
                      <a
                        className="text-action-primary underline"
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer nofollow ugc"
                      >
                        {children}
                      </a>
                    ) : (
                      <span>{children}</span>
                    ),
                  img: ({ alt }) => <span>{alt}</span>,
                  table: ({ children }) => (
                    <div
                      className="max-w-full overflow-x-auto"
                      role="region"
                      aria-label={t('tableLabel')}
                      tabIndex={0}
                    >
                      <table>{children}</table>
                    </div>
                  ),
                }}
              >
                {metadataText(value)}
              </ReactMarkdown>
            )}
          </section>
        ))}
    </div>
  );
}
