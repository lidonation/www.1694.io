import type { ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import { CipMarkdownTable } from './CipMarkdownTable';
import { rememberLast } from '@/lib/rememberLast';
import { createHeadingId, nodeText, sourceUrl } from '@/lib/cip1694/markdown';
import './cip-reader.css';

type AstNode = {
  type: string;
  depth?: number;
  value?: string;
  alt?: string;
  children?: AstNode[];
  data?: { hProperties?: Record<string, string> };
};
const legacyAliases: Record<string, string[]> = {
  abstract: ['intro', 'summary'],
  specification: ['specifications'],
  'delegated-representatives-dreps': ['dreps'],
  'motivation-why-is-this-cip-necessary': ['motivation'],
  'rationale-how-does-this-cip-achieve-its-goals': ['rationale'],
  acknowledgements: ['acknowledgments'],
};
function headingAnchors(assigned: Set<string>) {
  return () => (tree: AstNode) => {
    const slug = createHeadingId();
    const visit = (node: AstNode) => {
      if (node.type === 'heading') {
        const id = slug(nodeText(node));
        assigned.add(id);
        node.data = {
          ...node.data,
          hProperties: { ...node.data?.hProperties, id },
        };
        // Source h1s cannot introduce another page title.
        if (node.depth === 1) node.depth = 2;
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}
function Heading({
  id,
  children,
  level,
}: {
  id?: string;
  children?: ReactNode;
  level: 2 | 3 | 4 | 5 | 6;
}) {
  const Tag = `h${level}` as const;
  const headingClass = {
    2: 'type-title-md',
    3: 'type-title-sm',
    4: 'type-prose-h4',
    5: 'type-prose-h5',
    6: 'type-prose-h6',
  }[level];
  return (
    <>
      <span aria-hidden="true">
        {(legacyAliases[id ?? ''] ?? []).map((alias) => (
          <span className="cip-anchor" id={alias} key={alias} />
        ))}
      </span>
      <Tag id={id} className={headingClass}>
        {children}
      </Tag>
    </>
  );
}

type HtmlNode = {
  type: string;
  value?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HtmlNode[];
};
function safeAnchors(known: Set<string>) {
  return () => (tree: HtmlNode) => {
    const ids = new Map<string, string>();
    const visit = (node: HtmlNode, action: (node: HtmlNode) => void) => {
      action(node);
      node.children?.forEach((child) => visit(child, action));
    };
    visit(tree, (node) => {
      const id = node.properties?.id;
      if (typeof id !== 'string' || !id.startsWith('cip-')) return;
      const original = id.slice(4);
      if (known.has(original) && /^h[2-6]$/.test(node.tagName ?? ''))
        node.properties!.id = original;
      ids.set(original, String(node.properties!.id));
    });
    visit(tree, (node) => {
      const properties = node.properties;
      if (!properties) return;
      if (
        typeof properties.href === 'string' &&
        properties.href.startsWith('#')
      ) {
        const target = ids.get(properties.href.slice(1));
        if (target) properties.href = '#' + target;
      }
      if (Array.isArray(properties.ariaDescribedBy))
        properties.ariaDescribedBy = properties.ariaDescribedBy.map(
          (id) => ids.get(String(id)) ?? id,
        );
    });
  };
}

function taskLabels() {
  return (tree: HtmlNode) => {
    const text = (node: HtmlNode): string =>
      node.tagName === 'ul' || node.tagName === 'ol'
        ? ''
        : (node.value ?? '') + (node.children ?? []).map(text).join('');
    const labelInputs = (node: HtmlNode, label: string) => {
      if (node.tagName === 'ul' || node.tagName === 'ol') return;
      if (node.tagName === 'input' && node.properties?.type === 'checkbox')
        node.properties.ariaLabel = label;
      node.children?.forEach((child) => labelInputs(child, label));
    };
    const visit = (node: HtmlNode) => {
      if (node.tagName === 'li') {
        const label = text(node).replace(/\s+/g, ' ').trim();
        if (label) labelInputs(node, label);
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}

/**
 * Parsing this document takes about a second of server CPU and stalls every
 * other visitor meanwhile, so one tree serves all requests until the source
 * changes. ReactMarkdown runs as a plain function because rendering it as a
 * component would parse again each time; it uses no hooks.
 */
const renderDocument = rememberLast((markdown: string, commit: string) => {
  // Filled by headingAnchors (remark) and read by safeAnchors (rehype) in one render.
  const headingIds = new Set<string>();
  return ReactMarkdown({
    children: markdown,
    remarkPlugins: [remarkGfm, headingAnchors(headingIds)],
    rehypePlugins: [
      rehypeRaw,
      [rehypeSanitize, { ...defaultSchema, clobberPrefix: 'cip-' }],
      safeAnchors(headingIds),
      taskLabels,
    ],
    components: {
      h2: ({ id, children }) => (
        <Heading id={id} level={2}>
          {children}
        </Heading>
      ),
      h3: ({ id, children }) => (
        <Heading id={id} level={3}>
          {children}
        </Heading>
      ),
      h4: ({ id, children }) => (
        <Heading id={id} level={4}>
          {children}
        </Heading>
      ),
      h5: ({ id, children }) => (
        <Heading id={id} level={5}>
          {children}
        </Heading>
      ),
      h6: ({ id, children }) => (
        <Heading id={id} level={6}>
          {children}
        </Heading>
      ),
      // Only the table needs client code; never pass react-markdown's AST node across.
      table: ({ children }) => <CipMarkdownTable>{children}</CipMarkdownTable>,
      pre: ({ children }) => <pre tabIndex={0}>{children}</pre>,
      a: ({ node: _node, href, children, ...props }) => (
        <a {...props} href={href ? sourceUrl(href, commit) : undefined}>
          {children}
        </a>
      ),
      // Document images have source-defined dimensions and are not app artwork.
      img: ({ src, alt }) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={
            typeof src === 'string' ? sourceUrl(src, commit, true) : undefined
          }
          alt={alt ?? ''}
          loading="lazy"
        />
      ),
    },
  });
});

export function CipMarkdown({
  markdown,
  commit,
}: {
  markdown: string;
  commit: string;
}) {
  return (
    <div className="cip-markdown" lang="en">
      {renderDocument(markdown, commit)}
    </div>
  );
}
