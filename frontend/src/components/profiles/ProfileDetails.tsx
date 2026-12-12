'use client';

import './profile-details.css';
import { useShortestColumns } from '@/hooks/useShortestColumns';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ExternalMark } from '@/components/ui/ExternalMark';
import { Button } from '@/components/ui/Button';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { StatePanel } from '@/components/ui/StatePanel';
import { renderJsonLdValue } from '@/lib';
import type { MetadataState } from './profileStates';
import { sourceLanguage } from '@/lib/sourceLanguage';

export function metadataText(value: unknown): string {
  if (value == null) return '';
  try {
    return String(renderJsonLdValue(value));
  } catch {
    return '';
  }
}

// Extension fields may be JSON-LD language values; show their text, not JSON.
function otherText(value: unknown): string {
  if (value && typeof value === 'object' && '@value' in value)
    return metadataText(value);
  if (value && typeof value === 'object') return JSON.stringify(value, null, 2);
  return String(value ?? '');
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
  return <h4 className="type-title-sm">{children}</h4>;
}

export function ProfileDetails({
  state,
  onRetry,
  sourceUrl,
  votingCards,
  identifiers,
  ownerContent,
}: {
  state: MetadataState;
  sourceUrl?: string | null;
  onRetry?: () => void;
  votingCards?: ReactNode;
  identifiers?: ReactNode;
  ownerContent?: ReactNode;
}) {
  const cards = useShortestColumns();
  const t = useTranslations('profilePublic');
  const source = publicMetadataUrl(sourceUrl);
  return (
    <div className="wide:grid-cols-[minmax(0,41rem)_minmax(0,45rem)] wide:justify-between grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,31fr)_minmax(0,17fr)] lg:gap-12">
      <div data-profile-statements="" className="max-w-[42.5rem] min-w-0">
        <ProfileStatements state={state} onRetry={onRetry} />
      </div>
      <div
        ref={cards}
        data-profile-cards=""
        className="profile-side-cards lg:sticky-rail wide:grid-cols-2 tablet:gap-6 grid min-w-0 items-start gap-5"
      >
        {votingCards}
        {state.kind === 'present' && (
          <ProfileLinks references={state.body.references} />
        )}
        {(state.kind === 'present' || identifiers || source) && (
          <section className={detailCard}>
            <h3 className="type-title-md">{t('provenanceTitle')}</h3>
            {state.kind === 'present' && (
              <p className="type-body-small text-text-secondary">
                {t('provenance')}
              </p>
            )}
            {identifiers}
            {source && (
              <a
                className="text-action-primary inline-flex items-center gap-1 self-start underline"
                href={source}
                target="_blank"
                rel="noopener noreferrer nofollow ugc"
              >
                <span>{t('viewMetadata')}</span>
                <ExternalMark />
              </a>
            )}
          </section>
        )}
        {ownerContent}
      </div>
    </div>
  );
}

const detailCard =
  'bg-surface-raised border-border-subtle flex min-w-0 flex-col gap-3 rounded-xl border p-5 tablet:p-6';

function ProfileStatements({
  state,
  onRetry,
}: {
  state: MetadataState;
  onRetry?: () => void;
}) {
  const locale = useLocale();
  const t = useTranslations('profileStates');
  const publicText = useTranslations('profilePublic');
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
      <StatePanel title={t('noDetailsTitle')}>
        <p>{t('noDetailsBody')}</p>
      </StatePanel>
    );
  if (state.kind === 'failed' || state.kind === 'malformed')
    return (
      <StatePanel title={t('failedTitle')}>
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
  const known = ['objectives', 'motivations', 'qualifications', 'bio'];
  const hidden = new Set([
    'image',
    'givenName',
    'dRepName',
    'references',
    ...known,
  ]);
  const other = Object.entries(state.body).filter(([key]) => !hidden.has(key));
  const statement = (key: string, value: unknown, heading: string) => (
    <section key={key} className="min-w-0">
      <h3 className="type-title-lg mb-2">{heading}</h3>
      <div translate="no" lang={sourceLanguage(value)}>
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
                  className="text-action-primary inline-flex max-w-full items-center gap-1 wrap-anywhere underline"
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                >
                  <span className="min-w-0">{children}</span>
                  <ExternalMark />
                </a>
              ) : (
                <span>{children}</span>
              ),
            img: ({ alt }) => <span>{alt}</span>,
            table: ({ children }) => (
              <div
                className="max-w-full overflow-x-auto"
                role="region"
                lang={locale}
                translate="yes"
                aria-label={t('tableLabel')}
                tabIndex={0}
              >
                <table translate="no" lang={sourceLanguage(value)}>
                  {children}
                </table>
              </div>
            ),
          }}
        >
          {metadataText(value)}
        </ReactMarkdown>
      </div>
    </section>
  );
  return (
    <div className="flex min-w-0 flex-col gap-6 wrap-break-word [&_a]:wrap-anywhere [&_code]:wrap-anywhere [&_img]:max-w-full [&_pre]:whitespace-pre-wrap">
      {known
        .filter((key) => metadataText(state.body[key]).trim())
        .map((key) => statement(key, state.body[key], publicText(key)))}
      {other.length > 0 && (
        <section className="flex min-w-0 flex-col gap-4">
          <h3 className="type-title-lg">{publicText('otherDetails')}</h3>
          {other.map(([key, value]) => (
            <div key={key} className="min-w-0">
              <h4
                className="type-label mb-2 wrap-anywhere"
                translate="no"
                lang=""
              >
                {key}
              </h4>
              <p
                className="wrap-anywhere whitespace-pre-wrap"
                translate="no"
                lang={sourceLanguage(value)}
              >
                {otherText(value)}
              </p>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

function ProfileLinks({ references }: { references: unknown }) {
  const t = useTranslations('profilePublic');
  if (!Array.isArray(references) || !references.length) return null;
  return (
    <section className={detailCard}>
      <h3 className="type-title-md">{t('links')}</h3>
      <ul className="flex min-w-0 flex-col gap-3">
        {references.map((reference, index) => {
          const label = metadataText(reference?.label);
          const raw = metadataText(reference?.uri);
          const url = publicMetadataUrl(raw);
          return (
            <li key={index} className="min-w-0 wrap-anywhere">
              {url ? (
                <a
                  className="text-action-primary inline-flex max-w-full items-start gap-1 underline"
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                >
                  <span className="min-w-0">
                    {label && (
                      <span
                        className="block"
                        translate="no"
                        lang={sourceLanguage(reference?.label)}
                      >
                        {label}
                      </span>
                    )}
                    <span>{raw}</span>
                  </span>
                  <ExternalMark />
                </a>
              ) : (
                <span translate="no" lang={sourceLanguage(reference?.label)}>
                  {label} {raw}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
