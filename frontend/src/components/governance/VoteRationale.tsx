'use client';

import { useEffect, useRef, useState } from 'react';
import { focusRing } from '@/components/ui/classes';
import { useLocale, useTranslations } from 'next-intl';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Button } from '@/components/ui/Button';
import { ExternalMark } from '@/components/ui/ExternalMark';
import { Link } from '@/components/ui/Link';
import { useGetVoteRationale } from '@/hooks/useGetVoteRationale';
import { rationaleText } from '@/lib/governanceReference';
import { sourceLanguage } from '@/lib/sourceLanguage';
import type { VoteAnchor } from '../../../types/drep-votes';

type Rationale =
  | { state: 'none' }
  | { state: 'loading' }
  | { state: 'failed'; retry: () => void }
  | { state: 'ready'; text: string };

export function useRationale(
  anchor: VoteAnchor | null,
  initialMetadata?: unknown,
): Rationale {
  const { metadata, isMetadataLoading, metadataError, retry } =
    useGetVoteRationale(anchor, initialMetadata);
  if (!anchor?.url || !anchor.hash) return { state: 'none' };
  if (isMetadataLoading) return { state: 'loading' };
  const text = metadataError ? null : rationaleText(metadata);
  return text ? { state: 'ready', text } : { state: 'failed', retry };
}

const Paragraph = ({ children }: { children?: React.ReactNode }) => (
  <p className="type-body-small-strong">{children}</p>
);

function RationaleContent({
  rationale,
  fileUrl,
  onRetry,
}: {
  rationale: Rationale;
  onRetry: () => void;
  fileUrl: string | null;
}) {
  const t = useTranslations('governanceReference');
  if (rationale.state === 'none') return null;
  if (rationale.state === 'loading')
    return (
      <p role="status" className="type-body-small text-text-secondary">
        {t('rationaleLoading')}
      </p>
    );
  if (rationale.state === 'failed')
    return (
      <div className="flex min-w-0 flex-col gap-2">
        <p className="type-body-small">{t('rationaleFailed')}</p>
        <div className="flex flex-wrap items-center gap-4">
          <Button variant="secondary" onClick={onRetry}>
            {t('tryAgain')}
          </Button>
          {fileUrl ? (
            <Link href={fileUrl} external>
              {t('openRationaleFile')}
            </Link>
          ) : null}
        </div>
      </div>
    );
  return <RationalePreview text={rationale.text} />;
}

export function RationalePreview({ text }: { text: string }) {
  const t = useTranslations('governanceReference');
  const locale = useLocale();
  const lang = sourceLanguage(text);
  return (
    <div
      translate="no"
      lang={lang}
      className="type-body-small flex min-w-0 flex-col gap-2 wrap-anywhere [&_code]:wrap-anywhere [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:whitespace-pre-wrap [&_ul]:list-disc [&_ul]:pl-5"
    >
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={{
          h1: Paragraph,
          h2: Paragraph,
          h3: Paragraph,
          h4: Paragraph,
          h5: Paragraph,
          h6: Paragraph,
          a: ({ href, children }) =>
            href && /^https?:\/\//.test(href) ? (
              <a
                className="text-action-primary inline-flex max-w-full items-center gap-1 underline"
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
              data-table-scroll
              role="region"
              lang={locale}
              translate="yes"
              aria-label={t('tableLabel')}
              tabIndex={0}
            >
              <table
                translate="no"
                lang={lang}
                className="w-max min-w-full border-separate border-spacing-0 wrap-break-word [&_:is(td,th)]:max-w-80 [&_:is(td,th)]:p-2"
              >
                {children}
              </table>
            </div>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

/**
 * The author's rationale, as written: never translated, wrapped inside the
 * card, two lines until the reader asks for all of it.
 */
export function VoteRationale({
  anchor,
  fileUrl,
  initialMetadata,
  initiallyExpanded = false,
}: {
  anchor: VoteAnchor | null;
  /** Where the rationale file opens in a browser, when it can. */
  fileUrl: string | null;
  initialMetadata?: unknown;
  initiallyExpanded?: boolean;
}) {
  const t = useTranslations('governanceReference');
  const rationale = useRationale(anchor, initialMetadata);
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const root = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (rationale.state !== 'loading' && restoreFocus.current) {
      restoreFocus.current = false;
      if (document.activeElement === document.body) {
        const target =
          rationale.state === 'failed'
            ? root.current?.querySelector('button')
            : root.current;
        target?.focus();
      }
    }
  }, [rationale.state]);
  const retry = () => {
    restoreFocus.current =
      root.current?.contains(document.activeElement) ?? false;
    if (rationale.state === 'failed') rationale.retry();
  };
  if (rationale.state === 'none')
    return (
      <p className="type-body-small text-text-secondary">{t('noRationale')}</p>
    );
  const ready = rationale.state === 'ready';
  return (
    <div
      ref={root}
      tabIndex={-1}
      className={`bg-surface-sunken rounded-large flex min-w-0 flex-col gap-2 p-4 ${focusRing}`}
    >
      <p className="type-caption text-text-secondary">
        <span className="type-caption-strong text-text-primary">
          {t('rationale')}
        </span>
        {' · '}
        {t('rationaleBy')}
      </p>
      {ready && !expanded ? (
        <p
          translate="no"
          lang={sourceLanguage(rationale.text)}
          className="type-body-small line-clamp-2 wrap-anywhere"
        >
          {rationale.text}
        </p>
      ) : (
        <RationaleContent
          rationale={rationale}
          fileUrl={fileUrl}
          onRetry={retry}
        />
      )}
      {ready ? (
        <div>
          <Button
            variant="text"
            aria-expanded={expanded}
            onClick={() => setExpanded((open) => !open)}
          >
            {t(expanded ? 'showLess' : 'readFullRationale')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
