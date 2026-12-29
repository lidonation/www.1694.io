import { memo, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import ReactMarkdown, { type ExtraProps } from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import {
  httpsDestination,
  remarkUserMarkdown,
  userMarkdownImageResolver,
} from '@/lib/userMarkdown';
import type { UploadReceipt } from '../../../../backend/src/attachment/upload-contract';

const schema = {
  tagNames: [
    'p',
    'br',
    'strong',
    'em',
    'a',
    'ul',
    'ol',
    'li',
    'h4',
    'h5',
    'h6',
    'blockquote',
    'pre',
    'code',
    'img',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
  ],
  attributes: { a: ['href'], img: ['src', 'alt'] },
  protocols: { href: ['https'], src: ['https'] },
};

type Element = NonNullable<ExtraProps['node']>;
function linkText(node: Element): string {
  if (node.tagName === 'br') return ' ';
  if (node.tagName === 'img' && typeof node.properties.alt === 'string')
    return node.properties.alt;
  return node.children
    .map((child) => {
      if (child.type === 'text') return child.value;
      if (child.type === 'element') return linkText(child);
      return '';
    })
    .join('');
}

function UserMarkdown({
  source,
  uploads,
}: {
  source: string;
  uploads?: readonly UploadReceipt[];
}) {
  const t = useTranslations('ui');
  const resolveImage = useMemo(
    () => userMarkdownImageResolver(uploads),
    [uploads],
  );
  return (
    <div
      data-user-content
      className="[&_h4]:type-prose-h4 [&_h5]:type-prose-h5 [&_h6]:type-prose-h6 [&_li]:ms-space-5 [&>p+p]:mt-space-3 min-w-0 wrap-anywhere [&_img]:max-w-full [&_ol]:list-decimal [&_ul]:list-disc"
    >
      <ReactMarkdown
        remarkPlugins={[
          remarkGfm,
          [remarkUserMarkdown, resolveImage],
          remarkBreaks,
        ]}
        remarkRehypeOptions={{ allowDangerousHtml: false }}
        rehypePlugins={[[rehypeSanitize, schema]]}
        skipHtml
        urlTransform={(url, key) =>
          key === 'src' ? resolveImage(url) : httpsDestination(url)
        }
        components={{
          pre: ({ children }) => (
            <pre
              tabIndex={0}
              className="border-border-subtle bg-surface-sunken rounded-medium my-space-3 p-space-3 type-mono max-h-64 max-w-full overflow-auto border whitespace-pre focus-visible:outline-2"
            >
              {children}
            </pre>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-border-subtle my-space-3 ps-space-4 border-s-2">
              {children}
            </blockquote>
          ),
          table: ({ children, node }) => {
            const header = node?.children.find(
              (child): child is Element =>
                child.type === 'element' && child.tagName === 'thead',
            );
            const row = header?.children.find(
              (child): child is Element =>
                child.type === 'element' && child.tagName === 'tr',
            );
            const headings = row?.children
              .filter(
                (child): child is Element =>
                  child.type === 'element' && child.tagName === 'th',
              )
              .map((child) => linkText(child).trim().toLowerCase());
            const budgetTable =
              headings?.slice(-2).join('|') === 'duration|cost';
            return (
              <div
                role="region"
                aria-label={t('markdownTable')}
                tabIndex={0}
                data-table-scroll
                className="my-space-4"
              >
                <table
                  className={`border-border-subtle [&_:is(td,th)]:border-border-subtle [&_:is(td,th)]:p-space-2 w-max min-w-full border-separate border-spacing-0 border-s text-start wrap-break-word [&_:is(td,th)]:max-w-80 [&_:is(td,th)]:border-e [&_:is(td,th)]:border-b [&_th]:border-t [&_th]:text-start ${budgetTable ? '[&_td:nth-last-child(-n+2)]:whitespace-nowrap [&_th:nth-last-child(-n+2)]:whitespace-nowrap' : ''}`}
                >
                  {children}
                </table>
              </div>
            );
          },
          // Private uploads are served by the API, never the public Next image optimizer.
          img: ({ src, alt }) => (
            // eslint-disable-next-line @next/next/no-img-element -- Reader-authorized API stream.
            <img src={src} alt={alt ?? ''} crossOrigin="use-credentials" />
          ),
          a: ({ href, children, node }) => {
            if (!href) return children;
            const label = (node && linkText(node).trim()) || href;
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer nofollow ugc"
                aria-label={`${label} ${t('opensInNewTab')}`}
                aria-description={href}
                className="text-action-primary after:ms-space-1 underline after:hidden after:content-[attr(href)] hover:after:inline focus:after:inline"
              >
                {children} ↗
              </a>
            );
          },
        }}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}

/** Parsing is pure in source and uploads, so parent re-renders skip it. */
export default memo(UserMarkdown);
