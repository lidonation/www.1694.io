import { useTranslations } from 'next-intl';
import ReactMarkdown, { type ExtraProps } from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import { httpsDestination, remarkUserMarkdown } from '@/lib/userMarkdown';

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
  ],
  attributes: { a: ['href'] },
  protocols: { href: ['https'] },
};

type Element = NonNullable<ExtraProps['node']>;
function linkText(node: Element): string {
  if (node.tagName === 'br') return ' ';
  return node.children
    .map((child) => {
      if (child.type === 'text') return child.value;
      if (child.type === 'element') return linkText(child);
      return '';
    })
    .join('');
}

export default function UserMarkdown({ source }: { source: string }) {
  const t = useTranslations('ui');
  return (
    <div
      data-user-content
      className="[&_h4]:type-prose-h4 [&_h5]:type-prose-h5 [&_h6]:type-prose-h6 min-w-0 wrap-anywhere [&_li]:ms-6 [&_ol]:list-decimal [&_ul]:list-disc [&>p+p]:mt-3"
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkUserMarkdown, remarkBreaks]}
        remarkRehypeOptions={{ allowDangerousHtml: false }}
        rehypePlugins={[[rehypeSanitize, schema]]}
        skipHtml
        urlTransform={httpsDestination}
        components={{
          a: ({ href, children, node }) => {
            if (!href) return children;
            const label = (node && linkText(node).trim()) || href;
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer nofollow ugc"
                aria-label={`${label} ${t('opensInNewTab')}`}
                className="text-action-primary underline after:ms-1 after:hidden after:content-[attr(href)] hover:after:inline focus:after:inline"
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
