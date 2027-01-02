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
  <p className="type-label">{children}</p>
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
      <div className="gap-space-2 flex min-w-0 flex-col">
        <p className="type-body-small">{t('rationaleFailed')}</p>
        <div className="gap-space-4 flex flex-wrap items-center">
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

// Markdown already puts a line break between blocks, which reads as a space.
const Inline = ({ children }: { children?: React.ReactNode }) => (
  <span>{children}</span>
);

/**
 * Two clamped lines of the rationale with its markdown read, not shown raw:
 * blocks run inline so the clamp and its ellipsis still work, and links stay
 * text until the reader opens the full rationale.
 */
const inlineComponents = {
  p: Inline,
  h1: Inline,
  h2: Inline,
  h3: Inline,
  h4: Inline,
  h5: Inline,
  h6: Inline,
  blockquote: Inline,
  pre: Inline,
  ul: Inline,
  ol: Inline,
  li: ({ children }: { children?: React.ReactNode }) => (
    <span>• {children}</span>
  ),
  a: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  img: ({ alt }: { alt?: string }) => <span>{alt}</span>,
  br: () => ' ',
  hr: () => null,
  table: () => null,
};

export function RationaleExcerpt({
  text,
  className = '',
  before,
  after,
}: {
  text: string;
  className?: string;
  before?: string;
  after?: string;
}) {
  return (
    <p
      translate="no"
      lang={sourceLanguage(text)}
      className={`type-body-small line-clamp-2 wrap-anywhere ${className}`}
    >
      {before}
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={inlineComponents}
      >
        {text}
      </ReactMarkdown>
      {after}
    </p>
  );
}

export function RationalePreview({ text }: { text: string }) {
  const t = useTranslations('governanceReference');
  const locale = useLocale();
  const lang = sourceLanguage(text);
  return (
    <div
      translate="no"
      lang={lang}
      className="type-body-small gap-space-2 [&_ol]:pl-space-5 [&_ul]:pl-space-5 flex min-w-0 flex-col wrap-anywhere [&_code]:wrap-anywhere [&_ol]:list-decimal [&_pre]:whitespace-pre-wrap [&_ul]:list-disc"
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
                className="text-action-primary gap-space-1 inline-flex max-w-full items-center underline"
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
                className="[&_:is(td,th)]:p-space-2 w-max min-w-full border-separate border-spacing-0 wrap-break-word [&_:is(td,th)]:max-w-80"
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
  onExpand,
}: {
  anchor: VoteAnchor | null;
  /** Where the rationale file opens in a browser, when it can. */
  fileUrl: string | null;
  initialMetadata?: unknown;
  initiallyExpanded?: boolean;
  onExpand?: () => void;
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
      className={`bg-surface-sunken rounded-large gap-space-2 p-space-4 flex min-w-0 flex-col ${focusRing}`}
    >
      <p className="type-caption text-text-secondary">
        <span className="type-caption-strong text-text-primary">
          {t('rationale')}
        </span>
        {' · '}
        {t('rationaleBy')}
      </p>
      {ready && !expanded ? (
        <RationaleExcerpt text={rationale.text} />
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
            onClick={() => {
              setExpanded(!expanded);
              if (!expanded) onExpand?.();
            }}
          >
            {t(expanded ? 'showLess' : 'readFullRationale')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
