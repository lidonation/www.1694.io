import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { HISTORY_SOURCE } from '@/lib/cip1694/history';

type Node = { type: string; value?: string; url?: string; children?: Node[] };
function mentions() {
  return (tree: Node) => {
    const visit = (node: Node) => {
      if (
        !node.children ||
        ['link', 'linkReference', 'code', 'inlineCode', 'html'].includes(
          node.type,
        )
      )
        return;
      node.children = node.children.flatMap((child) => {
        if (child.type !== 'text' || !child.value) {
          visit(child);
          return [child];
        }
        const text = child.value;
        const parts: Node[] = [];
        let offset = 0;
        for (const match of text.matchAll(
          /(^|[^\w@/])@([a-z\d](?:[a-z\d-]{0,37}[a-z\d])?)(?![\w-])/gi,
        )) {
          const start = match.index! + match[1].length;
          parts.push({ type: 'text', value: text.slice(offset, start) });
          parts.push({
            type: 'link',
            url: `https://github.com/${match[2]}`,
            children: [{ type: 'text', value: `@${match[2]}` }],
          });
          offset = start + match[2].length + 1;
        }
        parts.push({ type: 'text', value: text.slice(offset) });
        return parts;
      });
    };
    visit(tree);
  };
}
function safeUrl(value: string) {
  try {
    const url = new URL(value, HISTORY_SOURCE);
    return ['https:', 'http:', 'mailto:'].includes(url.protocol)
      ? url.href
      : '';
  } catch {
    return '';
  }
}
const heading = ({ children }: { children?: React.ReactNode }) => (
  <p>
    <strong>{children}</strong>
  </p>
);

export const CommentMarkdown = memo(function CommentMarkdown({
  body,
}: {
  body: string;
}) {
  return (
    <div className="cip-comment-markdown" lang="en">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, mentions]}
        urlTransform={safeUrl}
        components={{
          h1: heading,
          h2: heading,
          h3: heading,
          h4: heading,
          h5: heading,
          h6: heading,
          a: ({ href, children }) =>
            href ? (
              <a href={href} rel="nofollow ugc">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
          img: ({ src, alt }) =>
            typeof src === 'string' && src ? (
              <a href={src} rel="nofollow ugc">
                {alt || src}
              </a>
            ) : (
              <span>{alt}</span>
            ),
          pre: ({ children }) => <pre tabIndex={0}>{children}</pre>,
          table: ({ children }) => (
            <div className="overflow-x-auto" tabIndex={0}>
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {body}
      </ReactMarkdown>
    </div>
  );
});
